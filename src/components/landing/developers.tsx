"use client";

import { useEffect, useState } from "react";
import {
  Snippet,
  SnippetCopyButton,
  SnippetHeader,
  SnippetTabsContent,
  SnippetTabsList,
  SnippetTabsTrigger,
} from "@/components/ui/snippet";

const TOOLS = [
  ["pay", "pay, then the money is held"],
  ["list_payments", "list payments"],
  ["get_payment", "check one payment"],
  ["get_spending_limit", "check the limit left"],
];

export function Developers() {
  const [origin, setOrigin] = useState("https://your-stampudu-url");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/api/mcp`;

  const tabs = [
    {
      id: "claude",
      label: "Claude Desktop",
      code: JSON.stringify(
        { mcpServers: { stampudu: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization: Bearer ${STAMPUDU_TOKEN}"] } } },
        null,
        2,
      ),
    },
    {
      id: "http",
      label: "HTTP",
      code: `POST ${url}
Authorization: Bearer <agent connection token>
Accept: application/json, text/event-stream
Content-Type: application/json

{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": { "name": "pay", "arguments": {
    "recipient": "0x…",
    "amount_usdc": "4.20",
    "note": "Weather data"
  } }
}`,
    },
  ];
  const [tab, setTab] = useState(tabs[0].id);
  const current = tabs.find((t) => t.id === tab)!;

  return (
    <section id="developers" className="scroll-mt-28">
      <div className="lp-wrap grid items-center gap-12 pb-24 pt-4 md:pb-32 lg:grid-cols-[1fr_1.25fr] lg:gap-16">
        <div>
          <h2 className="lp-h2 max-w-[15ch]">One MCP{"\u00a0"}server, four tools.</h2>
          <p className="lp-lead mt-5 max-w-[40ch]">
            The agent only holds a connection token you can revoke. Cancel is left off the list on purpose: that
            button is yours.
          </p>
          <dl className="mt-8">
            {TOOLS.map(([name, what]) => (
              <div key={name} className="grid gap-x-6 border-b border-line py-3 last:border-0 sm:grid-cols-[180px_1fr]">
                <dt className="font-mono text-[14px] leading-6">{name}</dt>
                <dd className="text-[15px] leading-6 text-ink-soft">{what}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="lp-field min-w-0 px-4 py-10 sm:px-10 sm:py-16">
          <div className="lp-frame">
            <Snippet value={tab} onValueChange={setTab} className="!rounded-[10px] border-0">
              <SnippetHeader className="bg-surface py-1.5 pl-2 pr-3">
                <SnippetTabsList>
                  {tabs.map((t) => (
                    <SnippetTabsTrigger key={t.id} value={t.id}>{t.label}</SnippetTabsTrigger>
                  ))}
                </SnippetTabsList>
                <SnippetCopyButton value={current.code} />
              </SnippetHeader>
              {tabs.map((t) => (
                <SnippetTabsContent key={t.id} value={t.id} className="p-5 sm:min-h-[370px]" tabIndex={0}>
                  {t.code}
                </SnippetTabsContent>
              ))}
            </Snippet>
          </div>
        </div>
      </div>
    </section>
  );
}
