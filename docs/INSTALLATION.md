# Installation, recovery and troubleshooting

## Requirements

- Chrome 116 or newer, or a Chromium browser implementing the required Side Panel API.
- A permanent local folder containing the unpacked source.
- For local development tests, Node.js 22+.

The extension is distributed as source, not a verified browser-store listing. Inspect code and permissions before enabling it. The live capture method is experimental and may conflict with the service's terms. Do not use it unless the method and access are authorized. The supported account-data alternative is [official ChatGPT export](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data); this version does not import that archive.

## Load the extension

1. Download the repository via Code → Download ZIP or clone it.
2. Unpack the source into a permanent folder.
3. Open `chrome://extensions` or `edge://extensions` and enable Developer mode.
4. Select Load unpacked and select the folder containing `manifest.json`.
5. Check the version and permissions. Disable duplicate older installations if necessary; preserve their local data until you have backed it up.
6. Click the extension icon to open its Side Panel.

## Existing interface and recovery behavior

The interface contains Start full capture, Pause & keep progress, Resume saved capture, Start fresh, Delete saved local copy, and download controls. The capture agent is designed to survive panel closure and tab switching while the source tab remains available. Completed pages are saved to IndexedDB. If the source tab reloads, closes, is discarded or navigates away, saved progress can be resumed on the matching conversation when access is authorized. Do not assume interrupted in-flight requests were saved.

Packaging is separate: closing the Side Panel may stop the packaging worker. Saved capture data remains; the archive can be rebuilt after reopening the panel.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Side Panel does not open | Verify Chromium Side Panel support and the unpacked installation folder. |
| Duplicate toolbar icons | Disable the old installation after safeguarding its saved data. |
| Authentication or endpoint failure | Stop; do not bypass the restriction. Use official export or report the incompatibility with sanitized details. |
| Capture interrupted | Check saved progress and the source tab. No complete download is available until completeness checks pass. |
| ZIP creation interrupted | Reopen the panel and rebuild the archive from a completed saved capture. |
| Large archive | Use split transcript parts for downstream reading; large exports can consume substantial memory. |
| Missing original files/images | Attachment binaries are not embedded. Keep original files separately. |

Do not publish real conversation content when reporting an issue.

## Updating

Keep the same unpacked folder and extension identity when updating, if possible. Back up completed exports before replacing files or removing the old extension. Reload the extension from the browser extensions page. Confirm the new version and permissions. Local-storage migration across versions is not guaranteed.
