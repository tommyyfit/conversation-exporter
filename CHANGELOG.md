# Changelog

## 2.0.0 — Official export import (2026-12-27)

- Replaced live ChatGPT page capture and private authenticated endpoints with user-selected official ChatGPT export ZIP import.
- Removed all ChatGPT host permissions, scripting access, session-token handling, private API routes, content-script capture and background capture service worker.
- Added safe ZIP central-directory parsing, ZIP64 metadata support, encrypted/unsupported entry rejection, path validation, entry/total size limits and CRC-32 verification.
- Added support for `conversations.json` and numbered conversation JSON files.
- Added active `current_node` branch reconstruction, malformed-branch warnings and alternative-branch node counts.
- Added local import library, IndexedDB persistence and restart-by-reselecting-the-same-ZIP behavior.
- Redesigned the Side Panel around archive import, search, conversation selection and downloads.
- Added updated continuity pack schema, Markdown/JSON output, deterministic handoff, transcript parts, attachment index and SHA-256 manifest.
- Added CI, release automation, issue templates, screenshots and expanded documentation.

## 1.7.0 — Persistent Continuity Studio

- Previous experimental live-capture architecture. This version has been superseded by the official-export import workflow in 2.0.0.

## 1.7.0 — Retired experimental live-capture architecture

- Previously used a ChatGPT-tab capture agent and private authenticated endpoints. This implementation was removed in 2.0.0 and is not included in the current source tree.

## 1.6.0 — Historical continuity-pack work

- Introduced Markdown, JSON, deterministic handoff, transcript chunking, attachment index and SHA-256 manifest concepts that were redesigned for official export import in 2.0.0.
