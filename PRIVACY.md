# Privacy notice

Version 2.0.0

Conversation Exporter is a local-first browser extension. It reads only the ZIP file that the user explicitly selects through the extension's file picker or drop zone.

## Data processed

The extension parses the selected archive's conversation JSON files. It processes conversation titles, IDs, timestamps, message roles, text, visible tool content and attachment metadata needed to build local archives. It does not read the ChatGPT page, cookies, browser session tokens or other tabs.

## Network activity

The extension manifest requests only the Chrome `sidePanel` permission. It declares no ChatGPT host permissions, content scripts or background service worker. It contains no analytics, advertising, project-operated API or third-party AI service. The official export help link opens only when the user clicks it.

## Local storage and retention

Imported conversations are stored in IndexedDB under the browser extension's local origin. They remain in that browser profile until the user deletes the imported archive or removes the extension. The original ZIP is not modified or retained as a whole after import. Generated Markdown, JSON and ZIP files are saved through the browser's download mechanism.

Local browser storage is not encrypted by this project. Browser profiles, device backups, synced folders and downloaded files may be accessible to other software or people with access to the device. Review files before sharing and do not commit real exports to GitHub.

## Deletion

Use the delete control beside the selected imported archive to remove that archive's conversation records from extension storage. This does not delete the original ZIP, downloaded continuity packs, backups or the original ChatGPT conversations. Removing the extension also removes its extension storage under normal browser behavior.

## Scope

Only the active `current_node` branch is used in the main transcript; alternative branch nodes are counted but not merged. Original attachment binaries, hidden system/developer instructions and private assistant reasoning are not embedded. Deleted conversations absent from the source export cannot be recovered.

For questions or privacy/security concerns, see [SUPPORT.md](SUPPORT.md) and [SECURITY.md](SECURITY.md).
