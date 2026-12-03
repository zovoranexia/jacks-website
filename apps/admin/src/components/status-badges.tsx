import { Badge } from "@/components/ui/data";
import { METHOD_LABEL, ORDER_STATUS_TONE, PAYMENT_STATUS_TONE, titleCase } from "@/lib/format";

const ORDER_LABEL: Record<string, string> = { READY_FOR_PICKUP: "Ready for pickup", PENDING: "Awaiting payment" };
const PAY_LABEL: Record<string, string> = { AWAITING_VERIFICATION: "Needs verification", PENDING: "Unpaid" };

export const OrderStatusBadge = ({ status }: { status: string }) => <Badge tone={ORDER_STATUS_TONE[status]}>{ORDER_LABEL[status] ?? titleCase(status)}</Badge>;
export const PaymentStatusBadge = ({ status }: { status: string }) => <Badge tone={PAYMENT_STATUS_TONE[status]}>{PAY_LABEL[status] ?? titleCase(status)}</Badge>;
export const MethodLabel = ({ method }: { method: string | null }) => <>{method ? (METHOD_LABEL[method] ?? method) : "—"}</>;
