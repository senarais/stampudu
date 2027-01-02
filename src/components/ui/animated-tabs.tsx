// Mengikuti bentuk Aceternity UI "Tabs": https://ui.aceternity.com/components/tabs
// Situs Aceternity tidak bisa dibuka dari server ini dan kodenya tidak ada di repo publik, jadi dibuat ulang mengikuti
// bentuknya: deretan tombol bulat, latar pil yang meluncur ke tombol aktif (motion layoutId). Diwarnai ke palet Stampudu.
"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export type TabItem<T extends string> = { value: T; label: string; count?: number };

export function AnimatedTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
  layoutId = "animated-tabs",
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Nama grup untuk pembaca layar. */
  label: string;
  className?: string;
  layoutId?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("-mx-1 flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(t.value)}
            className={cn(
              "relative shrink-0 rounded-full px-2.5 py-1.5 text-sm transition-colors sm:px-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue",
              active ? "text-white" : "text-ink-soft hover:text-ink",
            )}
            data-testid={`tab-${t.value}`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
                className="absolute inset-0 rounded-full bg-blue"
                aria-hidden="true"
              />
            )}
            <span className="relative flex items-center gap-1.5 whitespace-nowrap">
              {t.label}
              {t.count !== undefined && (
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-white/20" : "bg-surface")}>{t.count}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
