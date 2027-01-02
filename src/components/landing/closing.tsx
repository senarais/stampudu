import Link from "next/link";
import { Sky } from "@/components/landing/sky";
import { Logo } from "@/components/site/logo";

/** The closing section and the footer form one scene: morning above, night ground below. */
export function Closing() {
  return (
    <div className="lp-night lp-close">
      <Sky p={0.9} stars={60} />
      <section className="lp-wrap relative flex h-[var(--horizon)] flex-col items-center pt-20 text-center md:pt-24">
        <h2 className="lp-display max-w-[16ch]">Tomorrow morning, your money can still come home.</h2>
        <p className="lp-lead mt-5 max-w-[40ch] !text-[#e6e6f2]">Try cancelling a demo payment. No wallet, no real money.</p>
      </section>
      <div className="relative flex justify-center pt-16 md:pt-24">
        <Link href="/app?mode=demo" className="lp-pill lp-pill-solid">Try demo mode</Link>
      </div>
      <footer className="lp-wrap lp-small relative flex flex-col gap-4 pb-10 pt-20 text-ink-soft md:flex-row md:items-center md:pt-28">
        <Logo className="text-ink" />
        <p className="md:ml-4">Built for a hackathon. Runs only on the Base Sepolia testnet with test USDC.</p>
        <a className="whitespace-nowrap py-2 transition-colors hover:text-ink md:ml-auto" href="https://github.com/senarais/stampudu">Source code</a>
      </footer>
    </div>
  );
}
