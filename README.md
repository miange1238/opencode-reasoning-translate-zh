# opencode-reasoning-translate-zh

**让模型思考说中文。**

OpenCode V2 服务器端插件，把模型思考（reasoning / thinking）实时翻译成中文，在 Web UI、TUI 或任何连接该 OpenCode 服务的客户端中直接显示中文思考。

[![Version](https://img.shields.io/badge/version-0.1.0-blue?style=flat-square)](https://github.com/miange1238/opencode-reasoning-translate-zh)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)
[![OpenCode](https://img.shields.io/badge/OpenCode-2.6.x-5865f2?style=flat-square)](https://opencode.ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square)](https://www.typescriptlang.org)

[English](README_EN.md) | 中文

安装 · 配置 · 语言 · 实测 · 反馈

## 为什么做这个

已有的思考翻译插件（RETC、opencode-reasoning-inline、Reasoning Translate）都是 **OpenCode Desktop 的 GUI 插件**，只能在桌面版里用。OpenCode V2 的 Web 客户端不加载第三方 GUI 插件，所以在网页版和手机 APP 上看不到中文思考。

本插件换个思路：**不在前端翻译，在服务器端翻译**。它在 OpenCode 服务端拦截模型返回的 SSE 流，把 `reasoning_content` 翻成中文再发给客户端，Web UI 里显示的思考自然就是中文的。

## 一眼看懂

| 服务器端翻译 | 任何客户端都能看 | 中文直接透传 |
| --- | --- | --- |
| 在 OpenCode 服务端拦截 SSE 流翻译思考，不改前端、不装桌面版。 | Web UI、TUI、手机 APP，任何连到这个 OpenCode 服务的客户端，看到的思考都是中文。 | 思考已经是中文的直接透传，不调用翻译，不浪费时间。 |

## 它能做什么

### 实时翻译思考

识别 OpenAI-compatible 流中的 `choices[].delta.reasoning_content` / `choices[].delta.reasoning`，按段落或约 300 字符分批翻译，边想边翻，思考在 Web UI 里按批出现。

### 多语言目标

不只翻成中文。目标语言可配：简体中文、繁体中文、日语、英语……任何 Bing 翻译支持的语言代码都能用。

### 失败自动回退

翻译失败或超时（10 秒）自动退回原文，不中断回答。Bing 接口万一失效，思考照常显示原文，插件不会把会话搞坏。

### 其余内容原样透传

正文、工具调用、usage、结束标记等其余内容原样透传，插件只动思考，不动别的。

## 语言

| 目标语言 | 代码 | 说明 |
| --- | --- | --- |
| 简体中文（默认） | `zh-Hans` | 默认配置 |
| 繁体中文 | `zh-Hant` | |
| 日语 | `ja` | |
| 英语 | `en` | 把非英文思考翻成英文 |
| 其他 | 任意 Bing 语言代码 | 如 `ko`、`fr`、`de` |

## 安装

1. 将本仓库克隆或下载到本机目录，例如 `~/.config/opencode/plugins/opencode-reasoning-translate-zh`

```sh
git clone https://github.com/miange1238/opencode-reasoning-translate-zh.git ~/.config/opencode/plugins/opencode-reasoning-translate-zh
```

2. 在全局配置 `~/.config/opencode/opencode.json` 的 `plugins` 数组里加入该目录的绝对路径（下面的 `/home/you` 请替换为你的实际主目录）：

```json
{
  "plugins": [
    "/home/you/.config/opencode/plugins/opencode-reasoning-translate-zh"
  ]
}
```

3. 保存配置即可，OpenCode 会自动重载插件，无需重启服务。

环境要求：OpenCode V2（插件 API `@opencode/plugin` 2.6.x），运行时自带 `fetch`。

## 配置

字符串形式使用默认配置（目标语言简体中文）。需要自定义时使用对象形式：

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

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `target` | `zh-Hans` | 翻译目标语言代码，如 `zh-Hans`、`zh-Hant`、`ja`、`en` |
| `hosts` | `["cn.bing.com", "www.bing.com"]` | Bing 翻译站点尝试顺序 |

## 实测

- **端到端确认**：直接请求模型原始 SSE 时，reasoning 是英文；经 OpenCode + 插件后，Web UI / 消息里的 reasoning 已变成中文，证明插件生效。
- 部分模型原始接口本身不返回 reasoning，这类模型没有思考可翻译。
- 单元测试 6/6 通过（`node --test stream.test.ts`）。

## 注意事项

- 仅支持 OpenAI-compatible Chat Completions 流式格式（`reasoning_content` 或 `reasoning` 字段）；Anthropic、OpenAI Responses 等其他格式不做处理
- 思考内容会在攒够一批（段落或约 300 字符）时翻译输出，因此 Web UI 中的思考会比原文略晚、按批出现
- 译文会被 OpenCode 当作该条消息的 reasoning 文本保存；同一模型继续对话或工具调用循环时，回传给模型的也是译文
- Bing 网页翻译是非官方接口，可能因接口调整或风控失效；失效时思考内容照常显示原文
- 未提供 GUI 设置面板（Web 客户端不支持第三方 GUI 插件）

## 开发

```sh
node --test stream.test.ts
```

- `stream.ts`：纯 SSE 流转换逻辑，无外部依赖
- `index.ts`：插件入口与 Bing 翻译实现
- `stream.test.ts`：流转换单元测试（中文透传、英文翻译、分批、失败回退等）

## 反馈

遇到问题或有改进想法，欢迎在 [Issues](https://github.com/miange1238/opencode-reasoning-translate-zh/issues) 里提。

## 许可证

MIT
