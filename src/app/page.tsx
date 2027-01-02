import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Feed } from "@/components/landing/feed";
import { Developers } from "@/components/landing/developers";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <HowItWorks />
        <Feed />
        <Developers />
      </main>
      <SiteFooter />
    </>
  );
}
