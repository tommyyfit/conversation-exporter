# TOMMYY Conversation Exporter v1.7.0 — Verification report

## Local checks

Nine focused test suites are included in the release test command.

- `manifest.json` parses and declares Manifest V3, Chrome 116+, the Side Panel, background service worker, ChatGPT-only host permissions and local extension icons.
- All extension JavaScript files pass `node --check`.
- Existing core, page-request, continuity, ZIP and pack integration fixtures pass.
- Capture-engine tests pass for sequential pagination, page-by-page persistence, pause/resume without refetching saved pages, tab rebind, legacy root fallback, repeated-cursor rejection and storage-failure preservation.
- IndexedDB contract tests pass for reset, page/job persistence, ordered retrieval, atomic legacy replacement, update, list and delete.
- ZIP fixtures pass CRC-32, UTF-8 filenames, DEFLATE/STORE handling and archive integrity checks.
- Web Worker integration fixture passes chronological reconstruction, summary generation, Markdown/JSON output and complete ZIP pack generation.
- Side-panel static checks verify the toolbar popup is removed, capture controls exist, all JavaScript DOM ID references resolve, the pack worker is referenced and the extension icon assets are present.
- PNG icon dimensions verified: 16×16, 32×32, 48×48, 128×128 and 256×256.
- No third-party dependencies added.
- No third-party network destinations added.
- No new account permissions beyond `activeTab`, `scripting`, `sidePanel` and ChatGPT host permissions.

## Architecture checks

- Capture runs in a content-script agent injected into the original ChatGPT tab, not in the Side Panel.
- Each fetched page and next-cursor state is committed to IndexedDB before the next page begins. Legacy fallback replaces saved pages atomically, so a failed replacement cannot erase previously committed progress.
- The Side Panel can close without owning or terminating the capture promise.
- A resumed capture must match the conversation ID in the source tab URL before the job can be rebound.
- API requests are restricted to the supported ChatGPT conversation routes and the conversation ID in the current sender URL.
- The session token is used only inside the MAIN-world page request and is not returned to the extension.
- Packaging runs in a Web Worker and validates saved page count/order before producing downloads.
- Incomplete captures cannot be packaged.

## Not live-verified

- Installation and interaction in the user's Chrome/Edge profile.
- Current ChatGPT endpoint compatibility for the user's account, custom GPTs and project conversations.
- Actual live export of a large conversation using v1.7.0.
- Browser-specific Side Panel persistence behavior across all Chrome/Edge versions.
- Peak memory use and download behavior for very large archives in the user's browser.

## Honest status

This version is locally syntax-checked and fixture-tested. It has **not** been installed or live-tested in the user's Chrome profile in this session. Switching tabs is architecturally decoupled from capture because the capture agent runs in the source tab and persists each page to IndexedDB; live browser confirmation is still required.
