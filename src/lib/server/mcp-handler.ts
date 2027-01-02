import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { isDemoToken, isLiveToken } from "@/lib/agent-token";
import { demoBackend, realBackend } from "@/lib/server/backends";
import { createStampuduMcpServer } from "@/lib/server/mcp-server";
import { hashToken } from "@/lib/server/token-store";
import type { RealContext } from "@/lib/server/real-context";

const json = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function withCors(res: Response) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/**
 * Endpoint MCP (Streamable HTTP, stateless, jawaban JSON). AI agent menyambung dengan header
 * "Authorization: Bearer <token agent>". Tidak ada API key dompet atau private key yang dikirim agent.
 */
export function createMcpHandler(opts: { loadReal: () => RealContext; label?: (token: string) => string }) {
  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    const auth = req.headers.get("authorization") ?? "";
    const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1] ?? "";
    const unauthorized = (message: string) =>
      withCors(json(401, { error: "unauthorized", message }, { "WWW-Authenticate": 'Bearer realm="stampudu"' }));

    let backend;
    if (isDemoToken(token)) {
      backend = demoBackend(token, opts.label?.(token));
    } else if (isLiveToken(token)) {
      const real = opts.loadReal();
      if (!real.ok) {
        return withCors(
          json(503, {
            error: "real_mode_not_ready",
            message: "Stampudu real mode is not set up on this server yet. A demo token (stp_demo_...) still works.",
            missing: real.missing,
          }),
        );
      }
      let record;
      try {
        record = await real.store.find(hashToken(token));
      } catch {
        return withCors(json(503, { error: "token_store_unavailable", message: "Stampudu cannot check agent tokens right now." }));
      }
      if (!record || record.revokedAt) return unauthorized("This agent token is not valid or was revoked by the owner.");
      backend = realBackend(real.service, record);
    } else {
      return unauthorized("Send an agent token: Authorization: Bearer stp_live_... (or stp_demo_... for demo mode).");
    }

    const server = createStampuduMcpServer(backend);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return withCors(await transport.handleRequest(req));
    } finally {
      void server.close();
    }
  };
}
