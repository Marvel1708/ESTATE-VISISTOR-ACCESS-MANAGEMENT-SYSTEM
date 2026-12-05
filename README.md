# EstateGate Backend

Express + Prisma/PostgreSQL API for the EstateGate visitor access system.

## Current scope

Branch `feature/resident` implements the Resident Flow and has merged in the latest `origin/main` changes:

- Resident dashboard, pass lifecycle, walk-in decisions, notifications, house-scoped visitor blocking
- Auth, guard, and admin APIs from `main` (integration in progress where schemas/entrypoints differ)

See [`docs/resident-api.md`](docs/resident-api.md) for the Resident API contract.

## Setup

```bash
npm ci
cp .env.example .env
# fill in DATABASE_URL, JWT_SECRET, QR_SIGNING_KEY, QR_SIGNING_KEY_ID
```

Generate the Prisma client:

```bash
npx --yes @prisma/prisma7@7 generate
```

Apply the migration:

```bash
npx --yes @prisma/prisma7@7 migrate deploy
```

Run the API:

```bash
npm run dev
```

Health check: `GET /health`

## Prisma notes

The pulled stack keeps `@prisma/client@7.10.1` and the Prisma 8 platform CLI. Prisma 7 no longer accepts `url` in `schema.prisma`; the connection string is read from `prisma.config.ts`, and `src/config/db.js` passes a `PrismaPg` adapter to `PrismaClient`.

Manual QR key rotation is supported: new passes are signed with `QR_SIGNING_KEY` / `QR_SIGNING_KEY_ID`, and retired keys stay verifiable by adding them to the optional `QR_SIGNING_KEYS` JSON map keyed by `kid`.

Run the tests with `npm test`.
