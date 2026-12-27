# Installation and troubleshooting

## Requirements

- Chrome 116+ or a Chromium browser with the Side Panel API.
- Node.js 22+ only if running the developer test suite.
- A ZIP downloaded through ChatGPT's official data-export flow.

## Install from a GitHub Release

1. Open [Releases](https://github.com/tommyyfit/conversation-exporter/releases).
2. Download `conversation-exporter-v2.0.0.zip` and extract it to a permanent folder.
3. Open `chrome://extensions` or `edge://extensions`.
4. Enable Developer mode.
5. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
6. Click the extension toolbar icon to open the Side Panel.

The project is currently distributed as an unpacked extension, not through the Chrome Web Store. Review the source and manifest before enabling it.

## Request an official ChatGPT export

1. Sign in to ChatGPT.
2. Open profile menu → Settings → Data Controls.
3. Under Export Data, select Export and confirm.
4. When the export notification arrives, download the ZIP while signed in to the same account.
5. Select that ZIP in Conversation Exporter.

Follow [OpenAI's current instructions](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data). Settings export is available for Free, Go, Plus, Pro and eligible Edu workspaces, but not Business, Enterprise or ChatGPT for Healthcare workspaces. Edu eligibility depends on workspace settings and role. OpenAI currently says exports can take up to 7 days and settings-export links expire after 24 hours.

## Resume an interrupted import

Every successfully processed conversation is stored in IndexedDB. Switching to another browser tab does not require the ChatGPT tab to stay open because the importer reads the selected local ZIP. If the Side Panel closes or the browser stops during import, its in-flight worker stops, but completed conversation records remain saved. Reopen the Side Panel and select the same ZIP again; the archive SHA-256 is used as its import ID and already saved conversation IDs are skipped. The ZIP itself is not retained, so the file must still be available on your device. If the Side Panel closes while a Continuity Pack is being built, reopen it and start the download again from the saved conversation.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| No conversations found | Select the original ChatGPT ZIP and confirm it contains `conversations.json` or numbered variants. |
| Invalid ZIP or CRC error | Re-download the official ZIP; do not rename a non-ZIP file to `.zip`. |
| Import interrupted | Re-select the same ZIP; saved conversations are skipped. |
| Some conversations skipped | Open the import warning message; malformed or unsupported records are not silently treated as imported. |
| Missing image/file contents | Original attachment binaries are not embedded. Keep the original export folder. |
| Large archive runs out of memory | Try a device with more available memory. The importer enforces a 512 MiB compressed-file limit but cannot guarantee performance for every large JSON file. |
| Side Panel does not open | Confirm Chrome 116+ and reload the unpacked extension from `chrome://extensions`. |

## Update

Download and extract the newer release to a permanent folder, then use **Reload** on `chrome://extensions` and select the new folder if you use Load unpacked. IndexedDB is versioned and the v1.7 legacy stores are preserved during upgrade. Back up important generated archives before updating. Removing the extension may delete its local extension storage.
