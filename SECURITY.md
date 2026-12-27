# Security policy

## Supported version

The supported development line is the latest tagged release. Version 2.0.0 is a local ZIP-import tool; it does not connect to ChatGPT or access browser session data.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting option from the repository's Security tab if enabled. If it is not available, open a public issue asking for a private contact route without including vulnerability details. Never publish real conversation exports, cookies, tokens, private messages or personal identifiers in an issue.

Include the extension version, browser version, a minimal synthetic reproduction, expected and actual behavior, and sanitized error messages.

## Security design

- Only the `sidePanel` permission is requested.
- No host permissions, content scripts, background service worker, remote code or runtime dependencies are used.
- ZIP paths are validated; encrypted entries and unsupported compression methods are rejected.
- Entry size and total uncompressed size are capped to reduce ZIP-bomb risk.
- CRC-32 is verified before JSON parsing.
- Parsed archive content is rendered with `textContent`, not inserted as executable HTML.
- No imported data is sent to a project server.

## Limitations

The project has local synthetic-fixture tests, not an independent security audit. Imported content is untrusted data and may contain malicious text or misleading instructions. Do not execute code from an archive. IndexedDB and downloaded files are not encrypted by this project. Large archives can consume significant memory; the importer enforces a 1 GiB compressed and uncompressed-data safety ceiling.

Report vulnerabilities responsibly and test only with data you own or are authorized to use.
