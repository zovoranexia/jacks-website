// Shapes returned by the Jack's API (money is always a "12.50" string).

export interface Paged<T> {
  items: T[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

export interface AppConfig {
  app: { name: string };
  currency: "USD";
  timezone: "Asia/Dili";
  defaultLocale: string;
  languages: { code: string; englishName: string; nativeName: string; fontFamily: string | null }[];
  municipalities: Municipality[];
  paymentMethods: PaymentMethodInfo[];
  rewards: { pointsPerUsd: number; pointsPerUsdRedeemed: number; minRedeemPoints: number };
  pickupStore: StoreLocation | null;
}

export interface Municipality {
  id: string;
  code: string;
  name: string;
  delivery: { available: boolean; fee: string | null; freeShippingThreshold: string | null; estimatedDaysMin: number | null; estimatedDaysMax: number | null };
}

export type PaymentMethodCode = "BANK_TRANSFER_BNCTL" | "MOSAN" | "TPAY";
export interface PaymentMethodInfo {
  method: PaymentMethodCode;
  displayName: string;
  enabled: boolean;
  sandbox: boolean;
  mock: boolean;
  requiresPhone: boolean;
  phonePrefixes: string[];
}

export interface StoreLocation {
  id: string;
  code: string;
  name: string;
  addressLine: string;
  municipality: { code: string; name: string };
  latitude: string | null;
  longitude: string | null;
  phone: string | null;
  email: string | null;
  mapUrl: string | null;
  imageUrl: string | null;
  isPickupPoint: boolean;
  description: string | null;
  pickupNotes: string | null;
  hours: { dayOfWeek: number; opensAt: string | null; closesAt: string | null; isClosed: boolean }[];
  isOpenNow: boolean;
}

export interface HomeContent {
  announcements: { id: string; text: string; linkUrl: string | null }[];
  heroBanners: {
    id: string;
    imageUrl: string;
    mobileImageUrl: string | null;
    headline: string;
    subtitle: string | null;
    imageAlt: string | null;
    primaryCta: { label: string; url: string } | null;
    secondaryCta: { label: string; url: string } | null;
  }[];
  featuredCategories: { id: string; slug: string; name: string; imageUrl: string | null }[];
}

export interface CategoryNode {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  isFeatured: boolean;
  children: CategoryNode[];
}

export interface ProductCard {
  id: string;
  slug: string;
  title: string;
  shortDescription: string | null;
  brand: { slug: string; name: string } | null;
  minPrice: string;
  maxPrice: string;
  compareAtPrice: string | null;
  image: string | null;
  hoverImage: string | null;
  colors: { code: string; hex: string | null; label: string }[];
  isFeatured: boolean;
  inStock: boolean;
}

export interface Facets {
  brands: { slug: string; name: string; count: number }[];
  sizes: { code: string; hex: string | null; label: string }[];
  colors: { code: string; hex: string | null; label: string }[];
  priceRange: { min: string; max: string };
}

export interface VariantAttr {
  code: string;
  label: string;
  hex: string | null;
}

export interface ProductVariant {
  id: string;
  sku: string;
  attributes: Record<string, VariantAttr>;
  price: string;
  compareAtPrice: string | null;
  effectivePrice: string;
  flashSale: { endsAt: string; salePrice: string } | null;
  available: number;
  inStock: boolean;
  lowStock: boolean;
}

export interface ProductDetail {
  id: string;
  slug: string;
  styleCode: string | null;
  title: string;
  shortDescription: string | null;
  description: string | null;
  seo: { title: string; description: string | null };
  brand: { slug: string; name: string; logoUrl: string | null } | null;
  minPrice: string;
  maxPrice: string;
  categories: { slug: string; name: string; isPrimary: boolean }[];
  images: { id: string; url: string; alt: string | null; variantId: string | null }[];
  options: { code: string; name: string; type: string; values: VariantAttr[] }[];
  variants: ProductVariant[];
}

export type LineIssue = "UNAVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK";

export interface PricedLine {
  variantId: string;
  productId: string;
  productSlug: string;
  sku: string;
  title: string;
  variantLabel: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: string;
  compareAtPrice: string | null;
  lineTotal: string;
  onFlashSale: boolean;
  flashSaleEndsAt: string | null;
  available: number;
  issue: LineIssue | null;
}

export interface Quote {
  lines: PricedLine[];
  issues: { variantId: string; sku: string; issue: LineIssue; available: number }[];
  subtotal: string;
  discount: { code: string; type: string; amount: string } | null;
  rewards: { pointsRedeemed: number; discount: string };
  shipping: { fee: string; free: boolean; reason: "PICKUP" | "THRESHOLD" | "CODE" | null };
  tax: string;
  grandTotal: string;
  pointsToEarn: number;
}

export interface CartView extends Quote {
  cartToken?: string;
  itemCount: number;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: string;
  preferredLocale: string;
  emailVerified: boolean;
}

export interface AuthResult {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export type OrderStatus = "PENDING" | "PAID" | "PACKING" | "READY_FOR_PICKUP" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type PaymentStatus = "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "FAILED" | "REJECTED" | "EXPIRED" | "CANCELLED" | "REFUNDED" | "PARTIALLY_REFUNDED";

export interface OrderView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethodCode | null;
  fulfillmentMethod: "PICKUP" | "DELIVERY";
  placedAt: string;
  businessDate: string;
  expiresAt: string | null;
  paidAt: string | null;
  contact: { name: string; email: string; phone: string };
  pickup: { store: { code: string; name: string; addressLine: string } | null; pickupCode: string | null; ready: boolean } | null;
  delivery: { municipality: { code: string; name: string } | null; recipientName: string | null; phone: string | null; addressLine: string | null; landmark: string | null; carrier: string | null; trackingNumber: string | null } | null;
  totals: { subtotal: string; discount: string; rewardDiscount: string; shipping: string; tax: string; grandTotal: string; currency: "USD" };
  discountCode: string | null;
  points: { earned: number; redeemed: number };
  items: { id: string; productId: string; variantId: string; sku: string; title: string; variantLabel: string | null; imageUrl: string | null; unitPrice: string; quantity: number; lineTotal: string }[];
  timeline: { from: OrderStatus | null; to: OrderStatus; note: string | null; at: string }[];
  payments: { id: string; method: PaymentMethodCode; status: PaymentStatus; reference: string; amount: string; createdAt: string }[];
  canCancel: boolean;
  canPay: boolean;
  cancelReason: string | null;
}

export type PaymentInstructions =
  | {
      type: "BANK_TRANSFER";
      bankName: string;
      accountName: string;
      accountNumber: string;
      swiftCode: string | null;
      instructions: string | null;
      reference: string;
      amount: string;
      currency: "USD";
      canUploadProof: boolean;
    }
  | {
      type: "MOBILE_MONEY";
      provider: "MOSAN" | "TPAY";
      phone: string | null;
      mock: boolean;
      checkoutUrl: string | null;
      qrDataUrl: string | null;
      canConfirmManually: boolean;
      autoApprove: boolean;
    };

export interface PaymentView {
  id: string;
  orderNumber: string;
  method: PaymentMethodCode;
  status: PaymentStatus;
  amount: string;
  reference: string;
  expiresAt: string | null;
  paidAt: string | null;
  failureReason: string | null;
  instructions: PaymentInstructions;
  proofs?: { id: string; status: "SUBMITTED" | "APPROVED" | "REJECTED"; createdAt: string; reviewNote: string | null }[];
}

export interface OrderResponse {
  order: OrderView;
  payment: PaymentView | null;
  orderToken?: string;
}

export interface RewardsSummary {
  memberNumber: string;
  pointsBalance: number;
  lifetimePoints: number;
  redeemableValueUsd: string;
  tier: { code: string; name: string; minLifetimePoints: number; earnMultiplier: string } | null;
  nextTier: { code: string; name: string; minLifetimePoints: number; earnMultiplier: string; pointsToGo: number } | null;
  rules: { pointsPerUsd: number; pointsPerUsdRedeemed: number; minRedeemPoints: number };
}

export interface RewardTierInfo {
  code: string;
  name: string;
  description: string | null;
  minLifetimePoints: number;
  earnMultiplier: string;
}

export interface Address {
  id: string;
  label: string | null;
  recipientName: string;
  phone: string;
  municipalityId: string;
  municipality: { code: string; name: string };
  addressLine: string;
  landmark: string | null;
  isDefault: boolean;
}
