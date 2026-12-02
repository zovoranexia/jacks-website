import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHmac, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { AppConfig } from "../config/app-config";

export type Bucket = "public" | "private";

const KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9/_.\-]{0,300}$/;
export function assertSafeKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..") || key.includes("//")) throw new NotFoundException("Invalid file key");
}

/**
 * S3-compatible storage abstraction. `local` writes under STORAGE_LOCAL_DIR (dev, no MinIO needed);
 * `s3` targets MinIO / AWS S3 / Cloudflare R2. Two buckets:
 *  - public:  product images, banners (long-lived public URLs)
 *  - private: bank-transfer slips (only ever served through short-lived signed URLs)
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger("Storage");
  private readonly s3?: S3Client;
  private readonly localRoot: string;

  constructor(private readonly cfg: AppConfig) {
    this.localRoot = path.resolve(cfg.env.STORAGE_LOCAL_DIR);
    if (cfg.env.STORAGE_DRIVER === "s3") {
      this.s3 = new S3Client({
        region: cfg.env.S3_REGION,
        endpoint: cfg.env.S3_ENDPOINT,
        forcePathStyle: cfg.env.S3_FORCE_PATH_STYLE,
        credentials:
          cfg.env.S3_ACCESS_KEY_ID && cfg.env.S3_SECRET_ACCESS_KEY
            ? { accessKeyId: cfg.env.S3_ACCESS_KEY_ID, secretAccessKey: cfg.env.S3_SECRET_ACCESS_KEY }
            : undefined,
      });
    }
  }

  get driver() {
    return this.cfg.env.STORAGE_DRIVER;
  }

  private bucketName(b: Bucket) {
    return b === "public" ? this.cfg.env.S3_BUCKET_PUBLIC : this.cfg.env.S3_BUCKET_PRIVATE;
  }

  private localPath(b: Bucket, key: string) {
    assertSafeKey(key);
    const full = path.resolve(this.localRoot, b, key);
    if (!full.startsWith(path.resolve(this.localRoot, b) + path.sep)) throw new NotFoundException("Invalid file key");
    return full;
  }

  async put(bucket: Bucket, key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: this.bucketName(bucket), Key: key, Body: body, ContentType: contentType }));
      return;
    }
    const full = this.localPath(bucket, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body);
    await fs.writeFile(full + ".type", contentType);
  }

  async delete(bucket: Bucket, key: string): Promise<void> {
    try {
      if (this.s3) await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucketName(bucket), Key: key }));
      else {
        const full = this.localPath(bucket, key);
        await fs.rm(full, { force: true });
        await fs.rm(full + ".type", { force: true });
      }
    } catch (e) {
      this.log.warn(`delete ${bucket}/${key} failed: ${(e as Error).message}`);
    }
  }

  /** Local driver only: read a file back (used by the file-serving controller). */
  async readLocal(bucket: Bucket, key: string): Promise<{ body: Buffer; contentType: string }> {
    const full = this.localPath(bucket, key);
    try {
      const [body, type] = await Promise.all([fs.readFile(full), fs.readFile(full + ".type", "utf8").catch(() => "application/octet-stream")]);
      return { body, contentType: type };
    } catch {
      throw new NotFoundException("File not found");
    }
  }

  /** Public URL for an object in the public bucket. */
  publicUrl(key: string): string {
    const base = this.cfg.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "");
    return this.s3 ? `${base}/${key}` : `${base}/public/${key}`;
  }

  /** Short-lived URL for a private object (slip preview in the Backoffice). */
  async signedUrl(key: string, ttlSeconds = this.cfg.env.S3_SIGNED_URL_TTL_SECONDS): Promise<string> {
    assertSafeKey(key);
    if (this.s3) {
      return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucketName("private"), Key: key }), { expiresIn: ttlSeconds });
    }
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = this.sign(key, exp);
    const base = this.cfg.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "");
    return `${base}/private/${key}?exp=${exp}&sig=${sig}`;
  }

  verifyLocalSignature(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    const expected = Buffer.from(this.sign(key, exp));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(key: string, exp: number): string {
    return createHmac("sha256", this.cfg.env.JWT_REFRESH_SECRET).update(`${key}:${exp}`).digest("hex");
  }
}

/** Magic-byte sniffing — never trust client-supplied MIME types for uploads. */
export function sniffMime(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: "image/png", ext: "png" };
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  return null;
}
