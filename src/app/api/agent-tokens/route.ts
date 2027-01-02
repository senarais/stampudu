import { createAgentTokenHandler } from "@/lib/server/agent-token-handler";
import { loadRealContext } from "@/lib/server/real-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createAgentTokenHandler({ loadReal: loadRealContext });
