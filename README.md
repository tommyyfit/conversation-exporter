# TOMMYY Conversation Exporter

**Version 1.7.0** · Chrome and Edge · Manifest V3

A local-only browser extension for exporting the complete currently open ChatGPT conversation and creating a reusable AI continuity pack.

The exporter is designed to avoid silently presenting a partial transcript as complete. It follows the available conversation history until the backend confirms the end of pagination, or verifies the legacy message-parent chain reaches its root. If completeness cannot be proven, downloads remain disabled and saved progress is kept for retry or resume.

## What's included in v1.7.0

- A persistent browser Side Panel instead of a short-lived toolbar popup.
- Custom cyan–violet extension icon in 16, 32, 48 and 128 px sizes (plus a 256 px source asset).
- A capture agent running in the original ChatGPT tab, independent of the Side Panel document.
- Immediate IndexedDB persistence of each fetched history page and its cursor metadata.
- Pause and resume from the last saved cursor after a tab reload, tab close or browser restart.
- Safe rebinding only when a newly opened tab matches the saved conversation ID.
- A dedicated Web Worker for Markdown, JSON and ZIP packaging.
- Capture progress, saved-page metrics, first/latest-message previews, retry/error feedback and local-data deletion.
- Light/dark system theme support, reduced-motion support, keyboard focus states and responsive Side Panel layout.
- No third-party dependencies, analytics, external servers or additional account access.

## Install

1. Download this repository using **Code → Download ZIP**, or clone it with Git.
2. Extract the ZIP to a permanent local folder.
3. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge (Chrome 116+ / Edge 116+).
4. Enable **Developer mode**.
5. Click **Load unpacked** and select the extracted repository folder — the folder containing `manifest.json`.
6. Open the ChatGPT conversation you want to export.
7. Click the TOMMYY extension icon to open the Side Panel.
8. Click **Start full capture** and let it fetch the history.
9. You can switch to another browser tab or close the Side Panel while capture runs. Keep the original ChatGPT conversation tab open and do not navigate that source tab to another conversation.
10. When the capture is marked **COMPLETE**, choose **Build & download ZIP**, Markdown or JSON.

If you have an older unpacked TOMMYY Conversation Exporter installed, disable or remove that older copy first to avoid duplicate extension icons.

## Capture continues when you switch tabs

The toolbar popup no longer owns the capture process. The Side Panel starts a capture agent inside the selected ChatGPT tab. The agent requests one history page at a time through the extension service worker, and the worker commits each page and its cursor metadata to extension IndexedDB before the next page is fetched.

Switching tabs or closing the Side Panel does not destroy the capture agent. If the ChatGPT source tab is reloaded, closed, discarded or the browser is restarted, previously committed pages remain in IndexedDB. Reopen the same conversation and use **Resume saved capture**; the exporter rebinds the job only to a tab whose URL identifies that same conversation.

The source ChatGPT tab must remain open and on the same conversation while a page request is in flight. If it navigates away, the extension rejects further requests for the old conversation and preserves saved pages for resumption.

ZIP/Markdown/JSON packaging runs in a dedicated Web Worker. Switching browser tabs does not stop packaging while the Side Panel remains open. If the Side Panel itself is closed during packaging, that packaging worker is terminated; the verified capture remains saved, so reopen the panel and build the download again.

### Quick tab-switch check

1. Start a long conversation capture and wait until at least one page is saved.
2. Switch to another browser tab.
3. Reopen the Side Panel and confirm the saved-page count has continued to increase.
4. Close and reopen the Side Panel; confirm that capture is still running or that saved progress is available to resume.
5. After capture reaches **COMPLETE**, build the ZIP pack and inspect `MANIFEST.json`.

## Completeness and export contents

The extension reads the current conversation ID from the ChatGPT URL and uses the signed-in page's same-origin session to request history. The session token remains inside the injected MAIN-world request function and is never returned to the extension, stored, displayed, logged or exported.

The preferred route follows the paginated conversation endpoint until ChatGPT explicitly reports `page_info.has_previous_page === false`. If pagination is unavailable, the exporter tries the legacy conversation mapping and follows `current_node → parent` to a root node. If neither route can prove completeness, downloads remain disabled and saved partial pages are retained for retry/resume.

The continuity ZIP contains:

- `FULL-ARCHIVE.md` — complete readable transcript.
- `FULL-ARCHIVE.json` — structured message archive with IDs, timestamps, roles, channels and exposed attachment metadata.
- `AI-HANDOFF.md` — a compact, explicitly heuristic handoff starter. The extension does not call an AI model and does not present this as an AI-written semantic summary.
- `ATTACHMENTS-INDEX.md` — attachment references and metadata exposed by ChatGPT.
- `TRANSCRIPT-PART-001.md` and following — chronological chunks split only at message boundaries (target 3 MiB per part).
- `MANIFEST.json` — message/file counts, part ranges, byte sizes and SHA-256 hashes for every other pack file. The manifest intentionally does not hash itself.

Individual Markdown and JSON downloads are also available.

## Content scope and limitations

Included:
- User-visible user and assistant messages.
- Available user-visible tool outputs.
- Message order, exposed IDs, timestamps and non-hidden channels where available.
- Attachment names and metadata where exposed by ChatGPT's conversation API.

Not included:
- Original binary image, audio, video or file contents. The pack includes placeholders and an attachment index only where metadata is exposed.
- Private system/developer instructions or hidden assistant reasoning.
- Assistant messages routed internally to tools rather than visible conversation turns.
- Abandoned alternate branches. The legacy route follows the selected `current_node` branch.
- Other browser tabs, connector permissions, account-wide history or external project data.

ChatGPT's backend endpoints are private web-app implementation details and may change. The exporter stops rather than presenting an unverified partial capture as complete.

## Privacy and permissions

- No third-party server, telemetry or analytics.
- Requested permissions: `activeTab`, `scripting` and `sidePanel`; host access is limited to ChatGPT domains.
- Session tokens remain in the page request function's memory and are never persisted.
- Conversation pages and job metadata are stored locally in the extension's IndexedDB database.
- Saved local captures remain until you delete them in the Side Panel or uninstall the extension.
- Deleting a saved capture only removes the extension's local copy. It does not change the original ChatGPT conversation.
- No message is created, edited, sent or deleted in ChatGPT.

## Development and tests

No third-party packages are required. With Node.js installed, run:

```bash
npm test
```

The test command runs nine focused suites covering core reconstruction, page requests, capture/resume, IndexedDB persistence, continuity-pack generation, ZIP integrity, worker packaging and static UI/manifest checks.

See [`TEST-REPORT.md`](TEST-REPORT.md) for the recorded v1.7.0 verification. Local tests do not prove compatibility with every live ChatGPT account or current backend deployment. The first live test should confirm the page count, message count, first and latest message, then inspect the downloaded archive and manifest.

## License

No open-source license is currently included. Public visibility allows people to inspect the repository, but it does not grant permission to reuse, modify or redistribute the code. A license can be added if the project owner chooses one.
