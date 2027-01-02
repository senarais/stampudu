import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { ModeBanner } from "@/components/site/mode-banner";
import { ThemeToggle } from "@/components/site/theme-toggle";

export function LandingHeader() {
  return (
    <header className="lp-night sticky top-0 z-30">
      <ModeBanner />
      <div className="lp-wrap flex h-16 items-center gap-3 md:gap-8 md:h-[72px]">
        <Link href="/" aria-label="Stampudu, halaman depan" className="flex min-h-11 items-center">
          <Logo />
        </Link>
        <nav aria-label="Utama" className="hidden items-center gap-7 text-[15px] font-[420] text-ink-soft md:flex">
          <Link href="/#cara-kerja" className="py-2 transition-colors hover:text-ink">Cara kerja</Link>
          <Link href="/#kendali" className="py-2 transition-colors hover:text-ink">Kendali</Link>
          <Link href="/#developer" className="py-2 transition-colors hover:text-ink">Developer</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 [&>button]:size-10">
          <ThemeToggle />
          <Link href="/app" className="lp-pill lp-pill-sm">Buka aplikasi</Link>
        </div>
      </div>
    </header>
  );
}
