"use client";

import { animate } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Sky } from "@/components/landing/sky";
import { formatUsdc } from "@/lib/format";
import { useNow } from "@/lib/use-now";

type Status = "held" | "cancelled" | "released";

const DAY = 24 * 60 * 60;
const START = 0.62;
const AMOUNT = formatUsdc(BigInt(18_500_000));

const clock = (total: number) => {
  const s = Math.max(0, Math.floor(total));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};
const words = (s: number) => {
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h} jam lagi` : `${Math.max(1, Math.ceil(s / 60))} menit lagi`;
};

const TITLE = "Tombol undo untuk pembayaran AI agent.".split(" ");

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const [p, setP] = useState(START);
  const [status, setStatus] = useState<Status>("held");
  const [since, setSince] = useState<number | null>(null);
  const motion = useRef<{ stop: () => void } | null>(null);
  const now = useNow();

  const paint = useCallback((v: number) => root.current?.style.setProperty("--p", v.toFixed(4)), []);

  /** Gerakkan matahari dari posisi sekarang ke `to`. Langsung lompat kalau pengunjung minta gerak dikurangi. */
  const glide = useCallback(
    (from: number, to: number, duration = 1.1) => {
      motion.current?.stop();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return paint(to);
      motion.current = animate(from, to, { duration, ease: [0.3, 0.1, 0.2, 1], onUpdate: paint });
    },
    [paint],
  );

  useEffect(() => {
    setSince(Date.now());
    glide(0.04, START, 2.2);
    return () => motion.current?.stop();
  }, [glide]);

  const left = (1 - p) * DAY - (now !== null && since !== null ? Math.max(0, now - since) / 1000 : 0);

  const seek = (v: number) => {
    motion.current?.stop();
    setP(v);
    setSince(Date.now());
    paint(v);
    if (v >= 1) setStatus("released");
  };
  const cancel = () => {
    setStatus("cancelled");
    glide(p, 0);
  };
  const again = () => {
    glide(status === "released" ? 1 : 0, START);
    setP(START);
    setSince(Date.now());
    setStatus("held");
  };

  return (
    <section ref={root} className="lp-night lp-hero" style={{ "--p": START } as CSSProperties}>
      <input
        type="range"
        className="lp-drag"
        min={0}
        max={1000}
        step={5}
        value={Math.round(p * 1000)}
        disabled={status !== "held"}
        onChange={(e) => seek(Number(e.target.value) / 1000)}
        aria-label="Majukan waktu tunggu pembayaran contoh"
        aria-valuetext={status === "held" ? `Diteruskan ${words(left)}` : status === "released" ? "Sudah diteruskan" : "Dibatalkan"}
      />
      <Sky status={status} />

      <div className="lp-wrap relative flex h-[var(--horizon)] flex-col items-center pt-10 text-center md:pt-14">
        <h1 className="lp-display max-w-[17ch]">
          {TITLE.map((w, i) => (
            <span key={i}>
              <span className="lp-word" style={{ "--i": i } as CSSProperties}>{w}</span>
              {i < TITLE.length - 1 ? " " : ""}
            </span>
          ))}
        </h1>
        <p className="lp-lead mt-5 max-w-[54ch] !text-[#d5d6e6]">
          Agent kamu bayar sendiri lewat MCP. Uangnya ditahan dulu, jadi masih bisa kamu tarik sebelum diteruskan.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2 sm:gap-3">
          <Link href="/app?mode=contoh" className="lp-pill lp-pill-solid">Coba mode contoh</Link>
          <Link href="/#cara-kerja" className="lp-pill">Lihat cara kerja</Link>
        </div>
      </div>

      <div className="relative flex flex-col items-center px-5 pb-6 pt-24 text-center md:pt-[76px]" data-testid="stamp" data-status={status}>
        <div className="lp-ends lp-small">
          <span>Agent membayar</span>
          <span>Toko menerima</span>
        </div>

        <div key={status} className="lp-swap flex min-h-[236px] flex-col items-center md:min-h-[250px]">
          <p className="text-[clamp(40px,4.6vw,56px)] font-[460] leading-none tracking-[-0.02em] tabular-nums">
            {AMOUNT} <span className="text-[0.5em] tracking-normal text-ink-soft">USDC</span>
          </p>
          {status === "held" && (
            <>
              <p className="mt-4 text-ink-soft">Agen Belanja membayar toko alat tulis untuk kertas A4 dan tinta (contoh)</p>
              <div className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
                <p className="text-left">
                  Ditahan{" "}
                  <span className="tabular-nums text-ink" data-testid="countdown">
                    {now === null ? "sampai besok" : `${clock(left)} lagi`}
                  </span>
                </p>
                <button type="button" className="lp-pill" onClick={cancel} data-testid="cancel-button">
                  Batalkan pembayaran
                </button>
              </div>
              <p className="lp-small mt-6 text-ink-soft">Geser matahari di atas buat majukan waktunya.</p>
            </>
          )}
          {status === "cancelled" && (
            <>
              <p className="mt-4 max-w-[44ch] text-ink-soft">
                <span className="text-ink">Dibatalkan.</span> Uangnya kembali ke dompet kamu, toko belum menerima apa-apa.
              </p>
              <button type="button" className="lp-pill mt-6" onClick={again}>Ulangi contoh</button>
            </>
          )}
          {status === "released" && (
            <>
              <p className="mt-4 max-w-[44ch] text-ink-soft">
                <span className="text-ink">Diteruskan.</span> Masa tunggu habis dan tidak dibatalkan, jadi uangnya otomatis
                sampai ke toko.
              </p>
              <button type="button" className="lp-pill mt-6" onClick={again}>Ulangi contoh</button>
            </>
          )}
        </div>
        <p className="sr-only" role="status">
          {status === "cancelled" ? "Pembayaran contoh dibatalkan" : status === "released" ? "Pembayaran contoh diteruskan" : ""}
        </p>
      </div>
    </section>
  );
}
