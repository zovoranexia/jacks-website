import { Body, Controller, Get, HttpCode, Module, Post, Req, Res } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { AppRequest, AuthUser, CurrentUser, Public, RateLimit } from "../common/decorators";
import { RewardsModule } from "../rewards/rewards.module";
import { AuthService, ClientMeta, publicUser, TokenPair } from "./auth.service";
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto } from "./auth.dto";

/**
 * Storefront and Backoffice both talk to this API. Cookies are scoped by host, not port, so on localhost (and any
 * shared parent domain) the two apps would overwrite each other's refresh cookie — a customer session could be
 * replaced by a staff session. The Backoffice therefore identifies itself with `x-client-app: admin` and gets its own cookie.
 */
const cookieName = (req: AppRequest) => (req.headers["x-client-app"] === "admin" ? "jtl_admin_rt" : "jtl_rt");

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cfg: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  private meta(req: AppRequest): ClientMeta {
    return { ip: req.ip, userAgent: req.headers["user-agent"] };
  }

  private setCookie(req: AppRequest, res: Response, t: TokenPair) {
    res.cookie(cookieName(req), t.refreshToken, {
      httpOnly: true,
      secure: this.cfg.env.AUTH_COOKIE_SECURE,
      sameSite: "lax",
      domain: this.cfg.env.AUTH_COOKIE_DOMAIN && this.cfg.env.AUTH_COOKIE_DOMAIN !== "localhost" ? this.cfg.env.AUTH_COOKIE_DOMAIN : undefined,
      path: `/${this.cfg.env.API_GLOBAL_PREFIX}/auth`,
      expires: t.refreshExpiresAt,
    });
  }

  private respond(req: AppRequest, res: Response, r: { user: ReturnType<typeof publicUser>; tokens: TokenPair }) {
    this.setCookie(req, res, r.tokens);
    return {
      user: r.user,
      accessToken: r.tokens.accessToken,
      expiresIn: r.tokens.expiresIn,
      // Returned for non-browser clients; browsers should rely on the httpOnly cookie.
      refreshToken: r.tokens.refreshToken,
    };
  }

  @Public()
  @RateLimit({ limit: "auth", windowSeconds: 60, bucket: "auth-register" })
  @Post("register")
  async register(@Body() dto: RegisterDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.register(dto, this.meta(req)));
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: "auth", windowSeconds: 60, bucket: "auth-login" })
  @Post("login")
  async login(@Body() dto: LoginDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.login(dto.email, dto.password, this.meta(req)));
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 30, windowSeconds: 60, bucket: "auth-refresh" })
  @Post("refresh")
  async refresh(@Body() dto: RefreshDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const token = dto.refreshToken ?? (req.cookies as Record<string, string> | undefined)?.[cookieName(req)];
    return this.respond(req, res, await this.auth.refresh(token, this.meta(req)));
  }

  @Public()
  @HttpCode(204)
  @Post("logout")
  async logout(@Body() dto: RefreshDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const token = dto.refreshToken ?? (req.cookies as Record<string, string> | undefined)?.[cookieName(req)];
    await this.auth.logout(token);
    res.clearCookie(cookieName(req), { path: `/${this.cfg.env.API_GLOBAL_PREFIX}/auth` });
  }

  @Public()
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 60, bucket: "auth-forgot" })
  @Post("forgot-password")
  async forgot(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: "If that email exists, a reset link has been sent." };
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: "auth", windowSeconds: 60, bucket: "auth-reset" })
  @Post("reset-password")
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.password);
    return { message: "Password updated. Please sign in." };
  }

  @ApiBearerAuth()
  @HttpCode(200)
  @Post("change-password")
  async change(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
    return { message: "Password changed. Other sessions were signed out." };
  }

  @ApiBearerAuth()
  @Get("me")
  async me(@CurrentUser() user: AuthUser) {
    return publicUser(await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
  }
}

@Module({
  imports: [JwtModule.register({ global: true }), RewardsModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
