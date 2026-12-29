import { Plugin } from "@opencode/plugin"
import { createTranslationStream } from "./stream.ts"

// Bing 网页翻译（ttranslatev3）不是官方 API，token 从页面抓取，可能随时失效。
// 失败一律退回原文，不影响模型输出本身。
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
const DEFAULT_HOSTS = ["cn.bing.com", "www.bing.com"]
const CHUNK = 900
const TIMEOUT = 10_000
const SESSION_TTL = 30 * 60_000
const CACHE_TTL = 30 * 60_000
const CACHE_MAX = 200

type BingSession = {
  host: string
  ig: string
  iid: string
  key: string
  token: string
  cookie: string
  counter: number
  expires: number
}

async function openSession(hosts: string[]): Promise<BingSession> {
  let lastError: unknown
  for (const host of hosts) {
    try {
      const response = await fetch(`https://${host}/translator`, {
        headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(TIMEOUT),
      })
      const html = await response.text()
      const ig = /IG:"([^"]+)"/.exec(html)?.[1]
      const iid = /data-iid="([^"]+)"/.exec(html)?.[1]
      const abuse = /params_AbusePreventionHelper\s*=\s*\[([^\]]+)\]/.exec(html)?.[1]
      if (!response.ok || !ig || !iid || !abuse) throw new Error(`Bing translator page ${response.status}`)
      const [key, token] = abuse.split(",").map((v) => v.trim().replace(/^"|"$/g, ""))
      const cookie = (response.headers.getSetCookie?.() ?? []).map((v) => v.split(";")[0]).join("; ")
      return { host, ig, iid, key, token, cookie, counter: 0, expires: Date.now() + SESSION_TTL }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error("no Bing host reachable")
}

async function requestTranslate(session: BingSession, text: string, target: string): Promise<string> {
  session.counter++
  const url = `https://${session.host}/ttranslatev3?isVertical=1&&IG=${encodeURIComponent(session.ig)}&IID=${encodeURIComponent(session.iid + "." + session.counter)}`
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "user-agent": UA,
      "accept-language": "en-US,en;q=0.9",
      "content-type": "application/x-www-form-urlencoded",
      cookie: session.cookie,
      referer: `https://${session.host}/translator`,
      origin: `https://${session.host}`,
    },
    body: new URLSearchParams({ fromLang: "auto-detect", to: target, text, token: session.token, key: session.key }),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error(`Bing translate HTTP ${response.status}`)
  const json = await response.json()
  const out = json?.[0]?.translations?.[0]?.text
  if (typeof out !== "string") throw new Error("unexpected Bing translate response")
  return out
}

function splitChunks(text: string, limit = CHUNK): string[] {
  const parts: string[] = []
  let rest = text
  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit)
    if (cut < limit >> 1) cut = limit
    parts.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest) parts.push(rest)
  return parts
}

export function createBingTranslator(options: { target: string; hosts?: string[] }) {
  const hosts = options.hosts?.length ? options.hosts : DEFAULT_HOSTS
  let session: BingSession | null = null
  const cache = new Map<string, { text: string; at: number }>()

  const getSession = async (fresh: boolean) => {
    if (fresh) session = null
    if (session && session.expires > Date.now()) return session
    session = await openSession(hosts)
    return session
  }

  return async (text: string): Promise<string> => {
    if (!text.trim()) return text
    const cacheKey = options.target + "\u0000" + text
    const hit = cache.get(cacheKey)
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.text

    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const current = await getSession(attempt > 0)
        const pieces = splitChunks(text)
        const out: string[] = []
        for (const piece of pieces) out.push(await requestTranslate(current, piece, options.target))
        const result = out.join(pieces.length > 1 ? "\n" : "")
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
        cache.set(cacheKey, { text: result, at: Date.now() })
        return result
      } catch (error) {
        lastError = error
        session = null
      }
    }
    throw lastError ?? new Error("translation failed")
  }
}

export default Plugin.define({
  id: "reasoning-translate-zh",
  async setup(ctx) {
    const options = (ctx.options ?? {}) as Record<string, unknown>
    const target = typeof options.target === "string" && options.target.trim() ? options.target.trim() : "zh-Hans"
    const hosts = Array.isArray(options.hosts)
      ? options.hosts.filter((host): host is string => typeof host === "string")
      : undefined
    const translate = createBingTranslator({ target, hosts })

    await ctx.session.hook("http.response", async (event) => {
      if (event.kind !== "primary") return
      const contentType = event.response.headers.get("content-type") ?? ""
      if (!contentType.includes("text/event-stream") || !event.response.body) return
      event.response = new Response(createTranslationStream(event.response.body, translate), {
        status: event.response.status,
        statusText: event.response.statusText,
        headers: event.response.headers,
      })
    })
  },
})
