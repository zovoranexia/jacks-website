import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { normalizeTlPhone } from "@jackstl/shared";
import type { User } from "@jackstl/database";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { MailService } from "../mail/mail.module";
import { RewardsService } from "../rewards/rewards.module";
import { AuditService } from "../audit/audit.module";
import type { AccessTokenPayload } from "../common/guards/auth.guards";
import type { RegisterDto } from "./auth.dto";

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  /** seconds until the access token expires */
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

function ttlSeconds(spec: string): number {
  const m = /^(\d+)\s*([smhd])$/.exec(spec.trim());
  if (!m) return 900;
  return Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "s" | "m" | "h" | "d"];
}

/** E.164 passthrough, else Timor-Leste normalisation. Returns null for garbage. */
export function normalizePhone(input?: string | null): string | null {
  if (!input) return null;
  const compact = input.replace(/[\s()-]/g, "");
  if (compact.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
  return normalizeTlPhone(compact);
}

export const publicUser = (u: Pick<User, "id" | "email" | "firstName" | "lastName" | "phone" | "role" | "preferredLocale" | "emailVerifiedAt">) => ({
  id: u.id,
  email: u.email,
  firstName: u.firstName,
  lastName: u.lastName,
  phone: u.phone,
  role: u.role,
  preferredLocale: u.preferredLocale,
  emailVerified: !!u.emailVerifiedAt,
});

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so response time doesn't reveal account existence. */
  private readonly dummyHash: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly cfg: AppConfig,
    private readonly mail: MailService,
    private readonly rewards: RewardsService,
    private readonly audit: AuditService,
  ) {
    this.dummyHash = bcrypt.hashSync("timing-equaliser", cfg.env.AUTH_BCRYPT_COST);
  }

  // ------------------------------------------------------------ passwords
  /** HMAC pre-hash with a server-side pepper (also removes bcrypt's 72-byte limit). */
  private prehash(password: string): string {
    return createHmac("sha256", this.cfg.env.AUTH_PASSWORD_PEPPER || "dev-pepper").update(password).digest("base64");
  }
  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(this.prehash(password), this.cfg.env.AUTH_BCRYPT_COST);
  }
  verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(this.prehash(password), hash);
  }

  // ------------------------------------------------------------ tokens
  private hashRefresh(token: string): string {
    return createHmac("sha256", this.cfg.env.JWT_REFRESH_SECRET).update(token).digest("hex");
  }

  async issueTokens(user: Pick<User, "id" | "role" | "email">, meta: ClientMeta, familyId: string = randomUUID()): Promise<TokenPair> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role, email: user.email, typ: "access" };
    const expiresIn = ttlSeconds(this.cfg.env.JWT_ACCESS_TTL);
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.cfg.env.JWT_ACCESS_SECRET,
      expiresIn,
      issuer: this.cfg.env.JWT_ISSUER,
      audience: this.cfg.env.JWT_AUDIENCE,
    });
    const refreshToken = randomBytes(48).toString("base64url");
    const refreshExpiresAt = new Date(Date.now() + this.cfg.env.JWT_REFRESH_TTL_DAYS * 86_400_000);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefresh(refreshToken),
        familyId,
        expiresAt: refreshExpiresAt,
        userAgent: meta.userAgent?.slice(0, 300),
        ipAddress: meta.ip,
      },
    });
    return { accessToken, expiresIn, refreshToken, refreshExpiresAt };
  }

  // ------------------------------------------------------------ flows
  async register(dto: RegisterDto, meta: ClientMeta) {
    const email = dto.email.trim().toLowerCase();
    let phone: string | null = null;
    if (dto.phone) {
      phone = normalizePhone(dto.phone);
      if (!phone) throw new BadRequestException("Invalid phone number");
    }
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("An account with this email already exists");
    if (phone && (await this.prisma.user.findUnique({ where: { phone } }))) throw new ConflictException("This phone number is already registered");

    const passwordHash = await this.hashPassword(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          phone,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          preferredLocale: dto.preferredLocale ?? "en",
        },
      });
      await this.rewards.ensureAccount(u.id, tx);
      return u;
    });
    return { user: publicUser(user), tokens: await this.issueTokens(user, meta) };
  }

  async login(emailInput: string, password: string, meta: ClientMeta) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) {
      await bcrypt.compare(this.prehash(password), this.dummyHash);
      throw new UnauthorizedException("Invalid email or password");
    }
    if (user.lockedUntil && user.lockedUntil > new Date())
      throw new UnauthorizedException({ message: "Account temporarily locked. Try again later.", code: "ACCOUNT_LOCKED" });
    const ok = await this.verifyPassword(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: failed >= MAX_FAILED_LOGINS
          ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
          : { failedLoginCount: failed },
      });
      throw new UnauthorizedException("Invalid email or password");
    }
    if (!user.isActive) throw new UnauthorizedException({ message: "This account is disabled", code: "ACCOUNT_DISABLED" });
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    if (user.role !== "CUSTOMER") await this.audit.recordSafe({ actor: user, action: "auth.staff.login", entityType: "User", entityId: user.id });
    return { user: publicUser(user), tokens: await this.issueTokens(user, meta) };
  }

  /** Rotating refresh tokens with reuse detection: replaying a spent token revokes the whole family. */
  async refresh(token: string | undefined, meta: ClientMeta) {
    if (!token) throw new UnauthorizedException("Missing refresh token");
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashRefresh(token) }, include: { user: true } });
    if (!row) throw new UnauthorizedException("Invalid refresh token");
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException({ message: "Refresh token reuse detected; please sign in again", code: "TOKEN_REUSE" });
    }
    if (row.expiresAt < new Date() || !row.user.isActive || row.user.deletedAt) throw new UnauthorizedException("Refresh token expired");
    const tokens = await this.issueTokens(row.user, meta, row.familyId);
    const next = await this.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: this.hashRefresh(tokens.refreshToken) } });
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date(), replacedBy: next.id } });
    return { user: publicUser(row.user), tokens };
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashRefresh(token) } });
    if (row) await this.prisma.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllSessions(userId: string) {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.verifyPassword(current, user.passwordHash))) throw new BadRequestException("Current password is incorrect");
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.hashPassword(next) } });
    await this.revokeAllSessions(userId);
  }

  async forgotPassword(emailInput: string) {
    const user = await this.prisma.user.findUnique({ where: { email: emailInput.trim().toLowerCase() } });
    if (!user || !user.isActive || user.deletedAt) return; // never reveal whether the email exists
    const token = randomBytes(32).toString("base64url");
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: this.hashRefresh(token), expiresAt: new Date(Date.now() + 3_600_000) },
      }),
    ]);
    await this.mail.sendPasswordReset(user.email, token);
  }

  async resetPassword(token: string, password: string) {
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: this.hashRefresh(token) } });
    if (!row || row.usedAt || row.expiresAt < new Date()) throw new BadRequestException("Reset link is invalid or has expired");
    const passwordHash = await this.hashPassword(password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null } }),
      this.prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }
}
