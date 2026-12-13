# OpenAI-compatible plugin demo for KISS Translator

This standalone provider plugin uses the pure declarative single-file `manifest.json` format (zero external executable scripts) with **Plugin API 3** (requires KISS Translator `>= 2.2.9`). Import the repository directly via GitHub URL, Raw JSON URL, or local JSON file, or use it as a starting point for your own declarative provider plugin.

[简体中文](README.md) · [KISS Translator](https://github.com/fishjar/kiss-translator) · [Plugin development guide](https://github.com/fishjar/kiss-translator-plugins/blob/main/docs/plugin-development-guide.en.md)

## Install and configure

1. Open **Provider Plugins** in KISS Translator and enter the repository root URL `https://github.com/fishjar/kiss-translator-plugins-openai-demo` in the GitHub project or HTTPS JSON URL field (recommended: the host pins the immutable commit SHA so cross-device restore always recovers the exact version). For a local import, download `manifest.json` and use **Import JSON**.
2. In **Service Configuration**, add a plugin service instance for the service you want. You can enable the four text capabilities individually on the same instance.
3. Set the API base URL, API key, and model ID on the instance. Include the provider's path prefix in the base URL, for example `https://api.openai.com/v1`. The plugin appends the endpoint shown below. The host injects the key as a Bearer credential. Each instance stores its own configuration.
4. Run a capability test before selecting the instance in a feature. Try `Hello` for chat, a short passage for translation, and local sample files for transcription or image text recognition.

## Services and requirements

| Service | Request endpoint | Capabilities and model requirements |
| --- | --- | --- |
| Chat and translation (LLM) | `/chat/completions` | Chat, translation, and dictionary support complete and streaming results. Subtitle segmentation uses complete results. Batch translation and subtitle segmentation require structured output that preserves input IDs. Streaming requires compatible SSE events and a terminal frame. |
| Audio transcription (ASR) | `/audio/transcriptions` | Accepts a multipart audio upload and expects JSON with a `text` field. Returns transcript text. |
| Speech synthesis | `/audio/speech` | Requires a model that supports the configured voice and MP3 output. |
| Image text recognition | `/chat/completions` | Requires a model that accepts a Base64 data URL in `image_url`. Returns recognized text for full-text workflows. |

Each instance can use a different compatible provider and model. Check which endpoints, models, parameters, and voices your provider supports, and test each capability you plan to use. Some providers implement only the text endpoint.

## Source and updates

When a version bump is merged into `main`, Actions publishes the single-file declarative plugin to [GitHub Releases](https://github.com/fishjar/kiss-translator-plugins-openai-demo/releases). Paste the stable versioned JSON download URL `https://github.com/fishjar/kiss-translator-plugins-openai-demo/releases/download/v<version>/openai-compatible-demo-<version>.json` into **Provider Plugins**, or download `openai-compatible-demo-<version>.json` (or `manifest.json` from the repository root) and install it locally via **Import JSON**.

- The single-file `manifest.json` inlines all settings, capabilities, prompts, icon, and pure declarative rules (`kind: "declarative"`) for all 4 services, with no `.js` script files.
- GitHub installation fetches `manifest.json` directly from the public repository's default branch (no ZIP archive download). Give your plugin its own ID and name when adapting this demo.
- When updating a distributed plugin, keep the plugin and service IDs stable and increment the three-part version in `manifest.json`. Update the template in **Provider Plugins**, then upgrade and test your service instances in **Service Configuration**. Existing instances use their saved snapshots.

Adapted from the [official OpenAI-compatible plugin](https://github.com/fishjar/kiss-translator-plugins/tree/f985236bef25a110832bf004fd68dc65ced5e79b/plugins/openai-compatible-bundle) under the [MIT license](LICENSE).

## Prompt rules and tests

When both raw system and user templates are blank (missing, null, empty or whitespace), the host uses a complete default pair: the selected valid preset, then plugin defaults, then host task defaults. If either template has content, the other stays empty; source text, glossary and tone are never appended implicitly. Custom templates that render entirely blank fail instead of falling back. Rendering runs once. Runtime fallback retains empty-pair defaults without overwriting saved configuration.

Use `{{text}}` for single translation and dictionary input, `{{segments}}` for batches and `{{glossary}}` for terminology. Capability tests follow the same rules. Subtitle JSON, chat messages and image inputs keep their task protocols.

With adjacent host and official plugin dependencies installed, run `node --test tests/prompts.test.cjs`. Override paths with `KISS_TRANSLATOR_ROOT` and `KISS_TRANSLATOR_PLUGINS_ROOT`. Tests use the real host, SDK and executor with mocked HTTP.

VLM defaults to Plain text recognition: visual wraps within prose paragraphs are merged, genuine paragraphs are separated by blank lines, and structural breaks in headings, lists, tables, code, and poetry are preserved. Document to Markdown remains a separate option. Upgrade existing service snapshots to obtain the new presets; custom prompts and explicitly selected presets remain effective.
