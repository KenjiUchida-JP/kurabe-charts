# Security policy

## Reporting a vulnerability

Please do not report vulnerabilities in public issues or pull requests.

Use GitHub's private vulnerability reporting instead: open the [Security tab](https://github.com/KenjiUchida-JP/kurabe-charts/security) of this repository and choose "Report a vulnerability", or go directly to the [report form](https://github.com/KenjiUchida-JP/kurabe-charts/security/advisories/new). Only you and the maintainer can see the report.

The same form also receives reports of violations of the Code of Conduct. For those, follow [Reporting an issue](CODE_OF_CONDUCT.md#reporting-an-issue) instead of the rest of this section.

Include the affected version or commit, the steps to reproduce the problem, and what an attacker could do with it. Use synthetic data only.

You can write the report in English or Japanese.

## Supported versions

The project is in early development and has no published release yet. Until the first release, reports are handled against the latest commit on the `develop` branch.

From the first release on, these versions are supported:

| Version | Reports accepted |
| --- | --- |
| The latest published 0.x version of `@kurabe-charts/core` and `@kurabe-charts/react` | Yes |
| The latest commit on the `develop` branch | Yes |
| Older published versions | No. Update to the latest version, and report the problem if it is still there |

Both packages always have the same version number. A fix is released as a new version of both, not as a change to an older version.
