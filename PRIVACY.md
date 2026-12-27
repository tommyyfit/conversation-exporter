# Privacy notice

Version 1.7.0 — 27 December 2026

Conversation Exporter is an independent, local-first extension maintained under the GitHub account [tommyyfit](https://github.com/tommyyfit).

## Data processed

The extension reads the selected conversation identifier and available message content, timestamps, roles, tool output and attachment metadata. The existing experimental capture path uses the signed-in ChatGPT session for same-origin requests. Session credentials are handled in memory by the injected request function; the implementation is designed not to persist or export them as authentication fields. However, source conversations and tool output may themselves contain credentials or other sensitive material.

## Storage and transmission

Captured pages and job metadata are stored in extension IndexedDB in the browser profile. Archive packaging runs locally. No project-operated server, analytics, advertising or third-party AI service is included in the extension. Live requests go to ChatGPT, whose own privacy policy and terms apply. This is not a claim that no network traffic occurs or that browser/device storage is encrypted.

The source code uses no separate project account or paid API key. GitHub hosting and any files you choose to share are separate from the extension's local processing.

## Retention and deletion

Saved captures remain in local extension storage until deleted, the extension is removed, or the browser clears its storage. Use **Delete saved local copy** to remove a saved capture. This does not delete the original conversation or files previously downloaded. Manage those files separately, including backups and cloud-synced folders.

## Your responsibility

Only process conversations you are authorized to access using an authorized method. Review exports before uploading, sharing or submitting bug reports. The handoff file and archive may include personal information or confidential project data. Never post credentials or real transcripts in public issues.

The current live capture method relies on private web endpoints and may conflict with service terms. See the [README](README.md) for the restriction and official export alternative.

For questions, use the repository's contact routes. For security or privacy vulnerabilities, follow [SECURITY.md](SECURITY.md).
