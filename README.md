# 简约翻译 · OpenAI 兼容外部插件示例

简约翻译的独立接口插件示例，采用纯声明式单文件 `manifest.json` 格式（零外部可执行脚本），使用 **Plugin API 3**（要求简约翻译宿主版本 `>= 2.2.9`）。仓库根目录的 `manifest.json` 可直接通过 GitHub 地址、Raw JSON 链接或本地 JSON 文件导入，也可作为开发其他声明式接口插件的起点。

[English](README.en.md) · [简约翻译](https://github.com/fishjar/kiss-translator) · [插件开发指南](https://github.com/fishjar/kiss-translator-plugins/blob/main/docs/plugin-development-guide.md)

## 安装与配置

1. 进入简约翻译设置的「接口插件」，在「GitHub 项目地址或 HTTPS JSON 链接」输入仓库根地址 `https://github.com/fishjar/kiss-translator-plugins-openai-demo` 并安装（推荐：宿主会自动固定安装时的不可变 Commit SHA，便于后续跨设备按原版本恢复）。也可以下载仓库根目录的 `manifest.json`，通过「导入 JSON」直接导入。
2. 到「服务配置 → 添加 → 插件接口」选择所需服务并创建实例。文本服务的四项能力可以在同一个实例中分别启用。
3. 在实例中填写 API 基础地址、API Key 和模型 ID 后保存。基础地址包含服务商要求的路径前缀，例如 `https://api.openai.com/v1`。插件会在其后追加下表中的端点。API Key 由宿主作为 Bearer 凭据注入，每个实例独立保存配置。
4. 先在实例下方运行能力测试，再在对应场景选择该实例。聊天可输入 `Hello`，翻译可用一段短文本，语音识别和图片识别需要选取本地样本。

## 服务与兼容要求

| 服务 | 请求端点 | 能力与模型要求 |
| --- | --- | --- |
| 对话与翻译（LLM） | `/chat/completions` | 聊天、翻译和 AI 词典支持完整及流式输出，字幕断句使用完整输出。批量翻译和字幕断句要求模型按提示词返回结构化结果并保留输入 ID。流式请求要求服务返回兼容的 SSE 及结束帧。 |
| 语音识别（ASR） | `/audio/transcriptions` | 模型需接受 multipart 音频上传并返回包含 `text` 的 JSON。实例提供全文转写。 |
| 语音合成 | `/audio/speech` | 模型需支持实例配置的音色和 MP3 输出。 |
| 图片全文识别 | `/chat/completions` | 模型需接受 `image_url` 中的 Base64 data URL，输出全文。适用于全文识别场景。 |

各实例可以使用不同的兼容服务和模型。请根据服务商支持的端点、模型、参数和音色填写配置，并按所需能力分别测试。支持聊天的服务可能仅实现文本端点。

## 目录与更新

升版合并到 `main` 后，Actions 会把单文件声明式插件发布到 [GitHub Releases](https://github.com/fishjar/kiss-translator-plugins-openai-demo/releases)。可直接使用稳定的版本化下载链接 `https://github.com/fishjar/kiss-translator-plugins-openai-demo/releases/download/v<版本>/openai-compatible-demo-<版本>.json` 在「接口插件」页面粘贴安装，或下载该 `openai-compatible-demo-<版本>.json` 文件（以及仓库根目录的 `manifest.json`）后通过「导入 JSON」进行本地安装。

- `manifest.json` 单文件内联声明了配置、能力、提示词、图标以及全部 4 个服务的纯声明式协议规则（`kind: "declarative"`），不包含任何 `.js` 脚本文件。
- GitHub 安装直接读取公开仓库默认分支根目录的 `manifest.json`（不下载 ZIP 归档），导入前无需构建。将示例改作自己的插件时，请换用独立的插件 ID 和名称。
- 修改已分发的插件后保持插件 ID 和服务 ID 稳定，提高 `manifest.json` 中的三段版本号。先在「接口插件」中更新模板，再在「服务配置」中升级实例并测试。现有实例使用各自保存的快照。

代码源自[官方 OpenAI 兼容插件](https://github.com/fishjar/kiss-translator-plugins/tree/f985236bef25a110832bf004fd68dc65ced5e79b/plugins/openai-compatible-bundle)，采用 [MIT 许可证](LICENSE)。

## 提示词规则与测试

原始系统和用户模板都为空（缺失、null、空字符串或纯空白）时使用完整默认模板：有效选定预设优先，其次插件预设，再次宿主任务默认模板。只填一边时，另一边保持空，不自动补原文、术语或语气。自定义模板展开后均为空则报错，不再回退。占位符只展开一次。运行时回退保留空模板对默认行为，且不覆盖已有实例配置。

单句和词典使用 `{{text}}`，批量使用 `{{segments}}`，术语使用 `{{glossary}}`。能力测试复用相同规则；字幕 JSON、聊天 messages 和图片继续遵循固定协议。

安装相邻宿主及官方插件仓库依赖后运行 `node --test tests/prompts.test.cjs`。可用 `KISS_TRANSLATOR_ROOT` 和 `KISS_TRANSLATOR_PLUGINS_ROOT` 指定位置。测试使用真实宿主、SDK 和执行器，只模拟 HTTP。

VLM 默认使用「纯文本识别」：合并段内视觉折行，以空行区分真实段落，保留标题、列表、表格、代码和诗歌的结构换行。「文档转 Markdown」为独立可选项。已有实例需升级服务快照；自定义提示词和显式选择的预设保持有效。
