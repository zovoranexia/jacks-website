export const ORDER_STATUSES = [
  "PENDING",
  "PAID",
  "PACKING",
  "READY_FOR_PICKUP",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatusValue = (typeof ORDER_STATUSES)[number];
export type FulfillmentValue = "PICKUP" | "DELIVERY";

const BASE: Record<OrderStatusValue, OrderStatusValue[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["PACKING", "CANCELLED"],
  PACKING: ["READY_FOR_PICKUP", "SHIPPED", "CANCELLED"],
  READY_FOR_PICKUP: ["DELIVERED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/** Allowed next statuses for an order, honouring pickup vs delivery. */
export function nextOrderStatuses(from: OrderStatusValue, method: FulfillmentValue): OrderStatusValue[] {
  return BASE[from].filter((to) => {
    if (to === "READY_FOR_PICKUP") return method === "PICKUP";
    if (to === "SHIPPED") return method === "DELIVERY";
    return true;
  });
}

export function canTransitionOrder(from: OrderStatusValue, to: OrderStatusValue, method: FulfillmentValue): boolean {
  return nextOrderStatuses(from, method).includes(to);
}
