# Stampudu contracts

`StampuduEscrow` holds USDC from AI agent payments for a waiting period.

- The user creates a mandate for one operator: a per-payment limit, a total limit, a waiting period and an expiry date.
- The user gives the contract a USDC `approve` through MetaMask. The private key never leaves the wallet.
- The operator (the Stampudu MCP server) calls `pay`. The USDC is pulled into the contract and held until `releaseAt`.
- While it is held, the owner can `cancel` and the money goes straight back.
- After the waiting period, anyone (the Supabase scheduler) can `release` and the money goes to the recipient.

Testnet only (Base Sepolia, test USDC).

## Tests

```bash
npm install          # fetches @openzeppelin/contracts
cd contracts && forge test -vv
```

`lib/forge-std` is a copy of forge-std v1.9.7 (MIT / Apache-2.0, its licenses are in that folder).
