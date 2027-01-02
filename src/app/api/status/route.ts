import { loadRealContext, missingServerKeys } from "@/lib/server/real-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apakah mode asli server sudah siap. Hanya nama ENV yang kosong yang dikirim, tidak pernah isinya. */
export function GET() {
  const missing = missingServerKeys();
  const real = missing.length ? null : loadRealContext();
  return Response.json(
    { real: { ready: missing.length === 0, missing, operator: real?.ok ? real.service.operatorAddress : null } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
