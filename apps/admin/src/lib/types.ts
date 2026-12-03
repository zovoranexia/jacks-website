// API shapes used by the Dashboard / Orders / Payments screens (money is always a "12.50" string).

export interface Paged<T> {
  items: T[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

export interface Overview {
  range: { from: string; to: string; days: number; timezone: string; currency: string };
  totals: {
    revenue: string; orders: number; averageOrderValue: string; itemsSold: number; refunds: string; newCustomers: number;
    previous: { revenue: string; orders: number };
    change: { revenuePct: number | null; ordersPct: number | null };
  };
  today: { date: string; revenue: string; orders: number };
  revenueByDay: { date: string; revenue: string; orders: number }[];
  revenueByMonth: { month: string; revenue: string; orders: number }[];
  ordersByStatus: { status: string; count: number }[];
  paymentMethods: { method: string; payments: number; amount: string }[];
  fulfillment: { method: string; orders: number; revenue: string }[];
  topProducts: { productId: string; title: string; units: number; revenue: string }[];
}

export interface Queues {
  slipsAwaitingVerification: number;
  ordersToPack: number;
  readyForPickup: number;
  inTransit: number;
  awaitingPayment: number;
  needsRefund: number;
  webhookFailures24h: number;
  lowStockCount: number;
  lowStock: { id: string; sku: string; productTitle: string | null; available: number; lowStockThreshold: number }[];
}

export interface OrderRow {
  id: string; orderNumber: string; status: string; paymentStatus: string; paymentMethod: string | null; fulfillmentMethod: "PICKUP" | "DELIVERY";
  customerName: string; customerEmail: string; municipality: string | null; grandTotal: string; itemCount: number; placedAt: string; businessDate: string; needsRefund: boolean;
}

export interface OrderDetail {
  id: string; orderNumber: string; status: string; paymentStatus: string; paymentMethod: string | null; fulfillmentMethod: "PICKUP" | "DELIVERY";
  placedAt: string; businessDate: string; expiresAt: string | null; paidAt: string | null; cancelReason: string | null; needsRefund: boolean;
  contact: { name: string; email: string; phone: string };
  pickup: { store: { name: string; addressLine: string } | null; pickupCode: string | null; ready: boolean } | null;
  delivery: { municipality: { name: string } | null; recipientName: string | null; phone: string | null; addressLine: string | null; landmark: string | null; carrier: string | null; trackingNumber: string | null } | null;
  totals: { subtotal: string; discount: string; rewardDiscount: string; shipping: string; tax: string; grandTotal: string };
  discountCode: string | null;
  points: { earned: number; redeemed: number };
  customerNote: string | null; internalNote: string | null;
  customerAccount: { id: string; email: string; firstName: string; lastName: string } | null;
  items: { id: string; sku: string; title: string; variantLabel: string | null; imageUrl: string | null; unitPrice: string; quantity: number; lineTotal: string }[];
  timeline: { from: string | null; to: string; note: string | null; at: string; internal: boolean; actorId: string | null }[];
  payments: { id: string; method: string; mode: string; status: string; reference: string; amount: string; providerTransactionId: string | null; createdAt: string; paidAt: string | null; proofs: { id: string; status: string; createdAt: string }[] }[];
  nextStatuses: string[];
}

export interface ProofItem {
  id: string; status: "SUBMITTED" | "APPROVED" | "REJECTED"; createdAt: string; originalFilename: string; mimeType: string; sizeBytes: number;
  senderName: string | null; senderBankRef: string | null; amountClaimed: string | null; transferredAt: string | null; customerNote: string | null;
  url: string; urlExpiresInSeconds: number; reviewedAt: string | null; reviewNote: string | null; reviewedBy: string | null;
  payment: { id: string; reference: string; status: string; amount: string };
  order: { id: string; orderNumber: string; status: string; grandTotal: string; customerName: string; customerEmail: string; customerPhone: string; placedAt: string; itemCount: number };
  flags: { amountMismatch: boolean | null; slipReusedElsewhere: boolean };
}

export interface PaymentRow {
  id: string; reference: string; method: string; mode: string; status: string; amount: string; providerTransactionId: string | null; customerPhone: string | null;
  createdAt: string; paidAt: string | null; businessDate: string; failureReason: string | null; order: { orderNumber: string; customerName: string; status: string }; proofCount: number;
}

export interface PaymentDetail extends Omit<PaymentRow, "order" | "proofCount"> {
  order: { id: string; orderNumber: string; status: string; grandTotal: string; customerName: string; customerEmail: string };
  events: { id: string; fromStatus: string | null; toStatus: string; source: string; note: string | null; createdAt: string }[];
  refunds: { id: string; amount: string; reason: string | null; status: string; createdAt: string }[];
  proofs: { id: string; status: string; createdAt: string }[];
}

export interface WebhookRow {
  id: string; provider: string; externalEventId: string | null; paymentId: string | null; paymentReference: string | null; signatureValid: boolean;
  processingStatus: string; processingError: string | null; receivedAt: string; processedAt: string | null; ipAddress: string | null;
}

export interface Gateway {
  method: string; displayName: string; isEnabled: boolean; mode: string; envModeOverriddenByAdmin: boolean; credentialsConfigured: boolean; webhookUrl: string | null;
}
export interface BankAccount { bankCode: string; bankName: string; accountName: string; accountNumber: string; swiftCode: string | null; instructions: string | null }
