import { createMcpHandler } from "@/lib/server/mcp-handler";
import { loadRealContext } from "@/lib/server/real-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handle = createMcpHandler({ loadReal: loadRealContext });

export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS };
