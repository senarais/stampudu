"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { demoFeed, DEMO_WALLET } from "@/lib/demo-data";
import { formatUsdc, shortAddress } from "@/lib/format";
import { DELAY_OPTIONS } from "@/lib/mandate";

/** Contoh jadwal: pembayaran hari Senin pukul 09.00. */
const ARRIVAL: Record<number, string> = {
  60: "Senin 09.01",
  3600: "Senin 10.00",
  21600: "Senin 15.00",
  86400: "Selasa 09.00",
  259200: "Kamis 09.00",
  604800: "Senin depan 09.00",
};

const LIMIT = BigInt(50_000_000);
const TRIES = [BigInt(4_200_000), BigInt(18_500_000), BigInt(75_000_000)];
const HISTORY = ["Ditahan", "Ditahan", "Diteruskan", "Dibatalkan"];

function WaitCard() {
  const [sec, setSec] = useState<number>(86400);
  const at = DELAY_OPTIONS.findIndex((o) => o.seconds === sec);
  const pos = 16 + at * 16.8;
  return (
    <div className="lp-card lg:col-span-7">
      <h3 className="lp-h3">Lama tunggunya kamu yang pilih.</h3>
      <p className="mt-2 max-w-[46ch] text-ink-soft">Sebentar untuk belanja kecil, panjang untuk tagihan besar. Bawaannya 24 jam.</p>
      <div className="mt-8 flex flex-wrap gap-1" role="radiogroup" aria-label="Masa tunggu">
        {DELAY_OPTIONS.map((o) => (
          <button key={o.seconds} type="button" role="radio" aria-checked={o.seconds === sec} className="lp-choice" onClick={() => setSec(o.seconds)}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="mt-auto pt-12">
        <p className="text-ink-soft">Bayar Senin 09.00, diteruskan</p>
        <p key={sec} className="lp-swap mb-8 mt-1 text-[clamp(32px,4vw,52px)] font-[460] leading-[1.15] tracking-[-0.015em] tabular-nums" aria-live="polite">{ARRIVAL[sec]}</p>
        <div className="relative mb-2 h-[3px] rounded-full bg-[var(--pill-hover)]">
          <div className="absolute inset-y-0 left-0 rounded-full bg-blue transition-[width] duration-500" style={{ width: `${pos}%` }} />
          <div className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue transition-[left] duration-500" style={{ left: `${pos}%` }} />
        </div>
      </div>
    </div>
  );
}

function KeyCard() {
  return (
    <div className="lp-card lp-night relative overflow-hidden !bg-[var(--night)] lg:col-span-5 dark:!bg-[var(--night-raised)]">
      <h3 className="lp-h3">Private key diam di MetaMask.</h3>
      <p className="mt-2 max-w-[36ch] text-ink-soft">Tidak ada dompet baru dan tidak ada kunci yang dititipkan. Stampudu cuma tahu alamat kamu.</p>
      <div className="relative mt-10 grid h-[240px] place-items-center" aria-hidden="true">
        {[300, 220, 148].map((d, i) => (
          <span key={d} className="absolute rounded-full" style={{ width: d, height: d, background: `rgba(104,120,240,${0.07 + i * 0.06})` }} />
        ))}
        <span className="relative grid size-[88px] place-items-center rounded-full bg-[#5266eb] text-white">
          <KeyRound size={34} strokeWidth={1.5} />
        </span>
        <span className="lp-small absolute bottom-1 rounded-full bg-[#171721] px-4 py-2 font-mono text-[13px] text-[#c3c3cc]">{shortAddress(DEMO_WALLET)}</span>
      </div>
    </div>
  );
}

function LimitCard() {
  const [amount, setAmount] = useState(TRIES[2]);
  const over = amount > LIMIT;
  return (
    <div className="lp-card lg:col-span-5">
      <h3 className="lp-h3">Lewat batas, kontraknya menolak.</h3>
      <p className="mt-2 max-w-[38ch] text-ink-soft">Batas dijaga smart contract, bukan janji si agent. Coba suruh bayar segini:</p>
      <div className="mt-6 flex flex-wrap gap-1" role="radiogroup" aria-label="Nominal percobaan">
        {TRIES.map((t) => (
          <button key={String(t)} type="button" role="radio" aria-checked={t === amount} className="lp-choice tabular-nums" onClick={() => setAmount(t)}>
            {formatUsdc(t)}
          </button>
        ))}
      </div>
      <div className="mt-auto pt-10" aria-live="polite">
        <div className="relative flex h-16">
          <div className="relative w-[62.5%] overflow-hidden rounded-[8px] bg-[var(--pill-hover)]">
            <div className="h-full rounded-[8px] bg-blue transition-[width] duration-500" style={{ width: `${Math.min(100, (Number(amount) / Number(LIMIT)) * 100)}%` }} />
          </div>
          <div className="ml-1 flex-1">
            <div className="h-full origin-left rounded-[8px] bg-red transition-[width] duration-300" style={{ width: over ? "83%" : "0%" }} />
          </div>
        </div>
        <div className="relative mt-3 h-5"><span className="lp-small absolute -translate-x-full whitespace-nowrap text-ink-soft" style={{ left: "62.5%" }}>Batas 50,00 USDC</span></div>
        <p key={String(amount)} className="lp-swap mt-5 min-h-[2.6em] text-[19px] leading-[1.35]">
          {over ? "Ditolak. Uangnya tidak bergerak." : "Diterima, lalu ditahan dulu."}
        </p>
      </div>
    </div>
  );
}

function HistoryCard() {
  return (
    <div className="lp-card lg:col-span-7">
      <h3 className="lp-h3">Semuanya tercatat.</h3>
      <p className="mt-2 max-w-[46ch] text-ink-soft">Siapa yang bayar, ke mana, dan akhirnya jadi apa. Data di bawah ini contoh.</p>
      <ul className="mt-6 rounded-[12px] bg-surface px-5 dark:bg-[var(--night)]">
        {demoFeed.slice(0, 4).map((f, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-x-6 border-b border-line py-4 last:border-0 sm:grid-cols-[1fr_110px_100px]">
            <div className="min-w-0">
              <p className="leading-snug">{f.agent}</p>
              <p className="lp-small text-ink-soft">{f.what}</p>
            </div>
            <p className="text-right tabular-nums">{formatUsdc(f.amount)}</p>
            <p className={`lp-small col-start-2 text-right sm:col-start-auto ${HISTORY[i] === "Dibatalkan" ? "text-red" : HISTORY[i] === "Diteruskan" ? "text-green" : "text-[var(--link)]"}`}>{HISTORY[i]}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Controls() {
  return (
    <section id="kendali" className="scroll-mt-28">
      <div className="lp-wrap py-20 md:py-28">
        <h2 className="lp-h2 mx-auto max-w-[18ch] text-center">Agent boleh belanja. Kendalinya tetap di kamu.</h2>
        <div className="mt-12 grid gap-4 md:mt-16 md:gap-5 lg:grid-cols-12">
          <WaitCard />
          <KeyCard />
          <LimitCard />
          <HistoryCard />
        </div>
      </div>
    </section>
  );
}
