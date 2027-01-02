import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { NetworkChip } from "@/components/site/network-chip";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { ModeBanner } from "@/components/site/mode-banner";
import { NotificationCenter } from "@/components/site/notification-center";
import { OpenAppLink } from "@/components/site/open-app-link";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-sm">
      <ModeBanner />
      <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-6 px-5 md:px-8">
        <Link href="/" aria-label="Stampudu, halaman depan">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-5 text-[15px] text-ink-soft md:flex">
          <Link href="/#cara-kerja" className="hover:text-ink">Cara kerja</Link>
          <Link href="/#developer" className="hover:text-ink">Untuk developer</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NetworkChip className="hidden sm:inline-flex" />
          <NotificationCenter />
          <ThemeToggle />
          <OpenAppLink />
        </div>
      </div>
    </header>
  );
}
