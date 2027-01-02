import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { decimalToUsdc } from "@/lib/usdc";
import { PaymentError, type PaymentBackend } from "@/lib/server/types";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function ok(data: object, summary: string) {
  return {
    content: [{ type: "text" as const, text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data as Record<string, unknown>,
  };
}

function fail(message: string) {
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}

async function guard<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof PaymentError) return fail(err.message);
    console.error("stampudu mcp: unexpected error", err instanceof Error ? err.name : "unknown");
    return fail("Stampudu could not finish this request. Try again later.");
  }
}

/** The Stampudu MCP server for one agent token. Built again for each HTTP request (stateless mode). */
export function createStampuduMcpServer(backend: PaymentBackend) {
  const demoNote = backend.mode === "demo" ? " (demo mode: made-up data, no real money or blockchain)" : "";
  const server = new McpServer(
    { name: "stampudu", title: "Stampudu", version: "0.2.0" },
    {
      instructions:
        "Stampudu lets this agent pay in USDC on Base Sepolia testnet from the owner's MetaMask wallet, within limits the owner set. " +
        "Every payment is held in a smart contract for a waiting period, during which the owner can cancel it." +
        demoNote,
    },
  );

  server.registerTool(
    "pay",
    {
      title: "Pay in USDC",
      description:
        "Send a USDC payment from the owner's wallet to a recipient address. The payment is not instant: it is held for the " +
        "owner's waiting period (see get_spending_limit), the owner can cancel it during that time, and it is forwarded to the " +
        "recipient automatically when the waiting period ends. Fails if the amount is above the owner's limits. " +
        "Returns the payment id, status and the time until which it can be cancelled.",
      inputSchema: {
        recipient: z.string().regex(ADDRESS).describe("Recipient wallet address on Base Sepolia, 0x followed by 40 hex characters."),
        amount_usdc: z
          .string()
          .regex(/^\d{1,12}(\.\d{1,6})?$/)
          .describe('Amount in USDC as a decimal string with a dot, for example "4.20". At most 6 decimals.'),
        note: z.string().max(31).default("").describe("Short note the owner will see, for example what was bought. Max 31 bytes."),
      },
      annotations: { title: "Pay in USDC", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ recipient, amount_usdc, note }) =>
      guard(async () => {
        const amount = decimalToUsdc(amount_usdc);
        if (amount === null || amount <= BigInt(0)) return fail("amount_usdc must be a positive decimal like \"4.20\".");
        const p = await backend.pay({ recipient: recipient as `0x${string}`, amount, note });
        return ok(p, `Payment ${p.id} of ${p.amount_usdc} USDC is held until ${p.release_at}. The owner can cancel it before then.${demoNote}`);
      }),
  );

  server.registerTool(
    "list_payments",
    {
      title: "List payments",
      description:
        "List recent payments made through this agent's Stampudu permission, newest first, with their status " +
        "(held, cancelled, released). Use get_payment for one payment by id.",
      inputSchema: {
        status: z.enum(["held", "cancelled", "released"]).optional().describe("Only payments with this status. Leave out for all."),
        limit: z.number().int().min(1).max(50).default(10).describe("Max results, 1 to 50."),
      },
      annotations: { title: "List payments", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ status, limit }) =>
      guard(async () => {
        const payments = await backend.list({ status, limit });
        return ok({ payments, mode: backend.mode }, `${payments.length} payment(s).${demoNote}`);
      }),
  );

  server.registerTool(
    "get_payment",
    {
      title: "Get payment",
      description: "Get one payment by the id that pay returned, including whether the owner cancelled it or it was released.",
      inputSchema: { payment_id: z.string().min(1).max(40).describe("Payment id returned by pay or list_payments.") },
      annotations: { title: "Get payment", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ payment_id }) =>
      guard(async () => {
        const p = await backend.get(payment_id);
        if (!p) return fail(`Payment ${payment_id} was not found for this agent. Use list_payments to see valid ids.`);
        return ok(p, `Payment ${p.id} is ${p.status}.${demoNote}`);
      }),
  );

  server.registerTool(
    "get_spending_limit",
    {
      title: "Get spending limit",
      description:
        "Show the limits the owner set for this agent: max per payment, budget left, waiting period in seconds and when the permission expires.",
      inputSchema: {},
      annotations: { title: "Get spending limit", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () =>
      guard(async () => {
        const l = await backend.limits();
        return ok(l, `Max ${l.max_per_payment_usdc} USDC per payment, ${l.remaining_usdc} USDC left.${demoNote}`);
      }),
  );

  return server;
}
