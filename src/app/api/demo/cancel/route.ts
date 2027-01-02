import { isDemoToken } from "@/lib/agent-token";
import { CancelError, cancelDemoPayment } from "@/lib/server/backends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Tombol "Batalkan" di mode contoh. Hanya menerima token contoh (stp_demo_...), tidak menyentuh uang atau blockchain.
 * Di mode asli, pembatalan dikirim langsung dari MetaMask pemilik ke kontrak, tidak lewat server.
 */
export async function POST(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!isDemoToken(token)) {
    return Response.json({ message: "Hanya untuk token mode contoh." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id.slice(0, 64) : "";
  if (!id) return Response.json({ message: "Nomor pembayaran kosong." }, { status: 400 });
  try {
    const payment = cancelDemoPayment(token, id);
    return Response.json({ payment }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof CancelError) return Response.json({ message: e.message }, { status: 409 });
    return Response.json({ message: "Pembatalan contoh gagal." }, { status: 500 });
  }
}
