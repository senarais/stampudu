# Stampudu

Tombol undo untuk pembayaran AI agent. Agent membayar sendiri lewat MCP, uang USDC ditahan di smart
contract selama masa tunggu, dan pemilik dompet masih bisa membatalkannya sebelum diteruskan.

Hanya jalan di **Base Sepolia testnet** dengan USDC test.

## Jalankan

```bash
npm install
npm run dev          # http://localhost:3000
```

Tanpa ENV apa pun, aplikasi otomatis jalan di **mode contoh** (data buatan, ada labelnya).
Mode contoh juga bisa dibuka kapan saja lewat `?mode=contoh`, dan mode asli lewat `?mode=asli`.
Daftar ENV ada di `.env.example`. Isinya disimpan di GitHub Secrets / Vercel, tidak pernah di-commit.

## Tes

```bash
npm test                 # tes unit (vitest)
npm run test:contracts   # tes smart contract (Foundry)
npm run build && npm run test:e2e   # tes di browser (Playwright, desktop + HP)
```

## Isi repo

- `src/` aplikasi Next.js (App Router, Tailwind CSS v4)
- `contracts/` smart contract `StampuduEscrow` + tes Foundry
- `tests/e2e/` tes browser
