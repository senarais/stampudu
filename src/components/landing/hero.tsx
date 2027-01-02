import Link from "next/link";
import { HeroDemo } from "@/components/landing/hero-demo";
import { buttonClass } from "@/components/ui/button";

export function Hero() {
  return (
    <section className="mx-auto grid max-w-[1120px] items-center gap-12 px-5 pb-20 pt-14 md:grid-cols-[1.15fr_1fr] md:px-8 md:pt-24">
      <div>
        <h1 className="font-wide text-[44px] font-extrabold leading-[0.98] tracking-tight md:text-[68px]">
          Tombol undo untuk pembayaran AI agent.
        </h1>
        <p className="mt-6 max-w-[34ch] text-lg leading-relaxed text-ink-soft md:text-xl">
          Agent kamu membayar sendiri lewat MCP. Uangnya ditahan dulu di smart contract, jadi kamu masih bisa
          membatalkannya sebelum diteruskan.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/app?mode=contoh" className={buttonClass("primary")}>Coba mode contoh</Link>
          <Link href="/#cara-kerja" className={buttonClass("secondary")}>Lihat cara kerja</Link>
        </div>
        <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-line pt-5 text-sm">
          <div>
            <dt className="text-ink-soft">Private key</dt>
            <dd className="mt-1 font-medium">Tetap di MetaMask</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Masa tunggu</dt>
            <dd className="mt-1 font-medium">24 jam, bisa diatur</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Mata uang</dt>
            <dd className="mt-1 font-medium">USDC test</dd>
          </div>
        </dl>
      </div>
      <HeroDemo />
    </section>
  );
}
