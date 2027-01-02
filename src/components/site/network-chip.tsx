// Its shape follows the "Chain Selector" from GizmoLab UI (https://ui.gizmolab.io), rebuilt without
// copying code. Stampudu uses only one testnet, so this is a marker, not a picker.
import { cn } from "@/lib/utils";

export function NetworkChip({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 text-[13px]",
        className,
      )}
      title="Stampudu only runs on a testnet. No real money."
    >
      <span className="grid size-5 place-items-center rounded-full bg-blue">
        <span className="size-2 rounded-[1px] bg-white" />
      </span>
      <span className="font-medium">Base Sepolia</span>
      <span className="text-ink-soft">testnet</span>
    </span>
  );
}
