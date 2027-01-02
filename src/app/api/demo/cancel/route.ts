import { isDemoToken } from "@/lib/agent-token";
import { CancelError, cancelDemoPayment } from "@/lib/server/backends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The "Cancel" button in demo mode. Accepts only demo tokens (stp_demo_...) and touches no money or blockchain.
 * In live mode, the cancel goes straight from the owner's MetaMask to the contract, not through the server.
 */
export async function POST(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!isDemoToken(token)) {
    return Response.json({ message: "For demo-mode tokens only." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id.slice(0, 64) : "";
  if (!id) return Response.json({ message: "The payment number is empty." }, { status: 400 });
  try {
    const payment = cancelDemoPayment(token, id);
    return Response.json({ payment }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof CancelError) return Response.json({ message: e.message }, { status: 409 });
    return Response.json({ message: "The demo cancel failed." }, { status: 500 });
  }
}
