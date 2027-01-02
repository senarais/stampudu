import "@fontsource-variable/inter/opsz.css";
import "@/components/landing/landing.css";
import { Closing } from "@/components/landing/closing";
import { Controls } from "@/components/landing/controls";
import { Developers } from "@/components/landing/developers";
import { Hero } from "@/components/landing/hero";
import { LandingHeader } from "@/components/landing/landing-header";
import { Steps } from "@/components/landing/steps";

export default function Home() {
  return (
    <div className="lp">
      <LandingHeader />
      <main>
        <Hero />
        <Steps />
        <Controls />
        <Developers />
      </main>
      <Closing />
    </div>
  );
}
