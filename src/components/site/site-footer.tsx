import { Logo } from "@/components/site/logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-5 py-10 text-sm text-ink-soft md:flex-row md:items-center md:px-8">
        <Logo className="text-ink" />
        <p className="md:ml-6">Made for a hackathon. Runs only on the Base Sepolia testnet with test USDC.</p>
        <a className="hover:text-ink md:ml-auto" href="https://github.com/senarais/stampudu">Kode sumber</a>
      </div>
    </footer>
  );
}
