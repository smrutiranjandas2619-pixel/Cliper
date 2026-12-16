# Phase 1: Authentication & Security Hardening - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-16
**Phase:** 1-Authentication & Security Hardening
**Areas discussed:** Google Sign-In Enforcement, PyJWT & Token Revocation, Request-State Subscription Sharing

---

## Smart Discuss Classification

All Phase 1 grey areas were evaluated as reversible technical decisions implementing locked requirements (`AUTH-01`, `AUTH-02`, `AUTH-03`) in `mvp` mode. No `costly`/`one-way` or ambiguous UX preference prompts were required.

---

## the agent's Discretion

- Verified Google `id_token` validation via `tokeninfo` + HTTP `503` when `GOOGLE_CLIENT_ID` is unconfigured + public `GET /api/auth/config` for frontend GIS integration.
- `PyJWT` `HS256` token signing/decoding with `exp`, `iat`, `sub`, and `tv` (`token_version`) claims; `users.token_version` column migration + logout/password/role revocation helpers.
- `request.state.auth_user` and `request.state.subscription` caching across `get_optional_user`, `subscription_guard_middleware`, and `require_active_subscription`.

## Deferred Ideas

- Signed media share tokens (`UX-01` in Phase 5)
- SQLite WAL mode & concurrency tuning (`REL-01` in Phase 3)
