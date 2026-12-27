# Conversation Exporter v2.0.0

This is a major architecture change.

## Highlights

- Import the ZIP downloaded through ChatGPT's official data-export flow.
- No ChatGPT session token access, private endpoints, ChatGPT host permissions or page scraping.
- Local ZIP validation with CRC-32, safe path checks and size limits.
- Browse imported conversations and export Markdown, JSON or a complete Continuity Pack.
- Keep imported data in local IndexedDB and resume an interrupted import by selecting the same ZIP again.

## Important limitations

The main transcript follows the active `current_node` branch. Alternative branches are counted but not merged. Original attachment binaries are not embedded. Hidden system/developer instructions and private assistant reasoning are excluded. This is an unpacked Chromium extension, not a Chrome Web Store listing. Live Chrome/Edge compatibility with real exports remains to be verified by users; CI uses synthetic fixtures.

## Install

Download `conversation-exporter-v2.0.0.zip`, extract it, open `chrome://extensions`, enable Developer mode and choose **Load unpacked** on the extracted folder containing `manifest.json`.
