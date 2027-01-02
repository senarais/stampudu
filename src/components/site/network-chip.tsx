// Bentuknya mengikuti "Chain Selector" dari GizmoLab UI (https://ui.gizmolab.io), dibuat ulang tanpa
// menyalin kode. Stampudu hanya memakai satu jaringan testnet, jadi ini penanda, bukan pilihan.
import { cn } from "@/lib/utils";

export function NetworkChip({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 text-[13px]",
        className,
      )}
      title="Stampudu hanya jalan di testnet. Tidak ada uang sungguhan."
    >
      <span className="grid size-5 place-items-center rounded-full bg-blue">
        <span className="size-2 rounded-[1px] bg-white" />
      </span>
      <span className="font-medium">Base Sepolia</span>
      <span className="text-ink-soft">testnet</span>
    </span>
  );
}
