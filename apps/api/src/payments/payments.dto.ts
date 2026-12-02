import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from "class-validator";
import { PageQuery } from "../common/helpers";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class RetryPaymentDto {
  @IsIn(["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"]) method: string;
  /** Wallet number for Mosan / T-Pay, e.g. +670 7712 3456 */
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
}

export class ProofUploadDto {
  @IsOptional() @IsString() @MaxLength(120) senderName?: string;
  @IsOptional() @IsString() @MaxLength(120) senderBankRef?: string;
  @IsOptional() @IsString() amountClaimed?: string;
  /** ISO date-time the transfer was made */
  @IsOptional() @IsString() transferredAt?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ConfirmMockDto {
  @IsString() @MinLength(4) @MaxLength(64) transactionId: string;
}

export class ReviewDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class RejectDto {
  @IsString() @MinLength(3) @MaxLength(500) note: string;
}

export class RefundDto {
  @Matches(MONEY, { message: "amount must be a USD amount" }) amount: string;
  @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class PaymentListQuery extends PageQuery {
  @IsOptional() @IsIn(["PENDING", "AWAITING_VERIFICATION", "PAID", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"]) status?: string;
  @IsOptional() @IsIn(["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"]) method?: string;
  @IsOptional() @IsString() @MaxLength(60) q?: string;
  /** Dili calendar date YYYY-MM-DD */
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class ProofListQuery extends PageQuery {
  @IsOptional() @IsIn(["SUBMITTED", "APPROVED", "REJECTED"]) status?: string = "SUBMITTED";
}

export class WebhookLogQuery extends PageQuery {
  @IsOptional() @IsIn(["MOSAN", "TPAY"]) provider?: string;
  @IsOptional() @IsIn(["RECEIVED", "PROCESSED", "IGNORED", "FAILED"]) status?: string;
  @IsOptional() @IsUUID() paymentId?: string;
  @IsOptional() @Transform(({ value }) => value === "true" || value === true ? true : value === "false" || value === false ? false : undefined) @IsBoolean() signatureValid?: boolean;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class UpdateGatewayDto {
  @IsOptional() @IsIn(["MANUAL", "MOCK", "SANDBOX", "LIVE"]) mode?: string;
  @IsOptional() @IsBoolean() isEnabled?: boolean;
  @IsOptional() @IsString() @MaxLength(80) displayName?: string;
  /** NON-secret settings only (secrets live in environment variables). */
  @IsOptional() @IsObject() config?: Record<string, unknown>;
}

export class UpdateBankAccountDto {
  @IsString() @MinLength(2) @MaxLength(120) bankName: string;
  @IsString() @MinLength(2) @MaxLength(120) accountName: string;
  @IsString() @Matches(/^[0-9A-Za-z -]{4,40}$/) accountNumber: string;
  @IsOptional() @IsString() @MaxLength(20) swiftCode?: string;
  @IsOptional() @IsString() @MaxLength(500) instructions?: string;
}
