# Export format and integrity

## Source archive

The importer looks for `conversations.json` and numbered files matching `conversations-000.json` or `conversations_000.json` anywhere inside the ZIP. Each JSON file may contain an array of conversations, an object with a `conversations` array, or a single conversation mapping object.

Mapping-based conversations are reconstructed from the active `current_node` following each node's `parent` link to the root. Cycles, missing parents and broken mappings are rejected. The main transcript does not merge alternative branches; their node count is recorded as metadata.

## Continuity pack

| File | Meaning |
| --- | --- |
| `FULL-ARCHIVE.md` | Human-readable transcript of the active branch |
| `FULL-ARCHIVE.json` | Structured normalized conversation and message records |
| `AI-HANDOFF.md` | Deterministic local handoff with archive facts, latest user message and recent tail; not an AI-generated semantic summary |
| `ATTACHMENTS-INDEX.md` | Attachment references exposed in message content and metadata |
| `TRANSCRIPT-PART-*.md` | Chronological chunks that preserve complete message boundaries |
| `MANIFEST.json` | Message/file counts, chunk ranges and SHA-256 hashes for all other pack files |

## Verify output

The SHA-256 manifest excludes itself by design. On Windows:

```powershell
Get-FileHash -Algorithm SHA256 .\FULL-ARCHIVE.md
```

On Linux:

```bash
sha256sum FULL-ARCHIVE.md
```

On macOS:

```bash
shasum -a 256 FULL-ARCHIVE.md
```

The ZIP container also uses CRC-32 for its entries. These checks detect accidental corruption relative to the generated manifest; they do not prove that the source export contains every conversation or attachment.

## Limits

- Only the active branch is used in the main transcript; alternative branches are counted but not merged.
- Original attachment binaries are not embedded.
- Hidden system/developer instructions and private assistant reasoning are excluded.
- Deleted conversations absent from the official export cannot be restored.
- The archive does not preserve external account state, browser tabs, connector permissions or running development environments.
- Tool outputs are included only to the extent they are present in the official export and pass the visible-message filters.
