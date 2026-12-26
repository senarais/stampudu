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

export function Developers() {
  const [origin, setOrigin] = useState("https://alamat-stampudu");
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
      code: `POST ${url}\nAuthorization: Bearer <token koneksi agent>\nContent-Type: application/json\n\n{"jsonrpc":"2.0","id":1,"method":"tools/call",\n "params":{"name":"pay","arguments":{"to":"0x…","amount":"4.20","memo":"Data cuaca"}}}`,
    },
  ];
  const [tab, setTab] = useState(tabs[0].id);
  const current = tabs.find((t) => t.id === tab)!;

  return (
    <section id="developer" className="scroll-mt-28 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1120px] gap-12 px-5 py-20 md:grid-cols-[1fr_1.2fr] md:px-8 md:py-28">
        <div>
          <h2 className="max-w-[14ch] font-wide text-[34px] font-extrabold leading-[1.02] tracking-tight md:text-[48px]">
            Satu server MCP, tanpa API key di agent.
          </h2>
          <p className="mt-5 max-w-[40ch] text-lg leading-relaxed text-ink-soft">
            Agent hanya memegang token koneksi yang bisa kamu cabut. Batas dan masa tunggu dijaga smart contract, bukan
            oleh agent.
          </p>
        </div>
        <Snippet value={tab} onValueChange={setTab} className="self-start">
          <SnippetHeader>
            <SnippetTabsList>
              {tabs.map((t) => (
                <SnippetTabsTrigger key={t.id} value={t.id}>
                  {t.label}
                </SnippetTabsTrigger>
              ))}
            </SnippetTabsList>
            <SnippetCopyButton value={current.code} />
          </SnippetHeader>
          {tabs.map((t) => (
            <SnippetTabsContent key={t.id} value={t.id}>
              {t.code}
            </SnippetTabsContent>
          ))}
        </Snippet>
      </div>
    </section>
  );
}
