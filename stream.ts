// 把 OpenAI-compatible SSE 流里的 reasoning（思考）文本翻译成目标语言。
// 纯流处理、不依赖 opencode，方便直接跑 node --test。

export type TranslateText = (text: string) => Promise<string>

const REASONING_FIELDS = ["reasoning_content", "reasoning"]
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/

function cjkCount(text: string) {
  let n = 0
  for (const ch of text) if (CJK.test(ch)) n++
  return n
}

// 已经是中文的思考不再翻译（比例阈值防中英混杂误判）
function isChinese(text: string) {
  let total = 0
  let cjk = 0
  for (const ch of text) {
    if (/\s/.test(ch)) continue
    total++
    if (CJK.test(ch)) cjk++
  }
  return total > 0 && cjk / total > 0.3
}

function eventData(raw: string): string | null {
  const parts: string[] = []
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith("data:")) parts.push(line.slice(5).trimStart())
  }
  if (!parts.length) return null
  return parts.join("\n").trim()
}

// 克隆最近一个 reasoning chunk，改成译文 delta，避免伪造 id/model 等字段
function deltaEvent(template: any, field: string, text: string) {
  const choices = Array.isArray(template?.choices) ? template.choices : []
  const first = choices[0] && typeof choices[0] === "object" ? choices[0] : {}
  const chunk = {
    ...template,
    choices: [{ ...first, delta: { [field]: text }, finish_reason: null }, ...choices.slice(1)],
  }
  return `data: ${JSON.stringify(chunk)}\n\n`
}

export type StreamOptions = {
  /** 攒够多少字符就先翻译一批，默认 300 */
  chunkChars?: number
}

export function createTranslationStream(
  body: ReadableStream<Uint8Array>,
  translate: TranslateText,
  options: StreamOptions = {},
): ReadableStream<Uint8Array> {
  const threshold = Math.max(60, options.chunkChars ?? 300)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  let closed = false

  return new ReadableStream<Uint8Array>({
    start(controller) {
      reader = body.getReader()

      const state = {
        mode: "unknown" as "unknown" | "raw" | "zh",
        buf: "",
        pending: "",
        template: null as any,
        field: "reasoning_content",
      }

      const emit = (text: string) => {
        if (closed || !text) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          closed = true
        }
      }

      const finish = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {}
      }

      const reset = () => {
        state.mode = "unknown"
        state.buf = ""
        state.pending = ""
        state.template = null
      }

      const emitTranslated = async (source: string) => {
        if (!source || !state.template) return
        if (!source.trim()) {
          emit(deltaEvent(state.template, state.field, source))
          return
        }
        let text = source
        if (!isChinese(source)) {
          try {
            text = (await translate(source)) || source
          } catch {
            text = source // 翻译失败退回原文，保证不丢内容、不中断流
          }
        }
        emit(deltaEvent(state.template, state.field, text))
      }

      const flushPending = async () => {
        if (!state.pending) return
        const source = state.pending
        state.pending = ""
        await emitTranslated(source)
      }

      // 有段落分隔先翻到最后一个空行；否则攒到阈值后在空白处切一刀
      const splitPending = async () => {
        for (;;) {
          if (!state.pending) return
          const para = state.pending.lastIndexOf("\n\n")
          if (para >= 0) {
            const head = state.pending.slice(0, para + 2)
            state.pending = state.pending.slice(para + 2)
            await emitTranslated(head)
            continue
          }
          if (state.pending.length < threshold) return
          let cut = state.pending.lastIndexOf(" ", threshold)
          if (cut < threshold >> 1) cut = threshold
          const head = state.pending.slice(0, cut)
          state.pending = state.pending.slice(cut)
          await emitTranslated(head)
        }
      }

      const flushBlock = async () => {
        if (state.mode === "zh") await flushPending()
        if (state.mode === "unknown" && state.buf) {
          const source = state.buf
          state.buf = ""
          await emitTranslated(source)
        }
        reset()
      }

      const onReasoning = async (raw: string, base: any, field: string, text: string) => {
        state.template = base
        state.field = field

        if (state.mode === "raw") {
          emit(raw)
          return
        }
        if (state.mode === "zh") {
          state.pending += text
          await splitPending()
          return
        }

        state.buf += text
        if (cjkCount(state.buf) >= 4 && isChinese(state.buf)) {
          state.mode = "raw"
          const buffered = state.buf
          state.buf = ""
          emit(deltaEvent(state.template, state.field, buffered))
          return
        }
        if (state.buf.trim().length < 40 && cjkCount(state.buf) < 4) return

        state.mode = "zh"
        state.pending = state.buf
        state.buf = ""
        await splitPending()
      }

      const handle = async (raw: string) => {
        const data = eventData(raw)
        if (data === null || data === "[DONE]") {
          await flushBlock()
          emit(raw)
          return
        }
        let json: any
        try {
          json = JSON.parse(data)
        } catch {
          await flushBlock()
          emit(raw)
          return
        }
        const delta = Array.isArray(json?.choices) ? json.choices[0]?.delta : undefined
        let field = ""
        if (delta && typeof delta === "object") {
          for (const name of REASONING_FIELDS) {
            if (typeof delta[name] === "string" && delta[name].length > 0) {
              field = name
              break
            }
          }
        }
        if (field) {
          await onReasoning(raw, json, field, delta[field])
          return
        }
        await flushBlock()
        emit(raw)
      }

      ;(async () => {
        let buffer = ""
        try {
          for (;;) {
            const { value, done } = await reader!.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            for (;;) {
              const match = /\r?\n\r?\n/.exec(buffer)
              if (!match) break
              const raw = buffer.slice(0, match.index + match[0].length)
              buffer = buffer.slice(match.index + match[0].length)
              await handle(raw)
            }
          }
          buffer += decoder.decode()
          await flushBlock()
          if (buffer) emit(buffer)
          finish()
        } catch {
          finish() // 上游中断或用户取消：安静收尾
        }
      })()
    },
    cancel(reason) {
      closed = true
      reader?.cancel(reason).catch(() => {})
    },
  })
}
