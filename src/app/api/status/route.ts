import { loadRealContext, missingServerKeys } from "@/lib/server/real-context";
import { releaseStatus } from "@/lib/server/release-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether the server's live mode is ready. Only the names of empty ENV values are sent, never their values. */
export async function GET() {
  const missing = missingServerKeys();
  const real = missing.length ? null : loadRealContext();
  return Response.json(
    {
      real: { ready: missing.length === 0, missing, operator: real?.ok ? real.service.operatorAddress : null },
      release: await releaseStatus(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
