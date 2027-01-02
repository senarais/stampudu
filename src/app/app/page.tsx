import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { Dashboard } from "@/components/app/dashboard";

export const metadata = { title: "Agent payments · Stampudu" };

export default function AppPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto min-h-[60vh] max-w-[1120px] px-5 py-12 md:px-8">
        <Dashboard />
      </main>
      <SiteFooter />
    </>
  );
}
