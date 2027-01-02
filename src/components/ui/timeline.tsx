// Mengikuti bentuk Aceternity UI "Timeline": https://ui.aceternity.com/components/timeline
// Situs Aceternity tidak bisa dibuka dari server ini dan kodenya tidak ada di repo publik, jadi dibuat ulang mengikuti
// bentuknya: judul tiap bagian menempel (sticky) di kiri dengan titik, garis tegak di sampingnya, dan garis warna yang
// ikut memanjang saat halaman digulir. Diwarnai ke palet Stampudu dan jaraknya dirapatkan untuk daftar riwayat.
"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "motion/react";

export type TimelineEntry = { key: string; title: React.ReactNode; content: React.ReactNode };

export function Timeline({ data, label }: { data: TimelineEntry[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const measure = () => setHeight(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { scrollYProgress } = useScroll({ target: containerRef, offset: ["start 30%", "end 70%"] });
  const heightTransform = useTransform(scrollYProgress, [0, 1], [0, height]);
  const opacityTransform = useTransform(scrollYProgress, [0, 0.1], [0, 1]);

  return (
    <div ref={containerRef} className="w-full">
      <div ref={ref} className="relative" role="list" aria-label={label}>
        {data.map((item) => (
          <section key={item.key} role="listitem" className="flex justify-start pt-6 first:pt-0 md:gap-8">
            <div className="sticky top-24 z-10 flex max-w-[11rem] flex-col self-start md:w-full">
              <div className="absolute left-0 flex size-8 items-center justify-center rounded-full bg-paper">
                <div className="size-3 rounded-full border border-line bg-surface" />
              </div>
              <h2 className="hidden pl-12 font-wide text-lg font-bold text-ink md:block">{item.title}</h2>
            </div>
            <div className="relative w-full min-w-0 pl-12 md:pl-0">
              <h2 className="mb-3 font-wide text-lg font-bold text-ink md:hidden">{item.title}</h2>
              {item.content}
            </div>
          </section>
        ))}
        <div
          style={{ height: height + "px" }}
          className="absolute top-0 left-[15px] w-[2px] overflow-hidden bg-[linear-gradient(to_bottom,var(--tw-gradient-stops))] from-transparent from-[0%] via-line to-transparent to-[99%] [mask-image:linear-gradient(to_bottom,transparent_0%,black_10%,black_90%,transparent_100%)]"
          aria-hidden="true"
        >
          <motion.div
            style={{ height: heightTransform, opacity: opacityTransform }}
            className="absolute inset-x-0 top-0 w-[2px] rounded-full bg-gradient-to-t from-blue from-[0%] via-blue/60 via-[10%] to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
