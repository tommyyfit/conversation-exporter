# Architecture

Conversation Exporter 2.0.0 is a Manifest V3 Chromium extension that imports a ZIP explicitly selected by the user. It does not integrate with the ChatGPT website or call any ChatGPT endpoint.

## Data flow

1. The Side Panel receives a user-selected ZIP `File`.
2. `import-worker.js` reads the file buffer and delegates ZIP validation to `zip-reader.js`.
3. `zip-reader.js` scans the central directory, validates safe paths, rejects encrypted/unsupported entries, enforces size ceilings, decompresses selected JSON entries and verifies CRC-32.
4. `importer.js` locates `conversations.json` and numbered variants, parses conversation records, and reconstructs each active `current_node` → `parent` chain using `core.js`.
5. `db.js` stores the imported normalized conversation and a small searchable index in IndexedDB. The original ZIP is not retained as a whole.
6. `pack-worker.js` reads one selected conversation and builds Markdown, JSON or a ZIP continuity pack using `continuity.js` and `zip.js`.

## Source files

| File | Responsibility |
| --- | --- |
| `manifest.json` | Manifest V3 registration and the Side Panel permission |
| `sidepanel.html/css/js` | Import UI, archive library, conversation search and download controls |
| `import-worker.js` | Off-main-thread import orchestration |
| `zip-reader.js` | ZIP central-directory parsing, safe extraction, decompression and CRC verification |
| `importer.js` | Official export JSON discovery, conversation normalization and active-branch reconstruction |
| `core.js` | Message normalization, hidden-content filtering and conversation mapping traversal |
| `db.js` | IndexedDB import and conversation persistence |
| `pack-worker.js` | Off-main-thread Markdown/JSON/ZIP generation |
| `continuity.js` | Transcript, handoff, attachment index, chunking and SHA-256 manifest |
| `zip.js` | ZIP creation |

## Permissions

The manifest requests only `sidePanel`. It declares no `host_permissions`, `activeTab`, `scripting`, `tabs`, content scripts or background service worker. It has no remote code or runtime dependencies.

## Storage

IndexedDB stores import metadata, a compact conversation index and normalized message records. Version 3 of the database preserves the old v1.7 `jobs` and `pages` stores during upgrade so previously saved local capture data is not deleted automatically. The new interface does not use or expose those legacy records. The user can delete each imported archive from the Side Panel.

## Completeness model

For mapping-based records, the main transcript follows `current_node` through `parent` links until the root. Cycles, missing parents and invalid mappings cause that conversation to be skipped with a warning. Alternative branch nodes are counted but are not merged into the main transcript. This describes the active branch contained in the supplied export; it is not a claim that every possible branch, deleted chat or binary attachment is present.

## Resource limits

The importer accepts ZIP files up to 512 MiB, at most 100,000 entries, at most 512 MiB per entry and at most 1 GiB total uncompressed data. These are safety ceilings, not performance guarantees. JSON parsing of a large conversation file can require several times its uncompressed size in memory.
