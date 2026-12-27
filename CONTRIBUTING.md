# Contributing

Thank you for helping improve Conversation Exporter.

1. Open an issue describing the problem or proposed improvement, using synthetic data.
2. Fork the repository, create a focused branch and keep changes small.
3. Run `npm test` with Node.js 22+ and report the actual results.
4. Open a pull request explaining the change, limitations and any privacy or permission impact.

No build or runtime dependency installation is required for the existing fixture tests. Do not add credentials, private transcripts or personal files. Do not expand private-endpoint access, bypass restrictions or weaken completeness checks. Prefer supported data-access methods and offline processing.

If modifying the extension manifest, explain why each changed permission is needed. If changing the export format, document compatibility and update relevant fixtures. Changes to source files must refresh the source checksum list.

Contributions are intended to be licensed under the project's [MIT license](LICENSE); submit only work you are authorized to license. For vulnerabilities, see [SECURITY.md](SECURITY.md).
