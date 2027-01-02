# Stampudu

An undo button for AI agent payments. The agent pays on its own through MCP, the USDC is held in a smart
contract for a waiting period, and the wallet owner can still cancel it before it is released.

Runs only on the **Base Sepolia testnet** with test USDC.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

With no ENV at all, the app runs in **Demo mode** by itself (made-up data, with a visible label).
Demo mode can also be opened at any time with `?mode=demo`, and live mode with `?mode=live`.
The ENV list is in `.env.example`. The values live in GitHub Secrets / Vercel and are never committed.

## Automatic payment mandate

The wallet owner sets up a mandate once in `/app`: max per payment, total limit, waiting period and how long it is valid.
After that the agent pays on its own through MCP without waiting for approval, but the contract refuses anything outside
the limits, and every payment is still held for the waiting period.

- Live mode: MetaMask asks for a USDC `approve` to the contract (for the total limit, if the USDC allowance isn't enough yet),
  then `createMandate` with operator = the server's relayer wallet. The mandate number is used in the agent token section
  automatically. Mandates are read from `MandateCreated` events starting at block `NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK`
  (if empty, the last 9000 blocks). A mandate can be revoked (`revokeMandate`).
- Demo mode: the mandate is stored in the browser and its limits are written into the `stp_demo_L…` token, so the demo
  server checks the same limits.

## Waiting period

The "Waiting period" section in `/app` shows the waiting period of the mandate in use, an example of when the money
arrives if the agent pays now, and all the money being held with the time left for each. The waiting period can be
changed (1 minute to try it, 1 hour, 6 hours, 24 hours, 3 days, 7 days). A change applies only to the next payments;
the ones already held keep their old time, just like in the contract (`releaseAt` is set at `pay`).

- Live mode: `updateMandate` with the other limits unchanged (one MetaMask confirmation, testnet gas). Held money is
  read from this wallet's `PaymentHeld` events, then `getPayment`.
- Demo mode: the mandate in the browser is updated and the agent token is updated with it. The demo data on the server
  uses the token's random part as its key, so the limit left and old payments are kept.

## Cancel a payment

During the waiting period, every held payment has a "Cancel payment" button (in the "Held now" list and on the agent
payment's stamp). There is one confirmation step so it can't be pressed by accident. The agent has no tool to cancel;
only the wallet owner can.

- Live mode: the owner's MetaMask calls `cancel(paymentId)` on the contract directly (not through the server). The USDC
  goes back to the owner's wallet and the mandate's limit left goes up again. The contract refuses if the caller isn't
  the payer (`NotOwner`), the payment is no longer held (`NotHeld`) or the waiting period is over (`WaitingOver`); the
  app shows the reason in plain words.
- Demo mode: `POST /api/demo/cancel` with a `stp_demo_…` token, with the same rules as the contract and no real money.

## Automatic release

If the owner doesn't cancel, the money goes to the recipient by itself after the waiting period. The "Automatic release"
section in `/app` shows the flow, the scheduler status and the payments already released. The contract's `release` and
`releaseMany` functions may be called by anyone, but the money can only go to the recipient recorded at `pay`, and only
after `releaseAt`.

- Live mode: Supabase `pg_cron` + `pg_net` call `POST /api/release` every minute with the header
  `Authorization: Bearer <CRON_SECRET>`. That route finds payments whose waiting period is over and calls
  `releaseMany` with the relayer wallet (`RELAYER_PRIVATE_KEY`, which needs a little Base Sepolia ETH for gas). Each round
  is logged in the `stampudu.release_runs` table and the last round shows in `/api/status`.
  Setup: run the migration `supabase/migrations/20261228000000_stampudu_release_scheduler.sql`, set `CRON_SECRET`
  (at least 16 characters) in the Vercel env, and store two secrets in Supabase Vault: `stampudu_release_url`
  (`https://<domain>/api/release`) and `stampudu_cron_secret` (the same value as `CRON_SECRET`). While waiting for the
  scheduler, the owner can press "Release now" on a payment whose waiting period is over (MetaMask calls `release`).
- Demo mode: payments whose waiting period is over are marked as sent every time the demo data is read. Pick the
  1 minute waiting period to see it.

## Cancellable payments page

The `/app/cancellable` page (linked from the Waiting period section) shows every agent payment whose money is still
held and whose cancel deadline hasn't passed: the count, the total USDC and the nearest cancel deadline. The list can be
searched (memo or recipient address) and sorted (amount, payment time, cancel deadline). Payments with less than an
hour left are marked "soon". Each row has a cancel button with the same confirmation as on the app page. Demo mode
reads the demo agent; live mode reads the contract on Base Sepolia, and if `NEXT_PUBLIC_ESCROW_ADDRESS` is empty the
page says so and offers Demo mode.

## MCP server for AI agents

The address is `/api/mcp` (MCP Streamable HTTP). The agent signs in with the header `Authorization: Bearer <agent token>`.
Tools: `pay`, `list_payments`, `get_payment`, `get_spending_limit`. Each `pay` holds the USDC in the contract for the
mandate's waiting period, so the wallet owner can still cancel it.

- `stp_demo_…` tokens are created on the `/app` page in Demo mode. The data is made up, with no blockchain.
- `stp_live_…` tokens are created after the wallet owner signs a message in MetaMask (no transaction, no fee).
  The server stores only the token's SHA-256 fingerprint in Supabase, table `stampudu.agent_tokens`
  (`supabase/migrations/`). The `stampudu` schema has to be added to Exposed schemas in Supabase's API settings.
- The mandate's operator must be the address of the server's relayer wallet (`RELAYER_PRIVATE_KEY`). The address shows
  in `/api/status`.

Example for Claude Code:

```bash
claude mcp add --transport http stampudu https://<domain>/api/mcp --header "Authorization: Bearer <token>"
```

## Agent payment notifications

The app page has a bell in the header. Every time the agent pays, a notice appears in the corner of the screen
("Agent paid 8.00 USDC") with a button to the cancellable page, and the bell shows a red count of unread ones.
Opening the bell shows the latest agent payments; the ones still held can be cancelled right there. Browser
notifications can also be turned on (the browser asks for permission); they appear while the Stampudu tab is open.
Notification history is stored in this browser only. Demo mode reads the demo agent every 4 seconds; live mode reads
`PaymentHeld` events from the contract on Base Sepolia every 15 seconds, and if `NEXT_PUBLIC_ESCROW_ADDRESS` is empty or
no wallet is connected, the bell says so. Notifications while the site is closed (push or email) don't exist yet.

## Payment and cancellation history

The `/app/history` page (linked from the Waiting period section and from the notification bell) shows every agent
payment, grouped by day: the ones still held, the ones already released to the recipient, and the ones cancelled. A
summary of the totals per status sits on top. The list can be filtered by status and searched (memo or recipient
address). Each payment shows its path: when the agent paid, then when it was cancelled or released; the ones still held
can be cancelled right there. Demo mode reads the demo agent; live mode reads the `PaymentHeld`, `PaymentCancelled` and
`PaymentReleased` events from the contract on Base Sepolia (with transaction links to BaseScan), and if
`NEXT_PUBLIC_ESCROW_ADDRESS` is empty the page says so and offers Demo mode.

## Tests

```bash
npm test                 # unit tests (vitest); set ANVIL_BIN=path/to/anvil for the MCP tests on a local chain
npm run test:contracts   # smart contract tests (Foundry)
npm run build && npm run test:e2e   # browser tests (Playwright, desktop + phone)
npm run test:mcp-local   # a real MCP client over HTTP to the app in live mode, all on your own machine
```

`test:mcp-local` starts anvil (a local chain with the Base Sepolia chain id), deploys the real contract and a mock USDC,
starts a small mock Supabase, builds and runs the app in live mode (separate build folder `.next/mcp-local`), then the
official MCP client connects to `/api/mcp` like an AI agent: create a token with a wallet signature, pay, cancel (the
money comes back), wait out the waiting period while the scheduler releases it (the money reaches the recipient), and
limit refusals. It needs no key at all: the operator key is taken from anvil's built-in account in memory and never
printed. It needs `forge build` in `contracts/` and anvil (`ANVIL_BIN` or on the PATH).

The contract security check results are in `contracts/SECURITY.md`.

## What's in the repo

- `src/` the Next.js app (App Router, Tailwind CSS v4)
- `contracts/` the `StampuduEscrow` smart contract + Foundry tests
- `tests/e2e/` browser tests
