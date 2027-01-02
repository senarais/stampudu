import Link from "next/link";
import { Sky } from "@/components/landing/sky";
import { Logo } from "@/components/site/logo";

/** Penutup dan kaki halaman jadi satu pemandangan: pagi di atas, tanah malam di bawah. */
export function Closing() {
  return (
    <div className="lp-night lp-close">
      <Sky p={0.9} stars={60} />
      <section className="lp-wrap relative flex h-[var(--horizon)] flex-col items-center pt-20 text-center md:pt-24">
        <h2 className="lp-display max-w-[16ch]">Besok pagi, uangmu masih bisa pulang.</h2>
        <p className="lp-lead mt-5 max-w-[40ch] !text-[#e6e6f2]">Coba batalkan satu pembayaran contoh. Tanpa dompet, tanpa uang sungguhan.</p>
      </section>
      <div className="relative flex justify-center pt-16 md:pt-24">
        <Link href="/app?mode=contoh" className="lp-pill lp-pill-solid">Coba mode contoh</Link>
      </div>
      <footer className="lp-wrap lp-small relative flex flex-col gap-4 pb-10 pt-20 text-ink-soft md:flex-row md:items-center md:pt-28">
        <Logo className="text-ink" />
        <p className="md:ml-4">Dibuat untuk hackathon. Hanya jalan di Base Sepolia testnet dengan USDC test.</p>
        <a className="whitespace-nowrap py-2 transition-colors hover:text-ink md:ml-auto" href="https://github.com/senarais/stampudu">Kode sumber</a>
      </footer>
    </div>
  );
}
