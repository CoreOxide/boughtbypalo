# boughtbypalo.com — The Platformization Incident Board

> Unofficial parody tracker documenting Palo Alto Networks' 33+ acquisitions (2014–2026). Not affiliated with Palo Alto Networks. All deal facts come from public press releases, SEC filings, and reputable press reports.

## Architecture

- **`packages/data`**: Single source of truth (`acquisitions.yaml`) validated with Zod, compiled for zero-FS-runtime-dependency consumption across Astro and AWS Lambda.
- **`apps/web`**: Astro static site + React 19 islands + Tailwind CSS v4 + `@number-flow/react` + `motion` + `canvas-confetti` + `@zumer/snapdom` + **34 build-time `1200×630` PNG OG cards** via `takumi-js`.
- **`apps/api`**: Lightweight `arm64` Node.js 24 AWS Lambda Function URL (behind CloudFront OAC with `AWS_IAM` auth) serving:
  - `GET /api/og?startup=...&price=...&brand=...&prob=...` — dynamic custom parody OG PNG (`@takumi-rs/wasm`, cached 7 days at CloudFront edge)
  - `GET /api/badge.svg` — live Shields.io-style SVG badge (cached 5 min)
  - `GET /api/status.json` — public JSON status feed (cached 5 min)
- **`infra`**: AWS CDK v2 (TypeScript) provisioning private S3 + CloudFront OAC + CloudFront Function (`JS_2_0` clean-URL rewriting & `www` redirect) + Lambda Function URL OAC (with Dual-Auth `lambda:InvokeFunction` guardrail) + optional `us-east-1` ACM TLS & Route 53 records for `boughtbypalo.com`.

## Local Development

```bash
pnpm install
pnpm dev
```

## Verification & Tests

```bash
pnpm build       # Compiles YAML data + builds Astro static site & 34 OG PNGs
pnpm test        # Runs data, Lambda API, and AWS CDK assertion tests
pnpm typecheck   # Strict TypeScript checks across all packages
pnpm synth       # Synthesizes CloudFormation template to infra/cdk.out
```

## Adding a New Acquisition

1. Edit `packages/data/acquisitions.yaml` (add the new entry at the top in reverse-chronological order).
2. Run `pnpm test && pnpm build` to validate against the Zod schema and regenerate static OG cards.
3. Deploy via `pnpm deploy` (or open a PR / use the GitHub Issue Form).

## Deploying to AWS (`us-east-1`)

CloudFront requires ACM certificates in `us-east-1`, so the stack defaults to `us-east-1`:

```bash
cd infra
pnpm exec cdk bootstrap aws://<ACCOUNT_ID>/us-east-1

# Option A: Immediate dev/staging deploy on https://<id>.cloudfront.net (no DNS required)
# Note: CloudFront's default *.cloudfront.net certificate uses TLSv1.0; use Option B for production.
pnpm exec cdk deploy

# Option B: Production custom domain boughtbypalo.com + www redirect + ACM TLS (TLSv1.2_2021) via Route 53
pnpm exec cdk deploy \
  -c domainName=boughtbypalo.com \
  -c hostedZoneId=<YOUR_ROUTE53_HOSTED_ZONE_ID>

# Optional security hardening flags (can be appended to Option B):
#   -c enableWaf=true              # Adds AWS WAFv2 CLOUDFRONT rate limiting (~$6-8/mo)
#   -c apiReservedConcurrency=15   # Caps ApiFunction concurrency (requires >=115 account quota)
#   -c terminationProtection=true  # Prevents accidental cdk destroy
```
