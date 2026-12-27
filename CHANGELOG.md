# Changelog

## 1.7.0 — Repository documentation update (2026-12-27)

- Added MIT license, public README, installation, architecture, export-format, privacy, security and contribution documentation.
- Added repository and license metadata; linked the repository in the extension manifest.
- Refreshed source integrity hashes. No capture, authentication, packaging, UI or permission changes.
- Clarified unsupported live access, applicable service terms and outstanding browser verification.

## 1.7.0 — Persistent Continuity Studio

- Replaced the toolbar popup with a responsive Chrome Side Panel and a custom cyan–violet extension icon.
- Moved capture execution into a source-tab agent so switching tabs or closing the panel does not terminate the capture process.
- Added page-by-page IndexedDB persistence, pause/resume, and safe rebinding after reopening the same conversation.
- Added source-tab and conversation-ID validation to prevent requests from continuing after navigating to a different conversation.
- Moved large archive generation into a Web Worker to keep the interface responsive.
- Added progress metrics, first/latest-message previews, accessible states, light/dark theme support and reduced-motion support.
- Added local saved-capture deletion.
- Kept complete-history verification, local-only processing and the existing continuity pack formats.

## 1.6.0 — Complete Continuity Pack

- Added a one-click ZIP continuity pack.
- Added complete Markdown and structured JSON archives.
- Added deterministic AI handoff starter with explicit non-AI-summary disclosure.
- Added attachment index from metadata exposed by the conversation API.
- Added message-boundary transcript chunking with part ranges.
- Added SHA-256 manifest for all archive files except the manifest itself.
- Added ZIP CRC-32 integrity and DEFLATE/STORE support.
- Preserved the verified-completeness requirement and the existing read-only ChatGPT API capture path.
- Preserved the individual Markdown and JSON download options.

## 1.5.0 — Full History API Capture

- Replaced rendered-DOM-only capture with authenticated, paginated conversation API capture.
- Added server-confirmed oldest-page verification and legacy active-branch root verification.
- Kept session tokens inside the injected page function.
