// Mengikuti Kibo UI "Status" (MIT): https://www.kibo-ui.com/components/status
// Sumber: https://github.com/haydenbleasel/kibo/blob/main/packages/status/index.tsx
// Perubahan: status diganti jadi status pembayaran Stampudu (ditahan, dibatalkan, terkirim) dan warnanya ikut palet.
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type PaymentStatus = "held" | "cancelled" | "released";

const label: Record<PaymentStatus, string> = {
  held: "Ditahan",
  cancelled: "Dibatalkan",
  released: "Terkirim",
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
