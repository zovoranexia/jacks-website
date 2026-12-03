"use client";

import { Suspense } from "react";
import { OrdersList } from "@/components/orders/orders-list";

export default function OrdersPage() {
  return <Suspense><OrdersList /></Suspense>;
}
