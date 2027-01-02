import { timingSafeEqual } from "node:crypto";
import type { RealContext } from "@/lib/server/real-context";
import { ReleaseError } from "@/lib/server/release-due";
import type { ReleaseRunStore } from "@/lib/server/release-runs";

/**
 * POST /api/release, dipanggil penjadwal di Supabase (pg_cron + pg_net) setiap menit dengan
 * `Authorization: Bearer <CRON_SECRET>`. Tanpa rahasia yang cocok, permintaan ditolak, jadi orang lain tidak bisa
 * menghabiskan gas dompet relayer. Isi rahasia tidak pernah dikirim balik atau ditulis ke log.
 */
export function createReleaseHandler(deps: {
  loadReal: () => RealContext;
  secret: () => string | undefined;
  runs?: () => ReleaseRunStore | null;
  clock?: () => number;
}) {
  return async function POST(req: Request): Promise<Response> {
    const secret = deps.secret()?.trim();
    if (!secret || secret.length < 16) {
      return Response.json({ error: "Penerusan otomatis belum disiapkan.", missing: ["CRON_SECRET"] }, { status: 503 });
    }
    const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!safeEqual(given, secret)) return Response.json({ error: "Tidak diizinkan." }, { status: 401 });

    const real = deps.loadReal();
    if (!real.ok) return Response.json({ error: "Mode asli belum lengkap.", missing: real.missing }, { status: 503 });

    const ranAt = new Date((deps.clock ?? Date.now)()).toISOString();
    const store = deps.runs?.() ?? null;
    try {
      const result = await real.service.releaseDue();
      await store?.record({ ran_at: ranAt, checked: result.checked, released: result.released.length, tx_hash: result.tx_hash, error: null }).catch(() => {});
      return Response.json({ ok: true, ran_at: ranAt, ...result });
    } catch (err) {
      const message = err instanceof ReleaseError ? err.message : "Could not check payments right now.";
      await store?.record({ ran_at: ranAt, checked: 0, released: 0, tx_hash: null, error: message }).catch(() => {});
      return Response.json({ ok: false, ran_at: ranAt, error: message }, { status: 502 });
    }
  };
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
