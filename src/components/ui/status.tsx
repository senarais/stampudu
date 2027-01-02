// Follows Kibo UI "Status" (MIT): https://www.kibo-ui.com/components/status
// Source: https://github.com/haydenbleasel/kibo/blob/main/packages/status/index.tsx
// Changes: the statuses are Stampudu payment statuses (held, cancelled, sent) and the colors follow the palette.
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type PaymentStatus = "held" | "cancelled" | "released";

const label: Record<PaymentStatus, string> = {
  held: "Held",
  cancelled: "Cancelled",
  released: "Sent",
};

export type StatusProps = HTMLAttributes<HTMLSpanElement> & { status: PaymentStatus };

export const Status = ({ className, status, children, ...props }: StatusProps) => (
  <span
    className={cn(
      "group inline-flex h-6 items-center gap-2 rounded-full px-2.5 text-xs font-medium",
      status,
      status === "held" && "bg-blue-soft text-blue",
      status === "cancelled" && "bg-red-soft text-red",
      status === "released" && "bg-green-soft text-green",
      className,
    )}
    {...props}
  >
    <StatusIndicator />
    {children ?? label[status]}
  </span>
);

export const StatusIndicator = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn("relative flex size-2", className)} {...props}>
    <span className="absolute inline-flex size-full rounded-full bg-current opacity-60 group-[.held]:animate-ping" />
    <span className="relative inline-flex size-2 rounded-full bg-current" />
  </span>
);
