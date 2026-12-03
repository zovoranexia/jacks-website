# Jack's of Timor-Leste — jackstl.com

Full-stack e-commerce platform for Timor-Leste's premier department store (Timor Plaza, Dili).
USD only · `Asia/Dili` timezone · 11 ASEAN languages · BNCTL bank transfer, Mosan and T-Pay.

- Architecture, diagrams and decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Database schema: [packages/database/prisma/schema.prisma](packages/database/prisma/schema.prisma)
- Env template: [.env.example](.env.example)

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Structure, architecture, `.env.example`, Prisma schema | ✅ done |
| 2 | API: auth/RBAC, catalog, cart/orders, payment adapters + webhooks | ✅ done — [docs/PHASE-2.md](docs/PHASE-2.md) |
| 3 | Storefront UI + i18n + checkout | ✅ done — [docs/PHASE-3.md](docs/PHASE-3.md) |
| 4 | Admin backoffice (dashboard, slip queue, orders, catalog, marketing, CMS, settings) | ✅ done — [docs/PHASE-4.md](docs/PHASE-4.md) |
| 5 | Docker images + Compose, production seed, first-admin tool, backups, deployment guide | ✅ done — [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); all four images build and run (TLS via Caddy needs real DNS, so it is only config-validated) |

## Quick start

```bash
pnpm install
cp .env.example .env          # fill DATABASE_URL, REDIS_URL, JWT secrets
pnpm --filter @jackstl/shared build && pnpm --filter @jackstl/database build
pnpm --filter @jackstl/database exec prisma migrate deploy && pnpm db:seed
pnpm --filter @jackstl/api dev   # http://localhost:4000/api/docs
```

Storefront: `pnpm db:seed` then `pnpm --filter @jackstl/storefront dev`.
Backoffice: `pnpm --filter @jackstl/admin dev` → http://localhost:3002 (staff sign-in; the seeded Super Admin comes from `SEED_SUPER_ADMIN_*`).
Details: [Phase 2 — API](docs/PHASE-2.md) · [Phase 3 — storefront](docs/PHASE-3.md) · [Phase 4 — backoffice](docs/PHASE-4.md) · [translation review](docs/TRANSLATION-REVIEW.md).
Requires Node 22+ (`.nvmrc`) and pnpm.


**Dev infrastructure** (Postgres, Redis, MinIO, Mailpit): `pnpm docker:up` ([docker-compose.yml](docker-compose.yml)).
**Production** (one server, automatic HTTPS): `docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build`
— full walkthrough, backups and troubleshooting in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). First Super Admin: `pnpm admin:create`.
