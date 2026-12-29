# opencode-reasoning-translate-zh

[中文](README.md) | English

An OpenCode V2 server-side plugin that live-translates the model's reasoning (thinking) into Chinese in the streamed response. Works in the web UI, TUI, and any client connected to the OpenCode server — no Desktop app required.

## Why this exists

Existing reasoning-translation plugins (RETC, opencode-reasoning-inline, Reasoning Translate) are all **OpenCode Desktop GUI plugins** that only work in the desktop app. OpenCode V2's web client does not load third-party GUI plugins, so there is no way to see translated thinking in the web UI or mobile app.

This plugin takes a different approach: **translate on the server, not in the client**. It intercepts the model's SSE stream on the OpenCode server, translates `reasoning_content` into Chinese, and sends it to the client — so the web UI shows Chinese thinking directly.

## How it works

The plugin registers OpenCode's `ctx.session.hook("http.response")` hook and wraps the response stream (SSE) before each primary request returns:

- Detects `choices[].delta.reasoning_content` / `choices[].delta.reasoning` text in OpenAI-compatible streams
- Reasoning that is already Chinese passes through without calling translation
- Other languages are translated in batches (by paragraph or ~300 characters) via Bing web translation (`ttranslatev3`) into the target language, then written into the stream
- Everything else (body text, tool calls, usage, end markers) passes through unchanged
- On translation failure or timeout (10s), falls back to the original text without interrupting the answer

## Install

1. Clone or download this repository to a local directory, e.g. `~/.config/opencode/plugins/opencode-reasoning-translate-zh`

```sh
git clone https://github.com/miange1238/opencode-reasoning-translate-zh.git ~/.config/opencode/plugins/opencode-reasoning-translate-zh
```

2. Add the directory's absolute path to the `plugins` array in your global config `~/.config/opencode/opencode.json` (replace `/home/you` with your actual home directory):

```json
{
  "plugins": [
    "/home/you/.config/opencode/plugins/opencode-reasoning-translate-zh"
  ]
}
```

3. Save the config. OpenCode reloads plugins automatically — no service restart needed.

Requirements: OpenCode V2 (plugin API `@opencode/plugin` 2.6.x), runtime with built-in `fetch`.

## Options

A plain string uses the default config (target language Simplified Chinese). Use the object form to customize:

```json
{
  "plugins": [
    {
      "package": "/home/you/.config/opencode/plugins/opencode-reasoning-translate-zh",
      "options": {
        "target": "zh-Hans",
        "hosts": ["cn.bing.com", "www.bing.com"]
      }
    }
  ]
}
```

| Option | Default | Description |
| --- | --- | --- |
| `target` | `zh-Hans` | Target language code, e.g. `zh-Hans`, `zh-Hant`, `ja`, `en` |
| `hosts` | `["cn.bing.com", "www.bing.com"]` | Bing translation sites to try, in order |

## Verified

- **End-to-end confirmed**: requesting the model's raw SSE directly returns English reasoning; after going through OpenCode + this plugin, the reasoning in the web UI / messages is Chinese — the plugin works.
- Some models' raw APIs do not return reasoning at all, so there is nothing to translate for them.
- Unit tests 6/6 pass (`node --test stream.test.ts`).

## Notes

- Only OpenAI-compatible Chat Completions streaming format is supported (`reasoning_content` or `reasoning` fields); other formats such as Anthropic or OpenAI Responses are passed through untouched
- Reasoning is translated once a batch is ready (a paragraph or ~300 characters), so thinking in the web UI appears slightly later and in batches
- The translated text is saved by OpenCode as the message's reasoning text; when the same model continues the conversation or a tool-call loop, the translated text is what gets sent back to the model
- Bing web translation is an unofficial endpoint that may break if the interface changes or rate limiting kicks in; when it fails, reasoning still displays in the original language
- No GUI settings panel (the web client does not support third-party GUI plugins)

## Development

```sh
node --test stream.test.ts
```

- `stream.ts`: pure SSE stream transformation, no external dependencies
- `index.ts`: plugin entry and Bing translation implementation
- `stream.test.ts`: stream transformation unit tests (Chinese passthrough, English translation, batching, failure fallback, etc.)

## License

MIT
