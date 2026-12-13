# Runbook: switch on production

Production code currently reports `ready:false` on `/api/health`, because no
backend is configured. Use this runbook to turn the features on.

The code degrades instead of crashing, so each step below is safe to do alone.
Do the steps in order: database first, then environment variables, then a
redeploy, then checks.

---

## 1. Prepare the Supabase project

You need the project URL, the anon key, and the service-role key:

Supabase dashboard → Project Settings → API.

Keep the service-role key server-side only. Never put it in a `NEXT_PUBLIC_` variable.

## 2. Apply the migrations

The four files in `supabase/migrations/` must be applied in name order:

| File | Table |
|---|---|
| `20240618000000_create_waitlist.sql` | `waitlist` |
| `20250101000000_create_subscriptions.sql` | `subscriptions` |
| `20260719150420_create_agents.sql` | `agents` |
| `20260719150421_create_agent_runs.sql` | `agent_runs` |

Two ways to apply them:

```bash
# Link once, then push all pending migrations to the project
supabase link --project-ref <project-ref>
supabase db push
```

or paste each file into the Supabase SQL editor, in the order above.

The automatic migration workflows are **not** available: they target the
self-hosted `superoptimizers` runners, which have not picked up jobs since
August 2026. Apply migrations by hand until that is fixed.

Every table needs row-level security. The migration files already enable it.
Do not skip that step.

## 3. Set the Vercel environment variables

Vercel → Project → Settings → Environment Variables → **Production**.
Add values one by one. Do not put them in a file, a commit, or a chat message.

Core values. These make `ready:true`:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key (browser) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side writes and admin reads |

Console access:

| Variable | Purpose |
|---|---|
| `CONSOLE_OWNER_EMAILS` | Comma-separated owner emails. Empty fails closed: console pages redirect to `/auth?error=console_unconfigured` and the APIs return 503 with `code: "console_unconfigured"`. |

Links and email:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Canonical origin, `https://www.conqueror-studios.com`. Used in email links. |
| `UNSUBSCRIBE_TOKEN_SECRET` | Signs unsubscribe links. Any long random string. Changing it invalidates old links. |
| `POSTMARK_SERVER_TOKEN` | Postmark API token |
| `POSTMARK_FROM_EMAIL` | Verified sender address |
| `POSTMARK_MESSAGE_STREAM` | Optional. Transactional stream. Defaults to `outbound`. |
| `POSTMARK_BROADCAST_MESSAGE_STREAM` | Optional. Broadcast stream. Defaults to `broadcasts`. |

Payments:

| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Enables the billing portal |
| `STRIPE_WEBHOOK_SECRET` | Verifies `/api/stripe/webhook`. Without it, payments show `not_configured`. |

Optional:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Server-side overrides. They avoid a proxy hop. Not needed. |
| `NEXUS_URL`, `BRIDGE_URL` | Enable the console run tab and the tool registry. Must be `https`. |
| `NEXUS_SHARED_SECRET`, `BRIDGE_SHARED_SECRET` | Sent to the upstream services when set. |
| `GATEWAY_SECRET` plus `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `XAI_API_KEY` | Enables `/api/gateway`. |

The `services` object on `/api/health` reports each one as `configured`,
`not_configured`, or `invalid`. It reports presence only, never values.

## 4. Redeploy

`NEXT_PUBLIC_*` values are written into the build. A restart is not enough:
**redeploy** after you change them. Use Deployments → Redeploy on the latest
production deployment, or merge any commit to `main`.

One page is built with its config read at build time: `/waitlist`. Set the
Supabase values before the build, or redeploy again after you change them.

## 5. Confirm

### Readiness

```bash
curl -sS https://www.conqueror-studios.com/api/health | jq
```

Expect:

```json
{
  "status": "ok",
  "ready": true,
  "services": {
    "auth": "configured",
    "database": "configured",
    "console_owners": "configured",
    "email": "configured",
    "payments": "configured",
    "ai_gateway": "not_configured",
    "nexus": "configured",
    "bridge": "configured"
  },
  "version": "<deployed commit SHA>"
}
```

`ready:true` means only two things: auth and database are configured. Every
other service can still be `not_configured` and the site works; those features
just stay off.

Check `version`. It must equal the commit SHA of the deployment you expect.

### Behavior

| Check | Expected |
|---|---|
| Open `/auth` | The magic-link form renders. It no longer says sign-in is offline. |
| `GET /api/agents` without a session | `401` with `code: "unauthorized"`, not `500` |
| Open `/console` signed out | Redirect to `/auth` |
| Sign in with an owner email | `/console` loads |
| Submit the waitlist form | Success message, row in `waitlist`, welcome email sent |
| Open `/billing` | Plan state or a clear "no subscription" message, not `500` |
| Send a Stripe test event | `200` from `/api/stripe/webhook`, row in `subscriptions` |

The deployment smoke test (`scripts/smoke-test.mjs --profile production`)
covers the HTTP checks. Run it against the live site after the deploy.

## 6. If something is wrong

- `ready:false` after the redeploy: read `services`. The failing key names the
  missing group. Auth needs both public keys; database needs the service-role key.
- Console pages redirect to `/auth?error=console_unconfigured`, or APIs return
  503 `console_unconfigured`: check `CONSOLE_OWNER_EMAILS`. It must be non-empty.
- `403 forbidden` after sign-in: the signed-in address is not on
  `CONSOLE_OWNER_EMAILS`. It must match exactly, ignoring case.
- Pages still show "not configured" in code paths you fixed: the build likely
  ran before the variables were saved. Redeploy.
- Bad deploy: Vercel → Deployments → the last good one → Instant Rollback.
  No data or schema change is involved.

## 7. Turn off again

Remove the variables in Vercel and redeploy. The site returns to
`ready:false` and degrades cleanly. Do not drop tables; the data is still valid
when you switch back on.
