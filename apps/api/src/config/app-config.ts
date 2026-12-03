import { Global, Injectable, Module } from "@nestjs/common";
import { config as loadDotenv } from "dotenv";
import path from "node:path";
import { z } from "zod";

// Root .env is two levels above apps/api. Real env vars always win.
loadDotenv({ path: path.resolve(process.cwd(), "../../.env") });
loadDotenv();

const csv = (def: string) =>
  z
    .string()
    .default(def)
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
const bool = (def: boolean) =>
  z
    .string()
    .default(String(def))
    .transform((s) => ["1", "true", "yes", "on"].includes(s.toLowerCase()));
const gatewayMode = z.enum(["mock", "sandbox", "live"]).default("mock");

const PLACEHOLDER = /^(replace-with|change-me)/i;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().default("Jack's of Timor-Leste"),
  APP_DEFAULT_LOCALE: z.string().default("en"),
  APP_SUPPORTED_LOCALES: csv("en,tet,pt,id,ms,tl,vi,th,my,km,lo"),

  API_PORT: z.coerce.number().default(4000),
  API_GLOBAL_PREFIX: z.string().default("api/v1"),
  NEXT_PUBLIC_STOREFRONT_URL: z.string().default("http://localhost:3000"),
  CORS_ORIGINS: csv("http://localhost:3000,http://localhost:3002"),
  TRUST_PROXY: bool(false),
  /** proxies between the internet and the API (Caddy → Next.js rewrite → API = 2). Only used when TRUST_PROXY=true. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(1).max(5).default(1),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  REDIS_KEY_PREFIX: z.string().default("jackstl:"),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default("15m"),
  /** HMAC key for hashing opaque refresh tokens at rest */
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().default(30),
  JWT_ISSUER: z.string().default("jackstl.com"),
  JWT_AUDIENCE: z.string().default("jackstl-clients"),
  AUTH_COOKIE_DOMAIN: z.string().optional(),
  AUTH_COOKIE_SECURE: bool(false),
  AUTH_BCRYPT_COST: z.coerce.number().min(4).max(15).default(12),
  AUTH_PASSWORD_PEPPER: z.string().default(""),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().default(60),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(120),
  RATE_LIMIT_AUTH_MAX_REQUESTS: z.coerce.number().default(10),
  RATE_LIMIT_CHECKOUT_MAX_REQUESTS: z.coerce.number().default(20),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./.data/uploads"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool(true),
  S3_BUCKET_PUBLIC: z.string().default("jackstl-public"),
  S3_BUCKET_PRIVATE: z.string().default("jackstl-private"),
  S3_PUBLIC_BASE_URL: z.string().default("http://localhost:4000/api/v1/files"),
  S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().default(300),
  UPLOAD_MAX_IMAGE_BYTES: z.coerce.number().default(5 * 1024 * 1024),
  UPLOAD_MAX_RECEIPT_BYTES: z.coerce.number().default(8 * 1024 * 1024),

  PAYMENT_PENDING_TTL_MINUTES: z.coerce.number().default(1440),
  PAYMENT_MOBILE_TTL_MINUTES: z.coerce.number().default(15),
  PAYMENT_REFERENCE_PREFIX: z.string().default("JCK"),
  PAYMENT_WEBHOOK_BASE_URL: z.string().default("http://localhost:4000/api/v1/webhooks"),
  /** MOCK mode: auto-approve typed transaction ids. Ignored (forced off) in production. */
  PAYMENT_MOCK_AUTO_APPROVE: bool(true),

  BNCTL_ACCOUNT_NAME: z.string().default("Jack's of Timor-Leste"),
  BNCTL_ACCOUNT_NUMBER: z.string().default("0000000000"),
  BNCTL_BANK_NAME: z.string().default("Banco Nacional de Comércio de Timor-Leste (BNCTL)"),
  BNCTL_SWIFT_CODE: z.string().optional(),
  BNCTL_INSTRUCTIONS: z.string().default("Use your order reference as the transfer description, then upload your slip."),

  MOSAN_MODE: gatewayMode,
  MOSAN_API_BASE_URL: z.string().default(""),
  MOSAN_MERCHANT_ID: z.string().default(""),
  MOSAN_API_KEY: z.string().default(""),
  MOSAN_API_SECRET: z.string().default(""),
  MOSAN_WEBHOOK_SECRET: z.string().default(""),
  MOSAN_WEBHOOK_SIGNATURE_HEADER: z.string().default("x-mosan-signature"),
  MOSAN_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().default(300),
  MOSAN_REQUEST_TIMEOUT_MS: z.coerce.number().default(15000),

  TPAY_MODE: gatewayMode,
  TPAY_API_BASE_URL: z.string().default(""),
  TPAY_MERCHANT_ID: z.string().default(""),
  TPAY_API_KEY: z.string().default(""),
  TPAY_API_SECRET: z.string().default(""),
  TPAY_WEBHOOK_SECRET: z.string().default(""),
  TPAY_WEBHOOK_SIGNATURE_HEADER: z.string().default("x-tpay-signature"),
  TPAY_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().default(300),
  TPAY_REQUEST_TIMEOUT_MS: z.coerce.number().default(15000),

  REWARDS_POINTS_PER_USD: z.coerce.number().default(1),
  REWARDS_POINTS_PER_USD_REDEEMED: z.coerce.number().default(100),
  REWARDS_MIN_REDEEM_POINTS: z.coerce.number().default(500),

  MAIL_DRIVER: z.enum(["smtp", "log"]).default("log"),
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default("Jack's of Timor-Leste <no-reply@jackstl.com>"),

  LOG_LEVEL: z.enum(["debug", "log", "warn", "error"]).default("log"),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Treat empty strings as "unset" so `.env` lines like `S3_ENDPOINT=` fall back to defaults.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    const problems: string[] = [];
    if (PLACEHOLDER.test(env.JWT_ACCESS_SECRET) || env.JWT_ACCESS_SECRET.length < 32)
      problems.push("JWT_ACCESS_SECRET must be a random string of at least 32 characters");
    if (PLACEHOLDER.test(env.JWT_REFRESH_SECRET) || env.JWT_REFRESH_SECRET.length < 32)
      problems.push("JWT_REFRESH_SECRET must be a random string of at least 32 characters");
    if (!env.AUTH_COOKIE_SECURE) problems.push("AUTH_COOKIE_SECURE must be true");
    if (!env.AUTH_PASSWORD_PEPPER) problems.push("AUTH_PASSWORD_PEPPER must be set");
    for (const p of ["MOSAN", "TPAY"] as const) {
      const mode = env[`${p}_MODE`];
      if (mode !== "mock" && (!env[`${p}_API_BASE_URL`] || !env[`${p}_API_KEY`] || !env[`${p}_WEBHOOK_SECRET`]))
        problems.push(`${p}_MODE=${mode} requires ${p}_API_BASE_URL, ${p}_API_KEY and ${p}_WEBHOOK_SECRET`);
    }
    if (problems.length) throw new Error(`Unsafe production configuration:\n  - ${problems.join("\n  - ")}`);
  }
  return env;
}

/** Injectable, typed, validated configuration. */
@Injectable()
export class AppConfig {
  readonly env: Env = loadEnv();
  get isProd() {
    return this.env.NODE_ENV === "production";
  }
  /** Mock auto-approval is a dev convenience; it can never be on in production. */
  get mockAutoApprove() {
    return !this.isProd && this.env.PAYMENT_MOCK_AUTO_APPROVE;
  }
}

@Global()
@Module({ providers: [AppConfig], exports: [AppConfig] })
export class ConfigModule {}
