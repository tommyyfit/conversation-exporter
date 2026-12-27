# Security policy

## Status

Version 1.7.0 is experimental, not a certified or independently audited security product. It has recorded local fixture tests; live browser behavior remains unverified.

## Reporting vulnerabilities

Use GitHub's private vulnerability reporting option under the repository's Security tab if it is enabled. If it is unavailable, open a public issue containing only a request for a private contact route; do not disclose the vulnerability, exploit details or sensitive data publicly. Do not include real conversation exports, cookies, session tokens or personal identifiers.

Provide the version, browser version, a minimal reproduction with synthetic data, the expected and actual behavior, and relevant sanitized error messages.

## Scope

Reports concerning unauthorized data access, credential exposure, unintended network transfers, local storage leakage, archive integrity or incorrect completeness claims are especially useful.

Do not test against accounts or data you do not own or have permission to use. Do not bypass service restrictions or rate limits. The extension is not authorized by OpenAI; live use may conflict with the applicable terms.

## Safe development

Keep real transcripts and secrets out of Git. Use synthetic fixtures. Avoid new host permissions, external destinations or credential persistence. Treat captured content as untrusted data; do not execute archive content. Review changes to permissions and data handling before distributing a new version.
