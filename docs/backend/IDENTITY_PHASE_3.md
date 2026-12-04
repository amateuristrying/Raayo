# Phase 3 Identity Contract

Implemented locally; hosted Supabase and hosted CI verification are separate
checks. No catalog endpoints, pricing, ledger, trading or deployment are added.
The frontend remains unchanged and has not signed in against this API.

## Trust and provider verification

`src/identity/auth.ts` uses pinned `jose` 6.2.12, a maintained JWT verification
library recommended in the [Supabase JWT guide](https://supabase.com/docs/guides/auth/jwts).
Only ES256 and RS256 project signing keys are supported. Legacy HS256 shared
secrets, third-party issuers, anonymous tokens, service-role tokens and
user-supplied identity headers are not accepted. There is no fallback to decode-only
authentication or a shared secret. A project still using HS256 must be explicitly
migrated to asymmetric signing keys before enabling these protected routes.

The configured project origin determines both issuer and endpoints:

- Issuer: `{SUPABASE_URL}/auth/v1`.
- Public keys: `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`.
- Current user check: `{SUPABASE_URL}/auth/v1/user` with the access token and
  public publishable key. No service-role key, JWT signing secret or admin API
  credential is required or accepted by configuration.

JWT signature, exact issuer, audience `authenticated`, expiration and optional
not-before are verified. Subject/session must be UUIDs, session cannot be nil,
issued-at must be sensible, expiration must follow issued-at, role must be
`authenticated`, anonymous must be false and a key ID must exist. Clock tolerance
is five seconds. Tokens are accepted only in one Bearer authorization header,
not query parameters, cookies or body fields. Token length is capped at 8 KiB.
Claims/metadata never grant Raayo roles.

JWKS cache lasts at most 60 seconds with a five-second unknown-key refresh
cooldown. Rotation should pre-publish standby keys before signing with them.
Supabase's own edge caching is independent; follow its
[signing-key rotation guidance](https://supabase.com/docs/guides/auth/signing-keys).
Restarting the API clears its local cache. Unknown keys fail closed, not open.
The fresh current-user call provides an additional provider validation boundary;
there is no successful-user cache or offline fallback during provider outages.

Every protected request performs a bounded online account lookup after local
cryptographic verification. The returned user ID must match the verified subject.
Initial beta eligibility requires a non-anonymous account with a confirmed email.
Missing/deleted provider users or provider authentication rejections fail closed.
Explicit deletion/banned timestamps and absent/invalid confirmation also deny
access. Provider metadata is ignored. New sign-in methods can reuse the same
stable provider identity; phone-only eligibility would need a separate policy
change, not a new profile schema.

Current upstream [Supabase Auth authentication middleware](https://github.com/supabase/auth/blob/master/internal/api/auth.go)
loads the user/session and rejects banned users. The API relies on the configured
Auth server for session deletion/revocation semantics; it does not read managed
`auth.sessions` or promise universal instant logout on every hosted version.
Provider bans, deletes, confirmation, session revocation and signing-key rollout
must be smoke-tested on the actual development project before production use.

Provider requests have a configurable deadline, reject redirects and cap bodies
at 64 KiB. No provider messages, credentials, JWTs or user details enter logs.
Network/provider failures return a safe 503. Invalid credentials return 401 with
`WWW-Authenticate: Bearer`; ineligible/local-disabled accounts return 403.

## Configuration and development setup

Optional settings (set the first two together):

| Variable | Meaning |
| --- | --- |
| `SUPABASE_URL` | Exact project origin, no trailing slash, path, userinfo or query. HTTPS required except loopback in development/test. |
| `SUPABASE_PUBLISHABLE_KEY` | Project's public `sb_publishable_...` key. Secret/service-role keys and legacy JWT API keys are rejected. |
| `AUTH_TIMEOUT_MS` | Per-provider-request timeout, 100-3000 ms; default 2000 ms. |

Both settings absent leaves health/OpenAPI working and `/me` fail-closed with
`AUTH_UNAVAILABLE` (503). A partial or invalid pair fails configuration validation
without printing values. Database credentials still use the Phase 1 separation.

No external project is needed for automated tests: `npm test` starts a controlled
loopback JWKS/user provider with generated EC/RSA keys, and
`npm run test:integration` adds real disposable PostgreSQL. This is **not** a
running Supabase stack, external sign-in, email delivery or hosted integration.
Private test keys exist in memory only. No test provider is included in `dist`.

For a future manual development smoke test:

1. Use a separately approved disposable Supabase development project, never
   production. Keep migrations on the disposable local PostgreSQL database;
   identity verification does not require Supabase-managed application storage.
2. Enable email-based sign-in with confirmation. Use ES256 or RS256 signing keys
   and the project's publishable key. Disable anonymous sign-in for this beta.
   Keep allowed site/redirect URLs limited to your development frontend.
3. Put the two public project settings in the ignored API `.env`; database and
   migration credentials remain server-only. Do not paste tokens into commits
   or chat. Never provide a service-role key to the browser or this module.
4. Apply migrations explicitly with `npm run db:migrate`, then start the API.
   Obtain a confirmed development user's access token through Supabase Auth.
   Send it as `Authorization: Bearer <access_token>` to GET/PATCH `/api/v1/me`.
5. Confirm repeat requests keep one profile, updates persist, another user cannot
   read it, and bans/deletions/revoked sessions/unconfirmed users are denied.
   Exercise key rotation and provider unavailability before enabling production.

No project was created and no paid resources or production credentials were used
in this phase. Google sign-in is not implemented or configured here.

## Profile API

`GET /api/v1/me` creates a missing application profile just in time after verified
provider eligibility, using a unique `(provider, issuer, provider_user_id)` key.
Concurrent calls safely converge on one row. No provider metadata is automatically
copied into user-editable fields. Repeated reads do not churn timestamps.

Both routes return this DTO, never raw database records:

```json
{
  "id": "application-profile-uuid",
  "displayName": null,
  "bio": null,
  "role": "USER",
  "createdAt": "2026-10-19T00:00:00.000Z",
  "updatedAt": "2026-10-19T00:00:00.000Z"
}
```

`PATCH /api/v1/me` accepts one or both of:
- `displayName`: trimmed nonempty string, at most 80 characters, or null.
- `bio`: trimmed string, at most 500 characters, or null.

Empty objects, unknown fields and query parameters are rejected. There is no
`/me/:userId` or public profile endpoint. Mapping, role, account status, balances,
timestamps and audit fields are never writable through the DTO. Email/contact
changes and password/session refresh remain Supabase responsibilities.

`DISABLED` and `DELETED` local profiles deny requests without recreation.
Deleted profiles retain a non-reassignable identity tombstone; normal DELETE
and reactivation are blocked. Privacy erasure/retention workflows remain future
operational work, not automatic physical deletion. A recreated provider account
with a new provider UUID is a different application identity.

## Database and authorization

`1792368000000_identity.sql` adds `raayo.profiles` without modifying prior SQL.
Application profile IDs are independent UUIDs. Provider/project identity is
unique and immutable. Roles are USER/MODERATOR/ADMIN; account statuses are
ACTIVE/DISABLED/DELETED. Four creator/actor columns in markets, rule versions and
market history gain validated FKs to profiles, never to Supabase `auth.users`.

`ownProfile` uses the restricted runtime pool, explicit owner predicates and a
transaction. Verified issuer/subject become transaction-local PostgreSQL settings
using parameterized SQL. RLS SELECT/INSERT/UPDATE policies use those settings;
UPDATE additionally requires ACTIVE status. Context disappears on commit/rollback.
Failed connections are destroyed, avoiding transaction-state reuse.

The migration runner supplies the existing runtime-role name to the new
migration. It grants schema USAGE, SELECT on profiles, INSERT only on identity
columns, UPDATE only on display name/bio, and no DELETE/TRUNCATE or grant options.
The runtime cannot change roles/status/identity, alter schema or migration history,
or access catalog tables. New rows receive server defaults USER/ACTIVE.

Migration rejects unsafe runtime roles. Every profile transaction also refuses
superuser, BYPASSRLS, role/database-creation privileges, profile-owner membership,
disabled RLS or protected-column update privileges. A mistakenly configured
owner connection returns `DATABASE_ROLE_UNSAFE`, not a successful profile result.
Tests use the real restricted role and also demonstrate refusal of owner pools.
PostgreSQL GRANT may return a warning/no-op without grant options; tests compare
the actual ACL before/after rather than mistaking command success for escalation.

RLS settings are trusted **server** context, not signed database credentials.
Anyone possessing runtime SQL credentials could set another subject themselves.
Parameterized queries, guarded credential handling and the verified API boundary
are essential; these policies do not protect against a compromised server or a
malicious database owner who can disable triggers. No RLS claims are made for
arbitrary privileged SQL. No security-definer identity mutation functions exist.

`requireRole` uses explicit allowlists, with no implicit ADMIN bypass. Callers
must pass the current database role, not request fields or provider metadata.
Integration tests exercise this through a test-only admin route, not a shipped
administration endpoint. There is no self-service role assignment. Any beta role
bootstrap is a separate reviewed operator action using migration/admin access;
an audited administrative command/workflow is still future work.

## Upgrade and verification boundaries

Fresh databases apply all three migrations. Existing Phase 2 catalogs/seeds
upgrade without resets or data rewriting. Unmapped non-null legacy creator/actor
UUIDs fail the migration transaction, retaining prior history and data. An operator
must review their provenance before a separate repair; migration never invents
users or clears references. Real tests inject such an orphan into a disposable
database, prove rollback, explicitly repair only that test record and retry.
Down migrations remain intentionally refused; production rollback requires a
reviewed forward migration and backup/restore planning.

Local verification includes cryptographic unit tests, real HTTP test-provider
calls, real PostgreSQL permission/RLS/request tests, migration recovery, and
existing API/frontend regressions. Actual counts and outcomes are recorded in
[Implementation Status](IMPLEMENTATION_STATUS.md). External Supabase sign-in,
email confirmation delivery, logout/ban semantics on the deployed version,
hosted CI, remote TLS/poolers and deployment remain unverified.

## Frontend handoff (not implemented)

The future React auth client obtains and refreshes access tokens from Supabase and
sends the current access token in the Authorization header to `/api/v1/me`.
It must clear private caches on logout/account change and handle 401/403/503
distinctly; no browser user ID proves ownership. No refresh token belongs in
this API's requests or logs. Existing localStorage wallet and prediction state
remain demo-only and must not be converted to authoritative balances.
