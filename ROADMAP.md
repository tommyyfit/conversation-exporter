# Roadmap

This roadmap is directional, not a promise of delivery dates.

## v2.x — Official export workflow

- [x] Import user-selected official ChatGPT export ZIPs locally.
- [x] Support `conversations.json` and numbered conversation JSON files.
- [x] Verify ZIP CRC-32, path safety and uncompressed-size limits.
- [x] Build Markdown, JSON and continuity ZIPs.
- [x] Keep imported conversations in local IndexedDB.
- [ ] Verify on current stable Chrome and Edge with real, user-controlled exports.
- [ ] Test very large official exports on low-memory devices.
- [ ] Improve support for export schema variations as they are documented.

## Future ideas

- Import additional documented AI conversation export formats.
- Better browsing and filtering by date, project or conversation metadata.
- Optional export of all branch nodes as a separate graph-preserving JSON artifact.
- Attachment-folder matching for files already present in an extracted official export.
- Accessibility and localization improvements based on community feedback.

## Non-goals

- Scraping ChatGPT pages or calling private ChatGPT endpoints.
- Reading browser cookies or session tokens.
- Uploading private conversations to a server or third-party AI provider.
- Claiming to restore deleted conversations or hidden model reasoning.
