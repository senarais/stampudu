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
sekarang, dan semua uang yang sedang ditahan beserta sisa waktunya. Masa tunggu bisa diubah (1 menit untuk mencoba,
1 jam, 6 jam, 24 jam, 3 hari, 7 hari). Perubahan hanya berlaku untuk pembayaran berikutnya; yang sudah ditahan tetap memakai waktu lamanya, sama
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

## Penerusan otomatis

Kalau pemilik tidak membatalkan, uang diteruskan sendiri ke penerima setelah masa tunggu habis. Bagian "Penerusan
otomatis" di `/app` menampilkan alurnya, status penjadwal, dan pembayaran yang sudah diteruskan. Fungsi `release` dan
`releaseMany` di kontrak boleh dipanggil siapa saja, tapi uangnya hanya bisa ke penerima yang dicatat saat `pay`, dan
hanya setelah `releaseAt`.

- Mode asli: Supabase `pg_cron` + `pg_net` memanggil `POST /api/release` tiap menit dengan header
  `Authorization: Bearer <CRON_SECRET>`. Rute itu mencari pembayaran yang masa tunggunya habis lalu memanggil
  `releaseMany` dengan dompet relayer (`RELAYER_PRIVATE_KEY`, perlu sedikit ETH Base Sepolia untuk gas). Setiap putaran
  dicatat di tabel `stampudu.release_runs` dan putaran terakhir terlihat di `/api/status`.
  Persiapan: jalankan migrasi `supabase/migrations/20261228000000_stampudu_release_scheduler.sql`, isi `CRON_SECRET`
  (minimal 16 karakter) di env Vercel, dan simpan dua secret di Supabase Vault: `stampudu_release_url`
  (`https://<domain>/api/release`) dan `stampudu_cron_secret` (isi sama dengan `CRON_SECRET`). Sambil menunggu
  penjadwal, pemilik bisa menekan "Teruskan sekarang" di pembayaran yang masa tunggunya sudah habis (MetaMask memanggil
  `release`).
- Mode contoh: pembayaran yang masa tunggunya habis ditandai terkirim setiap kali data contoh dibaca. Pilih masa tunggu
  1 menit untuk melihatnya.

## Halaman bisa dibatalkan

Halaman `/app/bisa-dibatalkan` (tautannya ada di bagian Masa tunggu) menampilkan semua pembayaran agent yang
uangnya masih ditahan dan batas batalnya belum lewat: jumlahnya, total USDC, dan batas batal terdekat. Daftarnya
bisa dicari (catatan atau alamat penerima) dan diurutkan (nominal, waktu bayar, batas batal). Yang batasnya
kurang dari satu jam ditandai "segera". Tiap baris punya tombol batal dengan konfirmasi yang sama seperti di
halaman aplikasi. Mode contoh membaca agent contoh; mode asli membaca kontrak di Base Sepolia, dan kalau
`NEXT_PUBLIC_ESCROW_ADDRESS` kosong halaman ini menjelaskannya dan menawarkan mode contoh.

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

## Notifikasi pembayaran agent

Di halaman aplikasi ada lonceng di kepala halaman. Setiap kali agent membayar, muncul pemberitahuan di pojok
layar ("Agent membayar 8,00 USDC") dengan tombol ke halaman bisa dibatalkan, dan lonceng memberi angka merah
untuk yang belum dibaca. Membuka lonceng menampilkan daftar pembayaran agent terbaru; yang masih ditahan bisa
langsung dibatalkan dari situ. Bisa juga menyalakan notifikasi browser (izin dari browser), yang muncul selama
tab Stampudu masih terbuka. Riwayat notifikasi disimpan di browser ini saja. Mode contoh membaca agent contoh
tiap 4 detik; mode asli membaca event `PaymentHeld` dari kontrak di Base Sepolia tiap 15 detik, dan kalau
`NEXT_PUBLIC_ESCROW_ADDRESS` kosong atau dompet belum terhubung, lonceng menjelaskannya. Notifikasi saat situs
ditutup (push atau email) belum ada.

## Riwayat pembayaran dan pembatalan

Halaman `/app/riwayat` (tautannya ada di bagian Masa tunggu dan di lonceng notifikasi) menampilkan semua pembayaran agent,
dikelompokkan per hari: yang masih ditahan, yang sudah diteruskan ke penerima, dan yang dibatalkan. Di atasnya ada ringkasan
total per status. Daftarnya bisa disaring menurut status dan dicari (catatan atau alamat penerima). Tiap pembayaran
menunjukkan jalannya: kapan dibayar agent, lalu kapan dibatalkan atau diteruskan; yang masih ditahan bisa langsung
dibatalkan. Mode contoh membaca agent contoh; mode asli membaca event `PaymentHeld`, `PaymentCancelled` dan
`PaymentReleased` dari kontrak di Base Sepolia (dengan tautan transaksi ke BaseScan), dan kalau `NEXT_PUBLIC_ESCROW_ADDRESS`
kosong halaman ini menjelaskannya dan menawarkan mode contoh.

## Tes

```bash
npm test                 # tes unit (vitest); set ANVIL_BIN=path/ke/anvil untuk tes MCP di blockchain lokal
npm run test:contracts   # tes smart contract (Foundry)
npm run build && npm run test:e2e   # tes di browser (Playwright, desktop + HP)
npm run test:mcp-lokal   # klien MCP sungguhan lewat HTTP ke aplikasi mode asli, semuanya di komputer sendiri
```

`test:mcp-lokal` menyalakan anvil (blockchain lokal dengan chain id Base Sepolia), memasang kontrak sungguhan dan USDC
tiruan, menyalakan Supabase tiruan kecil, membangun dan menjalankan aplikasi dalam mode asli (folder build terpisah
`.next/mcp-lokal`), lalu klien MCP resmi menyambung ke `/api/mcp` seperti AI agent: buat token dengan tanda tangan
dompet, bayar, batalkan (uang kembali), tunggu masa tunggu lalu penjadwal meneruskan (uang sampai ke penerima), dan
penolakan batas. Tidak butuh key apa pun: kunci operator diambil dari akun bawaan anvil di memori dan tidak dicetak.
Butuh `forge build` di `contracts/` dan anvil (`ANVIL_BIN` atau di PATH).

Hasil cek keamanan kontrak ada di `contracts/KEAMANAN.md`.

## Isi repo

- `src/` aplikasi Next.js (App Router, Tailwind CSS v4)
- `contracts/` smart contract `StampuduEscrow` + tes Foundry
- `tests/e2e/` tes browser
