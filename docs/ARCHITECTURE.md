# Architecture and browser manifest

Version 1.7.0 uses Chrome Manifest V3 and contains no runtime dependencies.

## Main components

| File | Responsibility |
| --- | --- |
| `manifest.json` | Browser registration, minimum Chrome version, permissions, icon and Side Panel entry points |
| `sidepanel.html/css/js` | User interface and capture controls |
| `background.js` | Extension service worker, request routing, source-tab checks and persistence coordination |
| `capture-agent.js` | Capture orchestration in the source tab |
| `capture-engine.js` | Pagination, saved progress and completeness checks |
| `page-request.js` | Experimental same-origin authenticated requests |
| `db.js` | IndexedDB jobs and saved pages |
| `core.js` | Conversation normalization and ordering |
| `continuity.js` | Export content generation |
| `pack-worker.js` | Worker-based archive packaging |
| `zip.js` | ZIP creation |

The side panel initiates a capture, the source-tab agent coordinates it, and the extension service worker saves completed pages. A separate worker builds export artifacts from saved data. Browser suspension or termination can interrupt work; persistence is a recovery mechanism, not guaranteed continuous background execution.

## Requested permissions

| Manifest entry | Purpose |
| --- | --- |
| `activeTab` | User-initiated access to the selected tab |
| `scripting` | Inject the capture/request functions |
| `sidePanel` | Display the extension interface |
| `https://chatgpt.com/*` | Host access for ChatGPT |
| `https://chat.openai.com/*` | Host access for the legacy ChatGPT domain |

Host permissions are powerful and cover those origins, not only a single conversation. The code attempts to restrict capture to the selected conversation. No new permissions were introduced by the documentation update.

The current request mechanism uses undocumented private endpoints and the existing signed-in session. It is not an official API integration and may conflict with service terms. Do not bypass restrictions. Supported-data ingestion is a preferred future direction.

## Completeness and safety boundaries

The engine checks available pagination termination or a legacy root chain and rejects incomplete results. That is not independent proof of all server-side records, branches or binary attachments. The archive is a snapshot of available content. Authentication credentials are intended to remain in memory; raw transcript data itself can include secrets. Local persistence is not an encryption guarantee.

See [PRIVACY.md](../PRIVACY.md), [SECURITY.md](../SECURITY.md) and [TEST-REPORT.md](../TEST-REPORT.md).
