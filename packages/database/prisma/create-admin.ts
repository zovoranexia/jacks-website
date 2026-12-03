/**
 * Create a backoffice staff account — the deliberate way to get the FIRST Super Admin in production
 * (`pnpm db:seed` never creates one when NODE_ENV=production).
 *
 *   ADMIN_EMAIL=owner@jackstl.com ADMIN_FIRST_NAME=Maria ADMIN_LAST_NAME=Soares pnpm admin:create
 *
 * Optional: ADMIN_ROLE (SUPER_ADMIN | STORE_MANAGER | FINANCE_STAFF | FULFILLMENT_STAFF, default SUPER_ADMIN)
 *           ADMIN_PASSWORD (min 12 chars; if omitted a strong one is generated and printed ONCE)
 * Refuses to touch an existing account — unless ADMIN_RESET=true, which sets a NEW password on that staff account,
 * clears any lockout and signs it out everywhere (the recovery path when the last Super Admin is locked out).
 *
 * Hashing mirrors AuthService.hashPassword (HMAC pre-hash with AUTH_PASSWORD_PEPPER, then bcrypt), so the
 * same AUTH_PASSWORD_PEPPER as the API must be set — otherwise the account could never sign in.
 */
import { config as loadEnv } from "dotenv";
import bcrypt from "bcryptjs";
import { createHmac, randomBytes } from "node:crypto";
import { createPrismaClient } from "../src/index";

loadEnv({ path: "../../.env" });

const ROLES = ["SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF", "FULFILLMENT_STAFF"] as const;
type Role = (typeof ROLES)[number];

const fail = (msg: string): never => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

/** 20 chars from an unambiguous alphabet, guaranteed to contain a letter and a digit. */
function generatePassword(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    const p = Array.from(randomBytes(20), (b) => alphabet[b % alphabet.length]).join("");
    if (/[a-z]/i.test(p) && /\d/.test(p)) return p;
  }
}

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const firstName = (process.env.ADMIN_FIRST_NAME ?? "").trim();
  const lastName = (process.env.ADMIN_LAST_NAME ?? "").trim();
  const role = (process.env.ADMIN_ROLE ?? "SUPER_ADMIN") as Role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail("Set ADMIN_EMAIL to a valid email address.");
  if (process.env.ADMIN_RESET !== "true" && (!firstName || !lastName)) fail("Set ADMIN_FIRST_NAME and ADMIN_LAST_NAME.");
  if (!ROLES.includes(role)) fail(`ADMIN_ROLE must be one of: ${ROLES.join(", ")}.`);

  const pepper = process.env.AUTH_PASSWORD_PEPPER ?? "";
  if (process.env.NODE_ENV === "production" && !pepper) fail("AUTH_PASSWORD_PEPPER must be set (the same value the API uses).");

  const supplied = process.env.ADMIN_PASSWORD;
  if (supplied !== undefined && (supplied.length < 12 || !/[A-Za-z]/.test(supplied) || !/\d/.test(supplied)))
    fail("ADMIN_PASSWORD must be at least 12 characters with a letter and a number.");
  const password = supplied ?? generatePassword();

  const prisma = createPrismaClient();
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    const reset = process.env.ADMIN_RESET === "true";
    if (existing && !reset) fail(`An account for ${email} already exists — nothing was changed (set ADMIN_RESET=true to set a new password).`);
    if (!existing && reset) fail(`No account for ${email} — nothing to reset.`);
    const passwordHash = await bcrypt.hash(
      createHmac("sha256", pepper || "dev-pepper").update(password).digest("base64"),
      Number(process.env.AUTH_BCRYPT_COST ?? 12),
    );
    if (existing) {
      if (existing.role === "CUSTOMER") fail(`${email} is a customer account; customers reset their password from the storefront.`);
      await prisma.$transaction([
        prisma.user.update({ where: { id: existing.id }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null, isActive: true } }),
        prisma.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      ]);
      console.log(`✔ password reset for ${existing.role}: ${email} (all sessions signed out)`);
    } else {
      await prisma.user.create({ data: { email, passwordHash, firstName, lastName, role, emailVerifiedAt: new Date() } });
      console.log(`✔ ${role} created: ${email}`);
    }
    if (supplied === undefined) console.log(`  Temporary password (shown once — sign in at the backoffice, then change it): ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
