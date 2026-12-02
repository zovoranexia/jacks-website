import {
  BadRequestException, Body, Controller, Get, Headers, HttpCode, Injectable, Logger, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { Cron, CronExpression, ScheduleModule } from "@nestjs/schedule";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiHeader, ApiTags } from "@nestjs/swagger";
import { memoryStorage } from "multer";
import { AppRequest, AuthUser, CurrentUser, Public, RateLimit, Roles, SkipRateLimit } from "../common/decorators";
import { RedisService } from "../common/redis/redis.module";
import { OrderCoreModule } from "../orders/order-core.module";
import { GatewayRegistry } from "./gateway.registry";
import { PaymentsAdminService } from "./payments-admin.service";
import { PaymentsService } from "./payments.service";
import {
  ConfirmMockDto, PaymentListQuery, ProofListQuery, ProofUploadDto, RefundDto, RejectDto, ReviewDto, UpdateBankAccountDto, UpdateGatewayDto, WebhookLogQuery,
} from "./payments.dto";

const ORDER_TOKEN = { name: "x-order-token", required: false, description: "Guest order access token returned at checkout" } as const;

// ===================================================================== customer
@ApiTags("Payments")
@Public()
@Controller("payments")
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly registry: GatewayRegistry,
  ) {}

  /** Methods available at checkout (enabled + usable), with wallet prefixes for client-side validation. */
  @Get("methods")
  methods() {
    return this.registry.publicMethods();
  }

  @ApiHeader(ORDER_TOKEN)
  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.payments.viewForCustomer(id, u, token);
  }

  /** Upload the bank slip / screenshot (JPEG, PNG, WebP or PDF). Moves the payment to AWAITING_VERIFICATION. */
  @ApiHeader(ORDER_TOKEN)
  @Post(":id/proof")
  @RateLimit({ limit: 10, windowSeconds: 600, bucket: "proof-upload" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" }, senderName: { type: "string" }, senderBankRef: { type: "string" }, amountClaimed: { type: "string" }, transferredAt: { type: "string" }, note: { type: "string" } } } })
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 9 * 1024 * 1024, files: 1 } }))
  proof(
    @Param("id", ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @Body() body: ProofUploadDto,
    @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string,
  ) {
    return this.payments.submitProof(id, file, body, u, token);
  }

  /** MOCK mode only: enter the wallet transaction id after paying via QR. */
  @ApiHeader(ORDER_TOKEN)
  @Post(":id/confirm-mock")
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 300, bucket: "confirm-mock" })
  confirmMock(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ConfirmMockDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.payments.confirmMock(id, dto.transactionId, u, token);
  }

  /** "I've paid" — asks the gateway for the latest status. */
  @ApiHeader(ORDER_TOKEN)
  @Post(":id/refresh")
  @HttpCode(200)
  @RateLimit({ limit: 20, windowSeconds: 60, bucket: "payment-refresh" })
  refresh(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.payments.refreshForCustomer(id, u, token);
  }
}

// ===================================================================== webhooks (Mosan / T-Pay → us)
@ApiTags("Webhooks")
@Public()
@SkipRateLimit()
@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  private raw(req: AppRequest): string {
    if (!req.rawBody) throw new BadRequestException("Empty body");
    return req.rawBody.toString("utf8");
  }

  @Post("mosan")
  @HttpCode(200)
  async mosan(@Req() req: AppRequest) {
    await this.payments.handleWebhook("MOSAN", this.raw(req), req.headers, req.ip);
    return { received: true };
  }

  @Post("tpay")
  @HttpCode(200)
  async tpay(@Req() req: AppRequest) {
    await this.payments.handleWebhook("TPAY", this.raw(req), req.headers, req.ip);
    return { received: true };
  }
}

// ===================================================================== backoffice
const FINANCE = ["SUPER_ADMIN", "FINANCE_STAFF"] as const;

@ApiTags("Admin · Payments")
@ApiBearerAuth()
@Roles(...FINANCE, "STORE_MANAGER")
@Controller("admin/payments")
export class PaymentsAdminController {
  constructor(private readonly admin: PaymentsAdminService) {}

