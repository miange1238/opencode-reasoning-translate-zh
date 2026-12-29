import { test } from "node:test"
import assert from "node:assert/strict"
import { createTranslationStream } from "./stream.ts"

function source(chunks: string[]) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder()
  let out = ""
  for await (const value of stream) out += decoder.decode(value, { stream: true })
  return out + decoder.decode()
}

function frames(sse: string) {
  return sse
    .split(/\r?\n\r?\n/)
    .filter((event) => event.startsWith("data: {"))
    .map((event) => JSON.parse(event.slice(6)))
}

function frame(delta: any) {
  return `data: ${JSON.stringify({ id: "t", model: "m", choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`
}

function reasoningText(sse: string) {
  return frames(sse)
    .map((chunk: any) => chunk.choices[0]?.delta?.reasoning_content ?? "")
    .join("")
}

test("英文思考被翻译后再输出，正文原样", async () => {
  const text = "Let me check the repository first before changing the parser."
  const input = frame({ role: "assistant", content: "" }) + frame({ reasoning_content: text }) + frame({ content: "Hello" }) + "data: [DONE]\n\n"
  const output = await collect(createTranslationStream(source([input]), async (value) => `【${value}】`))
  assert.equal(reasoningText(output), `【${text}】`)
  assert.match(output, /"content":"Hello"/)
  assert.ok(output.indexOf("【") < output.indexOf("Hello"), "译文应先于正文")
})

test("中文思考直接透传，不调用翻译", async () => {
  let calls = 0
  const input = frame({ reasoning_content: "让我先检查仓库，然后再改动代码。" }) + frame({ content: "好的" }) + "data: [DONE]\n\n"
  const output = await collect(
    createTranslationStream(source([input]), async (value) => {
      calls++
      return `【${value}】`
    }),
  )
  assert.equal(calls, 0)
  assert.equal(output, input)
})

test("长思考按阈值分批翻译，拼接后内容完整", async () => {
  let calls = 0
  const text = "word ".repeat(80).trim()
  const input = frame({ reasoning_content: text }) + frame({ content: "done" }) + "data: [DONE]\n\n"
  const output = await collect(
    createTranslationStream(source([input]), async (value) => {
      calls++
      return value.toUpperCase()
    }),
  )
  assert.ok(calls >= 2, `应分批翻译，实际 ${calls} 次`)
  assert.equal(reasoningText(output), text.toUpperCase())
})

test("翻译失败退回原文，不中断流", async () => {
  const text = "This reasoning should survive even if translation fails."
  const input = frame({ reasoning_content: text }) + frame({ content: "ok" }) + "data: [DONE]\n\n"
  const output = await collect(
    createTranslationStream(source([input]), async () => {
      throw new Error("network down")
    }),
  )
  assert.equal(reasoningText(output), text)
  assert.match(output, /"content":"ok"/)
})

test("无 reasoning 的流完全不变", async () => {
  const input = frame({ role: "assistant", content: "" }) + frame({ content: "hi" }) + "data: [DONE]\n\n"
  const output = await collect(createTranslationStream(source([input]), async () => "不应该被调用"))
  assert.equal(output, input)
})

test("跨 chunk 截断的 SSE 事件也能正确解析", async () => {
  const text = "Check the parser and then fix the failing test case."
  const input = frame({ reasoning_content: text }) + frame({ content: "ok" })
  const encoder = new TextEncoder()
  const middle = Math.floor(input.length / 2)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(input.slice(0, middle)))
      controller.enqueue(encoder.encode(input.slice(middle)))
      controller.close()
    },
  })
  const output = await collect(createTranslationStream(stream, async (value) => `【${value}】`))
  assert.equal(reasoningText(output), `【${text}】`)
})
