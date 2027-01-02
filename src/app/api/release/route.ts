import { loadRealContext } from "@/lib/server/real-context";
import { createReleaseHandler } from "@/lib/server/release-handler";
import { releaseRunStore } from "@/lib/server/release-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createReleaseHandler({
  loadReal: loadRealContext,
  secret: () => process.env.CRON_SECRET,
  runs: releaseRunStore,
});
