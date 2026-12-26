"use client";

// Bentuknya mengikuti Aceternity UI "Timeline" (https://ui.aceternity.com/components/timeline):
// judul tiap langkah menempel di kiri saat digulir dan garis vertikal terisi sesuai posisi gulir.
// Kodenya dibuat ulang di sini karena situsnya tidak bisa diakses dari server kerja.
import { motion, useScroll, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";

export type TimelineEntry = { title: string; content: ReactNode };

export function Timeline({ data }: { data: TimelineEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 70%", "end 60%"] });
  const height = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);

  return (
    <div ref={ref} className="relative">
      <div className="absolute bottom-0 left-[15px] top-0 w-[2px] bg-line md:left-[203px]" aria-hidden="true">
        <motion.div style={{ height }} className="w-full bg-blue" />
      </div>
      <ol className="space-y-14 md:space-y-24">
        {data.map((item, i) => (
          <li key={item.title} className="relative grid gap-3 pl-12 md:grid-cols-[180px_1fr] md:gap-12 md:pl-0">
            <div className="md:sticky md:top-32 md:self-start">
              <span className="absolute left-0 top-0 grid size-8 place-items-center rounded-full border-2 border-blue bg-paper text-sm font-semibold text-blue md:left-[188px]">
                {i + 1}
              </span>
              <h3 className="font-wide text-xl font-bold md:pr-6 md:text-right">{item.title}</h3>
            </div>
            <div className="md:pl-12">{item.content}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}
