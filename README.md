# opencode-reasoning-translate-zh

OpenCode V2 服务器端插件：把模型思考（reasoning / thinking）实时翻译成中文，在 Web UI、TUI 或任何连接该 OpenCode 服务的客户端中直接显示中文思考。

> **English:** An OpenCode V2 server-side plugin that live-translates the model's reasoning (thinking) into Chinese in the streamed response. Works in the web UI, TUI, and any client connected to the OpenCode server — no Desktop app required.

## 为什么做这个

已有的思考翻译插件（RETC、opencode-reasoning-inline、Reasoning Translate）都是 **OpenCode Desktop 的 GUI 插件**，只能在桌面版里用。OpenCode V2 的 Web 客户端不加载第三方 GUI 插件，所以在网页版和手机 APP 上看不到中文思考。

本插件换个思路：**不在前端翻译，在服务器端翻译**。它在 OpenCode 服务端拦截模型返回的 SSE 流，把 `reasoning_content` 翻成中文再发给客户端，Web UI 里显示的思考自然就是中文的。

## 原理

插件注册 OpenCode 的 `ctx.session.hook("http.response")` 钩子，在每个主对话请求返回前包装回答流（SSE）：

- 识别 OpenAI-compatible 流中的 `choices[].delta.reasoning_content` / `choices[].delta.reasoning` 文本
- 已是中文的思考直接透传，不调用翻译
- 其他语言按段落或约 300 字符分批，通过 Bing 网页翻译（`ttranslatev3`）翻成目标语言后写入流
- 正文、工具调用、usage、结束标记等其余内容原样透传
- 翻译失败或超时（10 秒）自动退回原文，不中断回答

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

## 配置项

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

- **端到端确认**：直接请求 `amd/GLM-5.3-Flash` 原始 SSE 时，reasoning 是英文；经 OpenCode + 插件后，Web UI / 消息里的 reasoning 已变成中文，证明插件生效。
- `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Flash` 原始接口本身不返回 reasoning，所以没有思考可翻译。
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

## 许可证

MIT
