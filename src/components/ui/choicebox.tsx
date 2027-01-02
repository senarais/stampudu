// Diambil dari Kibo UI "Choicebox" (MIT, shadcnblocks): https://www.kibo-ui.com/components/choicebox
// Sumber: https://github.com/haydenbleasel/kibo/blob/main/packages/choicebox/index.tsx
// Perubahan: komponen shadcn RadioGroup dan Field diganti Radix Radio Group langsung, warna ikut palet Stampudu.
"use client";

import * as RadioGroup from "@radix-ui/react-radio-group";
import { type ComponentProps, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ChoiceboxProps = ComponentProps<typeof RadioGroup.Root>;

export const Choicebox = ({ className, ...props }: ChoiceboxProps) => (
  <RadioGroup.Root className={cn("grid w-full gap-2", className)} {...props} />
);

export type ChoiceboxItemProps = ComponentProps<typeof RadioGroup.Item> & {
  /** Kelas tambahan untuk lingkaran penanda, misalnya untuk menyembunyikannya di layar sempit. */
  indicatorClassName?: string;
};

/** Satu pilihan berbentuk kartu. Seluruh kartu bisa diklik, lingkaran di kanan menandai yang terpilih. */
export const ChoiceboxItem = ({ className, children, indicatorClassName, ...props }: ChoiceboxItemProps) => (
  <RadioGroup.Item
    className={cn(
      "group flex w-full cursor-pointer items-start gap-3 rounded-[var(--radius-btn)] border border-line bg-surface p-3 text-left transition-colors",
      "hover:border-blue/60 focus-visible:outline-2 focus-visible:outline-blue",
      "data-[state=checked]:border-blue data-[state=checked]:bg-blue-soft",
      className,
    )}
    {...props}
  >
    {children}
    <ChoiceboxIndicator className={indicatorClassName} />
  </RadioGroup.Item>
);

export const ChoiceboxItemHeader = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", className)} {...props} />
);

export const ChoiceboxItemTitle = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn("text-sm font-medium leading-snug", className)} {...props} />
);

export const ChoiceboxItemDescription = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn("text-xs text-ink-soft", className)} {...props} />
);

const ChoiceboxIndicator = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-line group-data-[state=checked]:border-blue",
      className,
    )}
  >
    <RadioGroup.Indicator className="size-2 rounded-full bg-blue" />
  </span>
);
