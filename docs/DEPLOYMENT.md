# Deployment guide

Target: **one Linux server** (Ubuntu 22.04/24.04, 2 vCPU / 4 GB RAM / 40 GB disk is plenty to start) running Docker.
Everything — HTTPS certificates included — comes up with one command. No Kubernetes, no managed services required
(though Postgres, files and email can be moved to managed ones later; see [Scaling out](#scaling-out)).

```
 Internet ──► Caddy :80/:443 (TLS, automatic Let's Encrypt)
               ├─ jackstl.com        ─► storefront (Next.js :3000) ─┐
               └─ admin.jackstl.com  ─► backoffice (Next.js :3002) ─┤  each proxies /api/v1/* ──► api (NestJS :4000)
                                                                    │                              ├─ postgres 17
                                                                    │                              ├─ redis 7
                                                                    └──────────────────────────────└─ uploads volume (or S3 / R2)
```

Only Caddy is reachable from outside. The API, Postgres and Redis have no published ports.

## 1. Before you start

| You need | Notes |
|---|---|
| A server with Docker + Compose v2 | `curl -fsSL https://get.docker.com \| sh`, then `sudo usermod -aG docker $USER` and log in again |
| Two DNS records → the server's IP | `jackstl.com` (and `www`) **and** `admin.jackstl.com`. Without them Let's Encrypt cannot issue certificates |
| Ports 80 and 443 open | `sudo ufw allow 22,80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable` |
| An SMTP account | Order confirmations and password resets are emails. Any provider (Brevo, Postmark, SES, Mailgun…) |
| Time (first build) | ~10–15 minutes: the three Next.js/Nest apps compile on the server |

## 2. First deploy

```bash
git clone <your-repo-url> /opt/jackstl && cd /opt/jackstl

cp .env.production.example .env.production
nano .env.production            # domains, secrets, SMTP — every [SECRET] must be filled (openssl rand -base64 48)
chmod 600 .env.production

docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

What happens: Postgres and Redis start → **`migrate`** applies all database migrations and exits → the API starts
(it refuses to boot with weak/placeholder secrets, a non-HTTPS cookie flag or a missing password pepper — by design)
→ storefront and backoffice start → Caddy requests the certificates.

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production ps        # all "healthy" / migrate "exited (0)"
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f api
```

> Tip: `alias jc='docker compose -f docker-compose.prod.yml --env-file .env.production'` — the rest of this guide uses `jc`.

### 2a. Load the reference data (once)

```bash
jc run --rm tools pnpm exec tsx prisma/seed.ts
```

Production seeding is **reference data only**: the 11 languages, the 14 municipalities with starter delivery fees,
the Timor Plaza store and opening hours, Rewards Club tiers, payment-method rows, a placeholder BNCTL account, the
announcement bar and the translated copy. It does **not** add demo products and does **not** create any user.
It is safe to re-run, but a re-run restores the *shipped* wording of the announcement bar / tier names / store
text in every language, so don't repeat it after you've edited those in the Backoffice. (Fees, hours, bank details
and tier thresholds are never overwritten.)

### 2b. Create the first Super Admin

```bash
jc run --rm -e ADMIN_EMAIL=owner@jackstl.com -e ADMIN_FIRST_NAME=Maria -e ADMIN_LAST_NAME=Soares tools pnpm admin:create
```

It prints a generated temporary password **once**. Sign in at `https://admin.jackstl.com`, then change it
(the *Password* button in the top bar). Add colleagues under *Users* with the least privilege they need:

| Role | For | Can |
|---|---|---|
| Super Admin | owner / IT | everything, incl. users, audit log, payment settings |
| Store Manager | merchandising & ops | catalog, marketing, CMS, delivery fees, orders, stock |
| Finance | accounts | verify BNCTL slips, refunds, webhook logs, view payment settings |
| Fulfilment | warehouse / counter | move orders along (pack, ready, ship, deliver), adjust stock |

### 2c. Configure the shop (Backoffice, ~20 minutes)

1. **Settings → Payments & bank**: enter the real BNCTL account name and number. *Customers send money to whatever is here — double-check it.*
2. **Settings → Delivery fees**: review the starter fees and free-shipping thresholds per municipality.
3. **Storefront → Store & hours**: confirm address, map link and opening hours; add the phone number.
4. **Storefront → Pages**: replace the placeholder *Terms*, *Privacy* and *Delivery* pages with your **legally reviewed** text.
5. **Settings → Languages**: switch on only the languages whose translations a native speaker has reviewed ([TRANSLATION-REVIEW.md](TRANSLATION-REVIEW.md)).
6. **Catalog**: add categories, brands and products; set stock via *Inventory*.
7. **Test the whole path**: place an order as a customer, upload a slip, approve it as Finance, move the order to *Ready for pickup*, check the emails arrive.

## 3. Taking real mobile-money payments (Mosan, T-Pay)

Both start in **mock** mode: customers see a QR and a "paid" step, but *no real money moves*. Leave them enabled only
for rehearsals — in the Backoffice (Payments & bank) switch a method off to hide it from customers.

To go live with a provider, after you have its merchant credentials:

1. Put `<PROVIDER>_MODE=sandbox` (then `live`), `_API_BASE_URL`, `_MERCHANT_ID`, `_API_KEY`, `_API_SECRET`, `_WEBHOOK_SECRET` in `.env.production`.
2. Give the provider your callback URL: `https://jackstl.com/api/v1/webhooks/mosan` (or `/tpay`). Signatures are verified (HMAC) and replays are rejected.
3. `jc up -d api` (re-reads the env), then in **Settings → Payments & bank** set the method's mode. The API refuses SANDBOX/LIVE without credentials.
4. Pay a small real order end to end. Watch **Payments → Webhook logs** — every delivery, its signature check and result is listed there.

## 4. Updating

```bash
cd /opt/jackstl && git pull
jc up -d --build            # rebuilds changed images, runs new migrations first, restarts with brief downtime per service
```

Migrations run before the new API starts. To roll back code: `git checkout <previous-tag> && jc up -d --build`.
Migrations are forward-only — restore a backup if a migration itself must be undone.

## 5. Backups (do this on day one)

```bash
./infra/scripts/backup.sh                     # database dump + uploaded files → ./backups, keeps 14 days
crontab -e                                    # 02:00 every night:
0 2 * * * cd /opt/jackstl && ./infra/scripts/backup.sh >> backups/backup.log 2>&1
```

**Copy `./backups` off the server** (rclone to cloud storage, rsync to another machine, or your provider's snapshots).
Uploaded files contain customers' payment slips; keep them private.

Restore (new or broken server, after step 2's `up`):

```bash
jc stop api storefront admin
jc exec -T postgres dropdb -U jackstl jackstl && jc exec -T postgres createdb -U jackstl jackstl
jc exec -T postgres pg_restore -U jackstl -d jackstl --no-owner < backups/db-<stamp>.dump
jc exec -T api tar -C /data/uploads -xzf - < backups/uploads-<stamp>.tar.gz     # only if STORAGE_DRIVER=local
jc up -d
```

Rehearse a restore once on a spare machine before you need it for real.

## 6. Operations cheat-sheet

| Task | Command |
|---|---|
| Status / health | `jc ps` · `curl -s https://jackstl.com/api/v1/health` |
| Logs | `jc logs -f --tail=200 api` (also `storefront`, `admin`, `caddy`) |
| Restart one service | `jc restart api` |
| Database shell | `jc exec postgres psql -U jackstl jackstl` |
| Disk usage | `docker system df` · `docker image prune -f` after updates |
| Reset a staff password (e.g. the last Super Admin is locked out) | `jc run --rm -e ADMIN_EMAIL=… -e ADMIN_RESET=true tools pnpm admin:create` — prints a new temporary password, clears the lockout, signs the account out everywhere |

Scheduled work (expiring unpaid orders and releasing their stock, mobile-money intent expiry) runs inside the API
process — nothing to configure, but **run only one `api` container** unless you also move those jobs out.

## 7. Security checklist

- `.env.production` is `chmod 600`, in no repository, and backed up somewhere safe (losing `AUTH_PASSWORD_PEPPER` or the JWT secrets locks everyone out; changing the pepper locks every password).
- Only ports 22, 80 and 443 are open; use SSH keys, disable password SSH.
- Backoffice staff: unique accounts, least-privilege roles, deactivate leavers (Users screen). The **Audit log** records every change with who/when.
- Keep the server patched (`unattended-upgrades`) and rebuild images now and then (`jc build --pull && jc up -d`) to pick up base-image fixes.
- Optional: put Cloudflare in front for DDoS protection (set SSL mode *Full (strict)*); the API already rate-limits per client IP and trusts the two-hop proxy chain it is deployed behind.

## 8. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `api` restarts, log says *Unsafe production configuration* | A secret is a placeholder / < 32 chars, `AUTH_PASSWORD_PEPPER` is empty — fix `.env.production`, `jc up -d api` |
| Caddy: *failed to obtain certificate* | DNS not pointing here yet, or ports 80/443 blocked. Check `jc logs caddy` |
| Browser shows 502 right after start | The API is still migrating/booting — wait for `jc ps` to show `healthy` |
| Customers can't sign in / stay signed in | Both domains must be HTTPS (`AUTH_COOKIE_SECURE` is forced on); don't open the site over plain HTTP |
| Uploaded images/slips vanish after redeploy | You are on the local driver without the `uploads` volume — don't `down -v`; or move to S3/R2 |
| Orders never become *paid* via Mosan/T-Pay | *Payments → Webhook logs*: invalid signature → wrong `_WEBHOOK_SECRET`; nothing listed → callback URL not set at the provider |
| Everyone gets rate-limited at once | The API sees one client IP: `TRUST_PROXY_HOPS` must match the proxy chain (2 here) |

## Scaling out

- **Files** → S3 / Cloudflare R2: set `STORAGE_DRIVER=s3` and the `S3_*` block (see `.env.production.example`), keep the *private* bucket private, then `jc up -d api`. Move existing uploads with `rclone` before switching.
- **Database** → managed Postgres (version 16+ with `pg_trgm` and `pgcrypto`): replace the `postgres` service and the two `DATABASE_URL`s in `docker-compose.prod.yml`.
- **More web capacity** → `jc up -d --scale storefront=2`; point Caddy's `reverse_proxy` at both. Keep a single `api` until the scheduled jobs are split out.

## Local development (recap)

```bash
cp .env.example .env
pnpm install
pnpm docker:up                                   # Postgres, Redis, MinIO, Mailpit  (docker-compose.yml)
pnpm --filter @jackstl/shared build && pnpm --filter @jackstl/database build
pnpm --filter @jackstl/database exec prisma migrate deploy && pnpm db:seed   # reference data + demo catalogue + demo staff
pnpm dev                                         # api :4000 · storefront :3000 · backoffice :3002
```

Demo staff (dev seed only, password from `SEED_SUPER_ADMIN_PASSWORD`): `admin@jackstl.com`, `manager@jackstl.test`,
`finance@jackstl.test`, `fulfilment@jackstl.test`.
