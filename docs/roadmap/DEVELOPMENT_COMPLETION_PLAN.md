# Development completion plan

Refreshed: 2026-12-13  
`main`: `859efff` (`docs: add the production enablement runbook (#37)`)  
Production: `859efff`; `/api/health` returns `ready:false` and all eight services `not_configured`

This plan lists the work that is left after the production-hardening work. The
original baseline was `2258071`. The earlier record is in
`docs/audits/CONQUEROR_STUDIOS_AUDIT.md`.

## Done and on `main`

All of these are merged. Production serves `859efff`.

| Change | PR | Effect |
|---|---|---|
| Production hardening | #26 | Fail-closed owner gate, canonical origin, upstream clients, honest Stripe and waitlist writes, security headers |
| Next.js security patch, one lockfile, GitHub-hosted CI | #27 | Removed `package-lock.json`, kept `bun.lock`; CI, CodeQL, and deploy smoke run on `ubuntu-latest`; Dependabot covers `bun` and actions |
| Graceful degradation | #28 | No 500s when a backend is missing; `/api/health` reports `ready` and one state per service; error boundaries |
| Action bumps | #29, #30 | `actions/checkout` 7, `actions/github-script` 9 |
| Dependency advisories | #36 | Next.js 16.5.1; `bun audit` reports no vulnerabilities |
| Production runbook | #37 | `docs/production-enablement.md` |

The site degrades safely. Console pages redirect, APIs return 401 or 503, and
pages render their "not configured" states.

## P0 remaining

None in this repository. The P0 owner-gate fix is live. Production health
reports `console_owners: not_configured`, so `/console` stays locked until the
variable is set. That is the intended fail-closed behavior.

## P1 remaining

| Item | Acceptance | Dependency | Status |
|---|---|---|---|
| Set `CONSOLE_OWNER_EMAILS` in the Vercel production and preview environments | A signed-in owner opens `/console`. A non-owner gets `/auth?error=unauthorized`. An unset variable shows `console_unconfigured` only where that is intended. | Vercel env access. Do not print values. | `BLOCKED` — production reports `console_owners: not_configured` on 2026-12-13 |
| Nexus and Bridge v2 reject unauthenticated calls | A request without the shared secret fails at the upstream. This site already sends the header when the matching env var is set. | Merge and deploy AI Bridge v2 PR #2 only if that is the chosen contract. Configure Nexus auth separately. Do not merge the two Bridge repos. | `BLOCKED` |
| Live contract check of `POST /run` and `GET /tools/schema` | One authenticated call to each deployed service returns the JSON this site parses, or a documented adapter is added. | Railway URLs and secrets. | `NOT_VERIFIED` |

## P2 remaining

| Item | Acceptance | Notes |
|---|---|---|
| Shared rate-limit store | Two instances enforce one counter for waitlist, gateway, Nexus, agent run, and broadcast. | Do not add Upstash until the cost is accepted. In-process limits stay until then. |
| Stripe event ledger | A second delivery of the same `event.id` does not send another dunning email. Subscription upsert remains idempotent on `stripe_subscription_id`. | Needs a migration reviewed and applied through the existing Supabase workflow. Do not run the cancelled prod migration by hand. |
| Migration workflows off the dead runner | `prod-db-migration`, `staging-db-migration`, `staging-db-migration-rollback`, and `preview-db-branch` run on a runner that picks up jobs. | The `superoptimizers` label has not picked up jobs since August 2026, so migrations are applied by hand. See `docs/production-enablement.md` step 2. |
| CI billing lock | Pull-request workflows start and report a result. | Every job fails before step 1 with "The job was not started because your account is locked due to a billing issue." The workflows themselves now use GitHub-hosted runners (#27). This is an account action, not a code change. |
| Supabase Auth dashboard | New emails cannot sign themselves up even if a client omits `shouldCreateUser: false`. | Dashboard setting. `NOT_VERIFIED`. |
| Content-Security-Policy | A policy that still loads the current fonts and pages, tested in a browser. | Not added yet. `next.config.ts` sets the other headers. |
| Postmark sender domain | From-address is on a domain that resolves and is verified. | `conquerorstudios.dev` had no DNS on 2026-10-27. Mail DNS. `NOT_VERIFIED`. |

## P3 remaining

- Homepage and product pages already match the dark HUD system closely enough. Further visual work waits until the P1 blockers above are closed.
- Product strategy still calls for real roles if Agent Studio should leave the owner allowlist. That is a schema and RLS design, not a copy change.

## Explicitly out of scope

- Merging or deleting `ai-bridge`, `ai-bridge-v2`, or `orchestrai-nexus`.
- Applying Supabase migrations to production, resetting data, or editing customer rows.
- Editing production environment variables or promoting a branch in Vercel without the owner.
- Routing the public BYOK demo through `/api/gateway`.
- Implementing the Drive financial and capital documents as software requirements.
- Treating unread Drive files as specifications.

## Suggested order

1. Fix the GitHub billing lock, so a pull request shows a real result again.
2. Set `CONSOLE_OWNER_EMAILS` in preview, deploy the preview, sign in as the owner, and confirm a second account is refused.
3. Set `NEXUS_URL` and `BRIDGE_URL` to the real HTTPS origins. Leave the shared secrets unset until each upstream returns 401 without its header.
4. Send one Stripe test webhook with a bad signature and one with a valid signature against a database that can accept the upsert.
5. Submit one waitlist signup and one duplicate. Confirm a single row.
6. Follow `docs/production-enablement.md` to switch production on, then confirm `/api/health` reports `ready:true`.