  @Get() list(@Query() q: PaymentListQuery) { return this.admin.list(q); }

  // --- BNCTL slip verification queue (declared before ":id" so the literal path wins)
  @Get("proofs") proofs(@Query() q: ProofListQuery) { return this.admin.listProofs(q); }
  @Get("proofs/:id") proof(@Param("id", ParseUUIDPipe) id: string) { return this.admin.getProof(id); }

  @Roles(...FINANCE) @Post("proofs/:id/approve") @HttpCode(200)
  approve(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ReviewDto, @CurrentUser() u: AuthUser) { return this.admin.reviewProof(id, "APPROVED", dto.note, u); }

  @Roles(...FINANCE) @Post("proofs/:id/reject") @HttpCode(200)
  reject(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RejectDto, @CurrentUser() u: AuthUser) { return this.admin.reviewProof(id, "REJECTED", dto.note, u); }

  @Get(":id") detail(@Param("id", ParseUUIDPipe) id: string) { return this.admin.detail(id); }

  @Roles(...FINANCE) @Post(":id/approve") @HttpCode(200)
  manualApprove(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ReviewDto, @CurrentUser() u: AuthUser) { return this.admin.manualDecision(id, "APPROVE", dto.note, u); }

  @Roles(...FINANCE) @Post(":id/reject") @HttpCode(200)
  manualReject(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RejectDto, @CurrentUser() u: AuthUser) { return this.admin.manualDecision(id, "REJECT", dto.note, u); }

  @Roles(...FINANCE) @Post(":id/refund")
  refund(@Param("id", ParseUUIDPipe) id: string, @Body() dto: RefundDto, @CurrentUser() u: AuthUser) { return this.admin.refund(id, dto, u); }
}

@ApiTags("Admin · Payments")
@ApiBearerAuth()
@Roles(...FINANCE)
@Controller("admin")
export class PaymentSettingsController {
  constructor(private readonly admin: PaymentsAdminService) {}

  @Get("webhook-logs") logs(@Query() q: WebhookLogQuery) { return this.admin.webhookLogs(q); }
  @Get("webhook-logs/:id") log(@Param("id", ParseUUIDPipe) id: string) { return this.admin.webhookLog(id); }

  @Get("payment-gateways") gateways() { return this.admin.gateways(); }
  @Roles("SUPER_ADMIN") @Patch("payment-gateways/:method")
  updateGateway(@Param("method") method: string, @Body() dto: UpdateGatewayDto, @CurrentUser() u: AuthUser) { return this.admin.updateGateway(method, dto, u); }

  @Get("bank-account") bank() { return this.admin.getBankAccount(); }
  @Put("bank-account") updateBank(@Body() dto: UpdateBankAccountDto, @CurrentUser() u: AuthUser) { return this.admin.updateBankAccount(dto, u); }
}

// ===================================================================== background jobs
@Injectable()
export class PaymentJobs {
  private readonly log = new Logger("PaymentJobs");
  constructor(
    private readonly payments: PaymentsService,
    private readonly redis: RedisService,
  ) {}

  /** Several API instances may run the cron: a Redis fixed-window counter lets only the first one proceed. */
  private async once(name: string, seconds: number): Promise<boolean> {
    const r = await this.redis.hit(`job:${name}`, seconds);
    return !r || r.count === 1;
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async reconcile() {
    if (!(await this.once("payments-reconcile", 50))) return;
    try {
      const [expired, polled] = [await this.payments.expireStalePayments(), await this.payments.pollOpenMobilePayments()];
      if (expired || polled) this.log.log(`expired=${expired} polled=${polled}`);
    } catch (e) {
      this.log.error(`reconcile failed: ${(e as Error).message}`);
    }
  }
}

@Module({
  imports: [OrderCoreModule, ScheduleModule.forRoot()],
  controllers: [PaymentsController, WebhooksController, PaymentsAdminController, PaymentSettingsController],
  providers: [PaymentsService, PaymentsAdminService, GatewayRegistry, PaymentJobs],
  exports: [PaymentsService, GatewayRegistry],
})
export class PaymentsModule {}
