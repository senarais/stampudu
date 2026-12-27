import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { CancellablePage } from "@/components/app/cancellable-page";

export const metadata = { title: "Bisa dibatalkan · Stampudu" };

export default function CancellableRoute() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto min-h-[60vh] max-w-[1120px] px-5 py-12 md:px-8">
        <CancellablePage />
      </main>
      <SiteFooter />
    </>
  );
}
