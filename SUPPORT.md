# Support

## Before opening an issue

- Confirm that you selected the original ChatGPT export ZIP, not a continuity ZIP created by this extension.
- Confirm that the archive contains `conversations.json` or numbered `conversations-000.json` files.
- Update to the latest release.
- Try selecting the same ZIP again if an import was interrupted; already saved conversations are skipped.
- Run `npm test` if you are reporting a development issue.

## Bug reports

Use the [Bug Report template](https://github.com/tommyyfit/conversation-exporter/issues/new?template=bug_report.yml). Include extension version, browser version, approximate archive size and sanitized error text.

Never attach your real ChatGPT export, conversation contents, screenshots containing private information, cookies, tokens or account identifiers. Reproduce the issue with synthetic data wherever possible.

## Feature requests

Use the [Feature Request template](https://github.com/tommyyfit/conversation-exporter/issues/new?template=feature_request.yml).

## Scope

This project imports a user-selected official ChatGPT data-export ZIP. It does not automatically request an export, connect to ChatGPT, restore deleted conversations or embed original attachment binaries.
