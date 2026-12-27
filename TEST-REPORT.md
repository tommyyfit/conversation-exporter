# Conversation Exporter v2.0.0 — Verification report

## Automated local tests

The repository test command runs nine JavaScript syntax checks and eight synthetic-data test suites. It covers:

- Existing message normalization and active mapping branch reconstruction.
- ZIP central directory parsing, stored/DEFLATE entries, ZIP64 metadata, CRC verification and rejection of unsafe paths.
- Official export JSON discovery, import persistence contract, duplicate avoidance and resumable re-selection behavior.
- Markdown/JSON/handoff generation, transcript chunking and SHA-256 manifest creation.
- Manifest permission minimization, UI element references and icon dimensions.
- Static security scan confirming that private ChatGPT endpoints, session-token access, cookies, host permissions and scripting capture code are absent.

## Chromium UI smoke check

The shipped Side Panel markup and styles were rendered in headless Chromium using a stubbed empty local-store adapter. The heading, initial empty state, enabled import control, file-picker opening and absence of page-level JavaScript errors were checked. The screenshots are static UI previews; the library image uses synthetic example content. This did not load the unpacked extension or exercise Chrome extension APIs / real IndexedDB.

## Not yet independently verified

- End-to-end import in the user's installed Chrome or Edge profile.
- Compatibility with every current official export schema variation and split-file naming variant.
- Very large exports on low-memory devices.
- Recovery after browser process termination at every import phase.
- Matching original attachment binaries to files in the extracted official export.

## Scope of the test report

Tests use synthetic fixtures. No real user conversation or personal export is committed to this repository. A passing fixture suite does not guarantee every possible official export can be imported.
