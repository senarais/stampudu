import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { HistoryPage } from "@/components/app/history-page";

export const metadata = { title: "History · Stampudu" };

export default function HistoryRoute() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto min-h-[60vh] max-w-[1120px] px-5 py-12 md:px-8">
        <HistoryPage />
      </main>
      <SiteFooter />
    </>
  );
}
