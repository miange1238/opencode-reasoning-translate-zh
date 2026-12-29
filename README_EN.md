# opencode-reasoning-translate-zh

**Make the model's thinking speak Chinese.**

An OpenCode V2 server-side plugin that live-translates the model's reasoning (thinking) into Chinese in the streamed response. Works in the web UI, TUI, and any client connected to the OpenCode server — no Desktop app required.

[![Version](https://img.shields.io/badge/version-0.1.0-blue?style=flat-square)](https://github.com/miange1238/opencode-reasoning-translate-zh)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)
[![OpenCode](https://img.shields.io/badge/OpenCode-2.6.x-5865f2?style=flat-square)](https://opencode.ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square)](https://www.typescriptlang.org)

[中文](README.md) | English

Install · Options · Languages · Verified · Feedback

## Why this exists

Existing reasoning-translation plugins (RETC, opencode-reasoning-inline, Reasoning Translate) are all **OpenCode Desktop GUI plugins** that only work in the desktop app. OpenCode V2's web client does not load third-party GUI plugins, so there is no way to see translated thinking in the web UI or mobile app.

This plugin takes a different approach: **translate on the server, not in the client**. It intercepts the model's SSE stream on the OpenCode server, translates `reasoning_content` into Chinese, and sends it to the client — so the web UI shows Chinese thinking directly.

## At a glance

| Server-side translation | Visible in any client | Chinese passes through |
| --- | --- | --- |
| Intercepts the SSE stream on the OpenCode server and translates reasoning — no frontend changes, no Desktop app. | Web UI, TUI, mobile app — any client connected to this OpenCode server sees Chinese thinking. | Reasoning that is already Chinese passes through untouched, no translation call, no wasted time. |

## What it can do

### Live reasoning translation

Detects `choices[].delta.reasoning_content` / `choices[].delta.reasoning` in OpenAI-compatible streams and translates in batches (by paragraph or ~300 characters), so thinking appears in the web UI batch by batch as it streams.

### Multi-language targets

Not just Chinese. The target language is configurable: Simplified Chinese, Traditional Chinese, Japanese, English… any language code Bing translation supports.

### Automatic fallback on failure

On translation failure or timeout (10s), falls back to the original text without interrupting the answer. If the Bing endpoint ever breaks, reasoning still displays in the original language — the plugin never breaks a session.

### Everything else passes through untouched

Body text, tool calls, usage, end markers — everything else passes through unchanged. The plugin only touches reasoning.

## Languages

| Target language | Code | Notes |
| --- | --- | --- |
| Simplified Chinese (default) | `zh-Hans` | Default config |
| Traditional Chinese | `zh-Hant` | |
| Japanese | `ja` | |
| English | `en` | Translates non-English reasoning into English |
| Others | Any Bing language code | e.g. `ko`, `fr`, `de` |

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

## Feedback

Found a problem or have an idea? Open an [Issue](https://github.com/miange1238/opencode-reasoning-translate-zh/issues).

## License

MIT
