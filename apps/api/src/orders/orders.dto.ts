import { Type } from "class-transformer";
import {
  ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";
import { ORDER_STATUSES } from "@jackstl/shared";
import { PageQuery } from "../common/helpers";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class OrderLineDto {
  @IsUUID() variantId: string;
  @IsInt() @Min(1) @Max(20) quantity: number;
}

export class ContactDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MinLength(7) @MaxLength(32) phone: string;
}

export class FulfillmentDto {
  @IsIn(["PICKUP", "DELIVERY"]) method: "PICKUP" | "DELIVERY";
  /** PICKUP: defaults to Timor Plaza */
  @IsOptional() @IsUUID() storeLocationId?: string;
  /** DELIVERY: either a saved address… */
  @IsOptional() @IsUUID() addressId?: string;
  /** …or the fields below */
  @IsOptional() @IsUUID() municipalityId?: string;
  @IsOptional() @IsString() @MaxLength(120) recipientName?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsString() @MaxLength(300) addressLine?: string;
  @IsOptional() @IsString() @MaxLength(200) landmark?: string;
}

export class PaymentChoiceDto {
  @IsIn(["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"]) method: "BANK_TRANSFER_BNCTL" | "MOSAN" | "TPAY";
  /** Wallet number for Mosan (+670 75/76…) or T-Pay (+670 77/78…) */
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
}

export class QuoteDto {
  /** Omit to price the current cart */
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => OrderLineDto) items?: OrderLineDto[];
  @IsOptional() @ValidateNested() @Type(() => FulfillmentDto) fulfillment?: FulfillmentDto;
  @IsOptional() @IsString() @MaxLength(40) discountCode?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) redeemPoints?: number;
}

export class CheckoutDto extends QuoteDto {
  /** Required for guests; signed-in customers default to their profile */
  @IsOptional() @ValidateNested() @Type(() => ContactDto) contact?: ContactDto;
  @ValidateNested() @Type(() => FulfillmentDto) override fulfillment: FulfillmentDto;
  @ValidateNested() @Type(() => PaymentChoiceDto) payment: PaymentChoiceDto;
  @IsOptional() @IsString() @MaxLength(500) customerNote?: string;
}

export class TrackOrderDto {
  @IsString() @Matches(/^[A-Z0-9-]{8,40}$/i) orderNumber: string;
  @IsEmail() email: string;
}

export class CancelOrderDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class MyOrdersQuery extends PageQuery {}

// ---------------------------------------------------------------- admin
export class AdminOrderListQuery extends PageQuery {
  @IsOptional() @IsIn([...ORDER_STATUSES]) status?: string;
  @IsOptional() @IsIn(["PENDING", "AWAITING_VERIFICATION", "PAID", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"]) paymentStatus?: string;
  @IsOptional() @IsIn(["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"]) paymentMethod?: string;
  @IsOptional() @IsIn(["PICKUP", "DELIVERY"]) fulfillment?: string;
  /** Dili calendar dates (YYYY-MM-DD), inclusive */
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
}

export class UpdateOrderStatusDto {
  @IsIn([...ORDER_STATUSES]) status: (typeof ORDER_STATUSES)[number];
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() @MaxLength(80) carrier?: string;
  @IsOptional() @IsString() @MaxLength(120) trackingNumber?: string;
}

export class UpdateOrderNoteDto {
  @IsString() @MaxLength(2000) internalNote: string;
}
