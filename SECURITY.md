# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **boughtbypalo.com**, please do **not** open a public GitHub issue.

Instead, report it privately via **GitHub Private Vulnerability Reporting** under this repository's **Security** tab (**Report a vulnerability**).

Please include:
- A clear description of the vulnerability and its potential impact.
- Affected URL, endpoint, file path, or AWS CDK resource.
- Safe reproduction steps or proof-of-concept details (without causing denial of service against the live site).

We aim to acknowledge reports within 3 business days and coordinate a fix before public disclosure.

## Supported Scope

- `apps/web` (static Astro site and client components)
- `apps/api` (dynamic `/api/og`, `/api/badge.svg`, and `/api/status.json` Lambda handlers)
- `packages/data` (acquisition dataset schema and YAML compiler)
- `infra` (AWS CDK stack and CloudFront edge functions)
- `.github/workflows` (CI/CD workflows)
