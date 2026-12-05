# EstateGate Resident API

Base path: `/api/residents`

All endpoints require `Authorization: Bearer <JWT>`. The token subject (`sub` or `id`) must match an active `User` with role `RESIDENT` and a linked `houseId`. Estate isolation is enforced on every query.

## Response envelope

```json
{ "success": true, "data": {} }
```

Errors:

```json
{ "success": false, "error": { "code": "EXPIRED", "message": "..." } }
```

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/dashboard` | Counts, recent passes, pending walk-ins, notifications, estate settings |
| GET | `/passes?status=&limit=&offset=` | Resident's own pass history |
| POST | `/passes` | Create pass, return code + QR |
| GET | `/passes/:id` | One pass with access logs |
| PATCH | `/passes/:id` | Edit validity window before use |
| PATCH | `/passes/:id/cancel` | Cancel unused pass |
| GET | `/walk-in-requests?status=&limit=` | Resident's walk-in requests |
| POST | `/walk-in-requests/:id/approve` | Approve a pending request |
| POST | `/walk-in-requests/:id/reject` | Reject a pending request |
| GET | `/notifications?limit=` | Notification inbox for offline events |
| PATCH | `/notifications/:id/read` | Mark notification read |
| POST | `/visitors/block` | Add a house-scoped block |
| DELETE | `/visitors/block/:id` | Remove a house-scoped block |

### Create pass body

```json
{
  "visitorName": "Ada Okafor",
  "visitorPhone": "08031234567",
  "purpose": "Delivery",
  "expectedAt": "2026-11-25T14:00:00",
  "validFrom": "2026-11-25T13:30:00",
  "validTo": "2026-11-25T18:00:00"
}
```

`expectedAt` is interpreted as `Africa/Lagos` when no timezone is supplied. `validFrom`/`validTo` are optional; default is expected time −30 min to +4 h. Maximum window is 24 h.

Phone numbers are normalised to `+234...`. A phone match on the blocked list returns `403 BLOCKED`. A name-only match returns a `POSSIBLE_NAME_MATCH` warning in the response but still creates the pass.

### QR payload

`base64url(JSON).base64url(HMAC-SHA256(JSON))`

```json
{
  "passId": "uuid",
  "code": "ABC234",
  "estateId": "uuid",
  "validFrom": "2026-11-25T13:30:00.000Z",
  "validTo": "2026-11-25T18:00:00.000Z",
  "kid": "pilot-key-1"
}
```

The alphabet excludes `0`, `O`, `1`, `I`. New passes are signed with `QR_SIGNING_KEY`; `kid` allows manual key rotation during the pilot. Retired keys are registered in the `QR_SIGNING_KEYS` JSON map so their passes still verify until expiry.

## Error codes

`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NO_ESTATE`, `NO_HOUSE`, `NOT_FOUND`, `CONFLICT`, `ALREADY_BLOCKED`, `BLOCKED`, `PASS_ALREADY_USED`, `ALREADY_CANCELLED`, `REQUEST_PENDING`, `REQUEST_APPROVED`, `REQUEST_REJECTED`, `REQUEST_TIMED_OUT`, `TIMED_OUT`, `INTERNAL_ERROR`.

Guard-side verification codes owned by Backend for the guard/mobile teams: `NOT_FOUND`, `WRONG_ESTATE`, `EXPIRED`, `NOT_YET_VALID`, `ALREADY_USED`, `BLOCKED`.

## Real-time events

Socket.IO clients join `user:<userId>` and `estate:<estateId>` after JWT handshake.

- `pass:cancelled` → `{ passId, status }`
- `walkin:decision` → `{ requestId, status, visitorName }` (`status` may be `APPROVED`, `REJECTED` or `TIMED_OUT`)
- `walkin:reminder` → `{ requestId, visitorName, expiresAt }` (sent once at 30s while the request is still pending)

Notifications are also persisted in `/notifications` so offline residents see them on next login.

## Implemented policy decisions

- 6-character alphanumeric single-use code, ambiguous characters excluded.
- Default window −30 min / +4 h, max 24 h, `Africa/Lagos`.
- Window editable only before use; cancellation only before use.
- Walk-in requests expire after 60 s; a reminder is sent at 30 s, and expiry is applied automatically as `TIMED_OUT`. No approve/reject after expiry.
- Resident blocks are house-scoped; residents may unblock their own house blocks.
- Estate-level blocks (`houseId: null`) apply to every house and are hard blocks; resident blocks apply only to their own house. Name-only matches are warnings, not hard blocks.
- No SMS/WhatsApp in MVP; in-app + push via Socket.IO only.

## Setup

See `README.md`. Prisma 7 requires `prisma.config.ts` and `@prisma/adapter-pg`; the URL lives in the config, not in `schema.prisma`.

Migration: `prisma/migrations/20261124000000_init/migration.sql`.

## Merged v2 routes (Swagger)
- Auth v2 endpoints (super-admin register, estates list, forgot/reset password token flow) are available under `/api/auth/*` and documented in Swagger (`/api-docs`).
- Super-admin endpoints are available under `/api/super-admin/*` (requires `SUPER_ADMIN` role).
- Guard/Admin/Resident endpoints remain under their existing prefixes; see Swagger for the merged contract.
