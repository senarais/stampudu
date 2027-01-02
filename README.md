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

## Izin bayar otomatis

Pemilik dompet mengatur izin sekali di `/app`: maksimal per pembayaran, batas total, masa tunggu dan lama berlaku.
Setelah itu agent membayar sendiri lewat MCP tanpa menunggu persetujuan, tapi kontrak menolak apa pun di luar batas,
dan setiap pembayaran tetap ditahan selama masa tunggu.

- Mode asli: MetaMask meminta `approve` USDC ke kontrak (sebesar batas total, kalau izin USDC belum cukup), lalu
  `createMandate` dengan operator = dompet relayer server. Nomor izin otomatis dipakai di bagian token agent.
  Daftar izin dibaca dari event `MandateCreated` mulai blok `NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK` (kalau kosong, 9000 blok
  terakhir). Izin bisa dicabut (`revokeMandate`).
- Mode contoh: izin disimpan di browser dan batasnya ikut tertulis di token `stp_demo_L…`, jadi server contoh
  memeriksa batas yang sama.

## Masa tunggu

Bagian "Masa tunggu" di `/app` menampilkan masa tunggu izin yang dipakai, contoh kapan uang sampai kalau agent membayar
sekarang, dan semua uang yang sedang ditahan beserta sisa waktunya. Masa tunggu bisa diubah (1 jam, 6 jam, 24 jam,
3 hari). Perubahan hanya berlaku untuk pembayaran berikutnya; yang sudah ditahan tetap memakai waktu lamanya, sama
seperti di kontrak (`releaseAt` dihitung saat `pay`).

- Mode asli: `updateMandate` dengan batas lain tetap sama (satu konfirmasi MetaMask, gas testnet). Uang yang ditahan
  dibaca dari event `PaymentHeld` milik dompet ini lalu `getPayment`.
- Mode contoh: izin di browser diperbarui dan token agent ikut diperbarui otomatis. Data contoh di server memakai bagian
  acak token sebagai kunci, jadi sisa batas dan pembayaran lama tidak hilang.

## Batalkan pembayaran

Selama masa tunggu, setiap pembayaran yang ditahan punya tombol "Batalkan pembayaran" (di daftar "Sedang ditahan" dan di
perangko pembayaran agent). Ada satu langkah konfirmasi supaya tidak terpencet tanpa sengaja. Agent tidak punya tool untuk
membatalkan; hanya pemilik dompet yang bisa.

- Mode asli: MetaMask pemilik memanggil `cancel(paymentId)` langsung ke kontrak (tidak lewat server). USDC kembali ke
  dompet pemilik dan sisa batas izin bertambah lagi. Kontrak menolak kalau bukan pembayar (`NotOwner`), sudah tidak
  ditahan (`NotHeld`), atau masa tunggunya habis (`WaitingOver`); pesannya ditampilkan dalam bahasa Indonesia.
- Mode contoh: `POST /api/demo/cancel` dengan token `stp_demo_…`, aturan sama seperti kontrak, tanpa uang sungguhan.

## Server MCP untuk AI agent

Alamatnya `/api/mcp` (MCP Streamable HTTP). Agent masuk dengan header `Authorization: Bearer <token agent>`.
Tool: `pay`, `list_payments`, `get_payment`, `get_spending_limit`. Setiap `pay` menahan USDC di kontrak selama masa
tunggu izin, jadi pemilik dompet masih bisa membatalkannya.

- Token `stp_demo_…` dibuat di halaman `/app` mode contoh. Datanya karangan, tanpa blockchain.
- Token `stp_live_…` dibuat setelah pemilik dompet menandatangani pesan di MetaMask (tanpa transaksi, tanpa biaya).
  Server hanya menyimpan sidik SHA-256 token di Supabase, tabel `stampudu.agent_tokens`
  (`supabase/migrations/`). Schema `stampudu` perlu ditambahkan di Exposed schemas pada pengaturan API Supabase.
- Operator di izin harus alamat dompet relayer server (`RELAYER_PRIVATE_KEY`). Alamatnya terlihat di `/api/status`.

Contoh untuk Claude Code:

```bash
claude mcp add --transport http stampudu https://<domain>/api/mcp --header "Authorization: Bearer <token>"
```

## Tes

```bash
npm test                 # tes unit (vitest); set ANVIL_BIN=path/ke/anvil untuk tes MCP di blockchain lokal
npm run test:contracts   # tes smart contract (Foundry)
npm run build && npm run test:e2e   # tes di browser (Playwright, desktop + HP)
```

## Isi repo

- `src/` aplikasi Next.js (App Router, Tailwind CSS v4)
- `contracts/` smart contract `StampuduEscrow` + tes Foundry
- `tests/e2e/` tes browser
