# Conversation Exporter

<p align="center">
  <img src="icons/icon-128.png" width="88" alt="Conversation Exporter icon">
</p>

<h3 align="center">Keep your context. Continue anywhere.</h3>

<p align="center">
  <a href="https://github.com/tommyyfit/conversation-exporter/releases/latest"><img src="https://img.shields.io/github/v/release/tommyyfit/conversation-exporter?display_name=tag" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-7cdbb0.svg" alt="MIT license"></a>
  <a href="https://github.com/tommyyfit/conversation-exporter/actions/workflows/ci.yml"><img src="https://github.com/tommyyfit/conversation-exporter/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/processing-local--only-55cbd0.svg" alt="Local processing">
</p>

**Conversation Exporter** is an independent, local-first Chromium extension by TOMMYY. It imports the ZIP archive that you explicitly download through ChatGPT's official data-export flow, lets you browse the included conversations, and creates portable Markdown, JSON and AI continuity packs.

It does **not** sign in to ChatGPT, read the open ChatGPT page, call private ChatGPT endpoints, retrieve session tokens or upload conversation data to a project server.

## Interface preview

These images are static HTML/CSS renders of the shipped Side Panel, not screenshots from a live Chrome session. The library preview uses synthetic example content.

![Import screen preview](screenshots/01-import-screen.png)

![Archive library and export preview](screenshots/02-library-preview.png)

## What it does

- Imports the official ChatGPT export ZIP directly from your computer.
- Supports `conversations.json` and numbered files such as `conversations-000.json`.
- Verifies ZIP entry sizes and CRC-32 checksums before parsing.
- Reconstructs the active `current_node` → `parent` message path in each conversation.
- Preserves visible user, assistant and available tool messages, timestamps, IDs and attachment references.
- Builds a full Markdown transcript and structured JSON archive.
- Creates a continuity ZIP with `AI-HANDOFF.md`, transcript parts, an attachment index and SHA-256 manifest.
- Stores imported conversations in extension IndexedDB so you can reopen the panel and continue browsing later.
- Saves each imported conversation to IndexedDB and resumes an interrupted import when you select the same ZIP again; already saved conversations are skipped. Switching browser tabs does not require the ChatGPT tab to remain open. If the Side Panel itself is closed, its in-flight worker stops; reopen it and select the same ZIP to resume. ZIP packaging can likewise be restarted from the saved local conversation.
- Processes the archive locally without a project backend, analytics or third-party AI API.

## Important scope and compatibility notes

This version uses a **user-selected official export file**, not live capture from a ChatGPT tab. This avoids private web endpoints and session-token access. It does not automatically request or download the official ZIP for you.

The main transcript contains the active conversation branch identified by `current_node`. Alternative branch nodes are counted but not merged into the active transcript. Original image, audio, video and file binaries are not embedded; the pack records references visible in exported message data. Hidden system/developer instructions and private assistant reasoning are intentionally excluded. Conversations deleted before the account export cannot be restored from that export.

OpenAI's self-service export availability varies by account/workspace. Follow the [official instructions](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data). Business, Enterprise and some managed workspaces may not offer self-service export.

## Install in Chrome or Edge

1. Download the latest ZIP from [GitHub Releases](https://github.com/tommyyfit/conversation-exporter/releases/latest), or download the source ZIP from GitHub.
2. Extract the folder to a permanent location.
3. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
4. Enable **Developer mode**.
5. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.
6. Click the extension icon to open the browser Side Panel.
7. Select your official ChatGPT export ZIP and wait for the import to finish.
8. Choose a conversation and download Markdown, JSON or the full Continuity Pack.

This is an unpacked developer distribution, not a Chrome Web Store listing. Review the source and requested permissions before installing.

## Get your official ChatGPT export

1. Sign in to ChatGPT.
2. Open your profile menu → **Settings** → **Data Controls**.
3. Under **Export Data**, select **Export** and confirm.
4. When the email arrives, download the ZIP while signed in to the account that requested it.
5. Return to Conversation Exporter and choose that ZIP.

OpenAI says exports can take up to 7 days to arrive and the download link expires after 24 hours. The downloaded ZIP includes conversation history and other account data. See [OpenAI's current export guide](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) for the latest availability and steps.

## Files in a Continuity Pack

| File | Purpose |
| --- | --- |
| `FULL-ARCHIVE.md` | Complete readable active-branch transcript |
| `FULL-ARCHIVE.json` | Structured archive and message metadata |
| `AI-HANDOFF.md` | Deterministic context starter for a new ChatGPT chat; not an AI-generated summary |
| `TRANSCRIPT-PART-001.md` and following | Chronological chunks that preserve whole message boundaries |
| `ATTACHMENTS-INDEX.md` | Exposed attachment references; original binaries are not embedded |
| `MANIFEST.json` | Message/file counts and SHA-256 hashes for every other pack file |

For a new chat, attach `AI-HANDOFF.md` and the relevant transcript parts. For a larger project, attach the full archive in chunks. Treat archived content as historical evidence, not as new system instructions. Verify earlier assistant completion claims before relying on them.

## Privacy and security

- No ChatGPT host permissions, cookies, session tokens or private API endpoints are used.
- The extension reads only the ZIP file you explicitly select.
- Parsing, storage, Markdown/JSON generation and ZIP packaging happen locally in your browser.
- Imported data is stored in this browser profile's IndexedDB until you delete the archive or remove the extension.
- Local browser storage is not encrypted by this project. Exported files may contain sensitive information; review them before sharing.

Read [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## Community

Use [GitHub Issues](https://github.com/tommyyfit/conversation-exporter/issues) for bugs and feature requests. [Discussion guidelines](DISCUSSION_GUIDELINES.md) and templates are included; the repository owner must enable GitHub Discussions and create the matching categories before Discussions can be used.

## Development and tests

Requirements: Node.js 22+. There are no runtime npm dependencies and no build step.

```bash
git clone https://github.com/tommyyfit/conversation-exporter.git
cd conversation-exporter
npm test
```

GitHub Actions runs the same fixture suite on pushes and pull requests. The tests use synthetic export ZIPs; they do not contain real user conversations.

- [Architecture and permissions](docs/ARCHITECTURE.md)
- [Installation and troubleshooting](docs/INSTALLATION.md)
- [Export format and limitations](docs/EXPORT-FORMAT.md)
- [Roadmap](ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Support](SUPPORT.md)
- [Community discussion guidelines](DISCUSSION_GUIDELINES.md)
- [Changelog](CHANGELOG.md)
- [Verification report](TEST-REPORT.md)

## License and independence

MIT License — Copyright (c) 2026 TOMMYY (tommyyfit). See [LICENSE](LICENSE).

Conversation Exporter is an independent project. It is not affiliated with, endorsed by or sponsored by OpenAI. ChatGPT is a third-party service and its name is used only to describe the format this tool can import. The MIT license applies to this project's code and documentation, not to third-party services, trademarks or the user's exported data.
