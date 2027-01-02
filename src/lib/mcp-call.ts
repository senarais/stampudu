"use client";

import type { PaymentView } from "@/lib/server/types";

export type ToolResult = { ok: true; data: Record<string, unknown>; text: string } | { ok: false; text: string; status?: number };

/**
 * Calls one tool on the Stampudu MCP server exactly as an AI agent does: JSON-RPC "tools/call" to /api/mcp
 * with the agent token in the Authorization header.
 */
export async function callTool(token: string, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  let res: Response;
  try {
    res = await fetch("/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name, arguments: args } }),
    });
  } catch {
    return { ok: false, text: "The MCP server could not be reached." };
  }
  const body = (await res.json().catch(() => null)) as
    | { result?: { isError?: boolean; content?: Array<{ text?: string }>; structuredContent?: Record<string, unknown> }; error?: { message?: string }; message?: string }
    | null;
  if (!res.ok || !body) return { ok: false, status: res.status, text: body?.message ?? `The server answered ${res.status}.` };
  if (body.error) return { ok: false, text: body.error.message ?? "The MCP server refused the request." };
  const text = (body.result?.content ?? []).map((c) => c.text ?? "").join("\n");
  if (body.result?.isError || !body.result?.structuredContent) return { ok: false, text };
  return { ok: true, data: body.result.structuredContent, text };
}

export const asPayments = (data: Record<string, unknown>) => (data.payments as PaymentView[]) ?? [];

/** Sent on the page every time the agent pays, so other parts (like Waiting period) reload too. */
export const PAYMENTS_CHANGED = "stampudu:payments-changed";
export const announcePaymentsChanged = () => window.dispatchEvent(new Event(PAYMENTS_CHANGED));
