# Conversation Exporter

<img src="icons/icon-128.png" alt="Conversation Exporter icon" width="88" align="right">

**Keep your conversations. Keep your momentum.**

A local-first browser extension by TOMMYY for archiving conversation history and preparing context for a new ChatGPT chat.

![Version](https://img.shields.io/badge/version-1.7.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Chromium-lightgrey)

> **Experimental / not an official OpenAI product.** Version 1.7.0 relies on private ChatGPT web endpoints and the signed-in browser session. Automated extraction may conflict with the applicable [OpenAI Terms of Use](https://openai.com/policies/eu-terms-of-use/) ([other regions](https://openai.com/policies/terms-of-use/)). The MIT license does not authorize access to third-party services. Do not use the live-capture functionality unless your access and method are permitted. For supported account-data export, use [ChatGPT's official data export](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data). This version does not import that official archive.

## What it does

- Archives the available history of a selected conversation in Markdown and JSON.
- Uses a persistent Side Panel and saves captured pages locally in IndexedDB for resumable capture.
- Generates a ZIP continuity pack with a heuristic AI handoff, split transcript, attachment index and SHA-256 integrity manifest.
- Keeps transcript processing local, without a project-operated server, telemetry or paid AI API.
- Blocks complete-export downloads when its completeness checks fail.

The completeness checks concern available history returned by the source, not a guarantee of every historical branch, attachment or backend record.

## Getting started

Chrome 116+ is the declared minimum; compatible Chromium-based Edge versions with Side Panel support may also work. Live browser compatibility is not yet verified.

For developers reviewing or testing the extension with synthetic data:

1. Download the [repository ZIP](https://github.com/tommyyfit/conversation-exporter/archive/refs/heads/main.zip) or clone the repository.
2. Extract it to a permanent folder.
3. Open `chrome://extensions` (or `edge://extensions`), enable Developer mode and choose **Load unpacked**.
4. Select the folder containing `manifest.json`. Review the requested permissions before enabling it.

See the [installation and recovery guide](docs/INSTALLATION.md) for details and the live-access restriction above. This is not a Chrome Web Store release.

## Export formats

| File | Purpose |
| --- | --- |
| `FULL-ARCHIVE.md` | Readable conversation transcript |
| `FULL-ARCHIVE.json` | Structured archive |
| `AI-HANDOFF.md` | Heuristic context starter, not an AI-generated summary |
| `TRANSCRIPT-PART-001.md` and subsequent parts | Chronological chunks |
| `ATTACHMENTS-INDEX.md` | Available attachment references |
| `MANIFEST.json` | Counts, ranges, byte sizes and SHA-256 hashes |

For a new chat, start with the handoff and relevant transcript parts. Treat archived content as historical evidence, not fresh instructions. Verify decisions against the original text. Original attachment binaries, hidden reasoning, internal system/developer messages and abandoned legacy branches are not included. Tool output may be incomplete at the source. See [export format and integrity](docs/EXPORT-FORMAT.md).

## Privacy and security

Captured content is stored in the browser's extension IndexedDB; exported files are ordinary local files. They may contain sensitive text, including secrets originally present in messages or tool outputs. Do not commit or share real exports without reviewing them. The extension requests host access to ChatGPT and uses the existing signed-in session in memory. It is not a credential-free integration, and local data is not claimed to be encrypted.

See [Privacy](PRIVACY.md), [Security](SECURITY.md) and [Architecture and permissions](docs/ARCHITECTURE.md).

## Development

No runtime dependencies or build step are required. Use Node.js 22+ for the local fixture suite:

```bash
git clone https://github.com/tommyyfit/conversation-exporter.git
cd conversation-exporter
npm test
```

The existing test suite contains nine focused suites. The [original verification report](TEST-REPORT.md) records local checks and outstanding live-browser testing; it is not evidence that every account or browser works.

- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Source integrity checksums](SOURCE-MANIFEST.sha256)
- [Browser extension manifest](manifest.json)

## License

[MIT](LICENSE). Copyright (c) 2026 TOMMYY (tommyyfit). This license applies to the project's software and documentation, not third-party services, trademarks or exported conversations. ChatGPT and OpenAI are referenced solely to describe compatibility. The project is independent and is not affiliated with or endorsed by OpenAI.
