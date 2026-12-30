---
name: rest-api
description: API ITKP, the REST contract every back end follows: addresses, methods, lists, errors, sign-in and security. Use when you design, write, review or call an API; read waw-backend too when it runs on waw.
---

# API ITKP: the REST contract

New routes follow this. Older waw routes (`/api/<name>/create|get|fetch|update|unique|delete`) stay until their
module moves: do not mix the two styles in one resource, and do not break clients that use the old ones. Full rules:
`api/AGENTS.md` in the frameworks workspace, or https://api.itkamianets.com/docs/rest-api.

## Addresses and methods

Base `/api/v1`, plural kebab-case nouns, at most one level of nesting.

| Operation | Request | Success |
|---|---|---|
| List | `GET /api/v1/companies` | `200` |
| Read | `GET /api/v1/companies/{id}` | `200` |
| Create | `POST /api/v1/companies` | `201` and `Location` |
| Update | `PATCH /api/v1/companies/{id}`, only changed fields | `200` |
| Delete | `DELETE /api/v1/companies/{id}` | `204` |
| Other action | `POST /api/v1/invoices/{id}/cancel` | `200` or `202` |

No `PUT`, and no verbs such as `/create` or `/get` in an address.

## Data

- camelCase JSON. `id` is a string; `_id` and `__v` never leave the API. `createdAt` and `updatedAt` in ISO 8601 UTC.
- Money: `{ "amount": 12950, "currency": "UAH" }`, a whole number of minor units. Empty is `null`, not `""`.
- List: `{ "data": [], "page": { "limit": 20, "nextCursor": null, "total": null } }`, with `?limit` (at most 100),
  `?cursor`, `?sort=-createdAt`, `?q` and filters from an allowlist.

## Errors

`application/problem+json` (RFC 9457) with `type`, `title`, `status`, `detail`, `requestId`, and for `422` an `errors` list
of `{ field, code, message }`. Never `200` with `false`.

`400` malformed, `401` not signed in, `403` not allowed, `404` missing or hidden, `409` conflict, `422` validation,
`429` too many requests, `500` without internal details.

## Security

- Every route declares who may use it; the default is nobody. The check of the owner or company is in the query itself,
  and a record of someone else answers `404`.
- Validate body, query and path with a schema (zod); refuse unknown fields. Never put a request value into a MongoDB
  query as an object (`$` keys).
- Writable fields are an allowlist, so nobody can set `owner` or `role`.
- Sign-in: `POST /api/v1/auth/firebase` with the Firebase ID token, then a 15-minute access token and a rotating refresh
  token; `HttpOnly` cookies on the web, `Authorization: Bearer` in native apps.
- Payments, orders and messages accept `Idempotency-Key`. Outside calls have timeouts.

Test each route for success, `401`, `403`, `404` and `422`.
