"use client";

import { Check, CornerDownLeft } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Sky } from "@/components/landing/sky";

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-3">
      <span className="text-[#b4b4c2]">{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}

const STEPS: { title: string; body: string; p: number; art: ReactNode }[] = [
  {
    title: "Kamu pasang batasnya.",
    body: "Sambungkan MetaMask, lalu tentukan maksimal per pembayaran, total, dan lama tunggunya. Private key tidak pernah diminta.",
    p: 0.08,
    art: (
      <div className="lp-slip w-full max-w-[330px] px-6 py-4 text-[15px]">
        <Row k="Per pembayaran" v="50,00 USDC" />
        <Row k="Total" v="200,00 USDC" />
        <Row k="Masa tunggu" v="24 jam" />
        <p className="mt-2 flex items-center gap-2 border-t border-white/10 pb-1 pt-4 text-[14px] text-[#b4b4c2]">
          <Check size={16} className="text-[#9cb4e8]" /> Ditandatangani di MetaMask
        </p>
      </div>
    ),
  },
  {
    title: "Agent bayar sendiri.",
    body: "Lewat MCP, agent cukup memanggil satu alat: pay. Tidak ada jendela persetujuan yang membangunkan kamu tengah malam.",
    p: 0.32,
    art: (
      <div className="flex w-full max-w-[340px] flex-col gap-3 text-[15px]">
        <p className="lp-slip max-w-[85%] px-5 py-4 leading-snug">Kertas A4 dan tintanya habis, jadi aku pesan lagi ya.</p>
        <div className="lp-slip self-end px-5 py-4">
          <p className="font-mono text-[13px] text-[#9cb4e8]">pay</p>
          <p className="mt-1 tabular-nums">18,50 USDC ke toko alat tulis</p>
          <p className="mt-2 flex items-center gap-2 text-[14px] text-[#b4b4c2]">
            <CornerDownLeft size={14} /> Ditahan sampai besok
          </p>
        </div>
      </div>
    ),
  },
  {
    title: "Uangnya berhenti dulu.",
    body: "Smart contract menahannya selama masa tunggu. Kamu dapat notifikasi di aplikasi, penerimanya belum dapat apa-apa.",
    p: 0.6,
    art: (
      <div className="lp-slip flex items-center gap-5 py-5 pl-5 pr-7">
        <svg width="64" height="64" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(156,180,232,.2)" strokeWidth="5" />
          <circle cx="32" cy="32" r="28" fill="none" stroke="#9cb4e8" strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray="60 100" transform="rotate(-90 32 32)" />
        </svg>
        <div>
          <p className="text-[22px] font-[460] leading-tight tabular-nums">18,50 USDC</p>
          <p className="mt-1 text-[14px] text-[#b4b4c2]">Ditahan, 9 jam lagi</p>
        </div>
      </div>
    ),
  },
  {
    title: "Batalkan, atau biarkan.",
    body: "Dibatalkan, uangnya kembali ke dompet kamu. Dibiarkan, pembayarannya diteruskan otomatis begitu waktunya habis.",
    p: 0.96,
    art: (
      <div className="grid w-full max-w-[360px] gap-3 text-[15px]">
        <div className="lp-slip flex items-center justify-between gap-4 px-5 py-4">
          <span>Dibatalkan</span>
          <span className="text-[#b4b4c2]">kembali ke kamu</span>
        </div>
        <div className="lp-slip ml-6 flex items-center justify-between gap-4 px-5 py-4">
          <span>Dibiarkan</span>
          <span className="text-[#b4b4c2]">sampai ke toko</span>
        </div>
      </div>
    ),
  },
];

function Scene({ i, className }: { i: number; className?: string }) {
  return (
    <div className={`lp-scene ${className ?? ""}`} aria-hidden="true">
      <Sky p={STEPS[i].p} stars={46} />
      <div className="relative grid h-full place-items-center px-6 pb-20 pt-8">{STEPS[i].art}</div>
    </div>
  );
}

export function Steps() {
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    // Langkah aktif = langkah terakhir yang bagian atasnya sudah lewat garis tengah layar (tetap benar walau lompat jauh).
    const passed = new Set<number>([0]);
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          const i = Number((e.target as HTMLElement).dataset.i);
          if (e.isIntersecting || i === 0) passed.add(i);
          else passed.delete(i);
        });
        setActive(Math.max(...passed));
      },
      { rootMargin: "100000px 0px -50% 0px" },
    );
    list.current?.querySelectorAll("li").forEach((li) => io.observe(li));
    return () => io.disconnect();
  }, []);

  return (
    <section id="cara-kerja" className="lp-night scroll-mt-28">
      <div className="lp-wrap pb-16 pt-24 md:pt-32 lg:pb-8">
        <div className="grid gap-x-20 lg:grid-cols-[1fr_1.15fr]">
          <div>
          <h2 className="lp-h2 max-w-[20ch]">
            Sehari semalam buat berubah pikiran.{" "}
            <span className="text-[#9a9aae]">Agent tetap jalan, uangnya belum pergi.</span>
          </h2>
          <ol ref={list} className="mt-14 grid gap-16 lg:mt-0 lg:block lg:pb-24">
            {STEPS.map((s, i) => (
              <li key={s.title} data-i={i} data-active={active === i} className="lp-step">
                <p className="max-w-[36ch] text-[clamp(19px,1.8vw,22px)] font-[400] leading-[1.45] text-[#a9a9ba]">
                  <span className="text-ink">{s.title}</span> {s.body}
                </p>
                <Scene i={i} className="mt-6 h-[340px] lg:hidden" />
              </li>
            ))}
          </ol>
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-[calc(50vh-200px)] h-[500px]">
              {STEPS.map((s, i) => (
                <div key={s.title} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: active === i ? 1 : 0 }}>
                  <Scene i={i} className="h-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="lp-dawnband" aria-hidden="true" />
    </section>
  );
}
