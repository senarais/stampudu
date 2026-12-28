# Cek keamanan StampuduEscrow

Dicek 28 Des 2026 (langkah "Cek keamanan smart contract" di tab Langkah Lain). Ini cek mandiri oleh Claude, bukan audit
dari firma audit. Kontrak belum dipasang di testnet mana pun.

## Cara mengecek
- Baca ulang semua fungsi yang bisa dipanggil dari luar (`createMandate`, `updateMandate`, `revokeMandate`, `pay`,
  `cancel`, `release`, `releaseMany`) dengan daftar periksa: siapa yang boleh memanggil, urutan cek-ubah-transfer,
  reentrancy, pembulatan dan overflow, waktu blok, token yang aneh, dan uang yang bisa terkunci.
- Slither 0.11.6 (analisis statis), hanya kode `src/`.
- Tes Foundry baru di `test/StampuduEscrowSecurity.t.sol`, termasuk fuzz urutan acak bayar, batal dan terus.
  Tiga tes temuan di bawah sudah dicoba gagal di kode lama, lalu lulus di kode baru.

## Temuan yang diperbaiki
| # | Temuan | Tingkat | Perbaikan | Tes |
|---|---|---|---|---|
| 1 | Satu pembayaran yang gagal diteruskan (misalnya penerima diblokir USDC) membuat `releaseMany` gagal seluruhnya, jadi penjadwal tidak bisa meneruskan pembayaran lain sama sekali. | Sedang | Tiap pembayaran di `releaseMany` dicoba terpisah; yang gagal dilewati dan dicatat lewat event `ReleaseFailed`. | `test_blockedRecipientDoesNotStopOtherReleases` |
| 2 | Agent bisa "membayar" ke alamat kontrak escrow sendiri; setelah masa tunggu uangnya terkunci selamanya. | Rendah | `pay` menolak penerima = alamat kontrak (`BadRecipient`). Server MCP menerjemahkannya untuk agent. | `test_cannotPayToEscrowItself`, tes anvil di `mcp-real.test.ts` |
| 3 | Kalau token memotong biaya saat transfer, kontrak mencatat lebih banyak dari uang yang benar-benar masuk. USDC sekarang tidak begitu, tapi USDC bisa di-upgrade penerbitnya. | Rendah | `pay` membandingkan saldo sebelum dan sesudah, lalu menolak kalau beda (`TransferAmountMismatch`). | `test_feeOnTransferTokenIsRejected` |

## Sudah aman (dicek, tidak diubah)
- Hanya operator sebuah izin yang bisa `pay`, dan hanya dari dompet pemilik izin itu; izin hanya bisa dibuat oleh pemilik
  dompetnya sendiri. Operator izin A tidak bisa memakai izin B (`test_operatorCannotUseAnotherOwnersMandate`).
- Hanya pemilik yang bisa mengubah, mencabut izin, dan membatalkan pembayaran (`test_onlyOwnerCanChangeOrRevokeMandate`).
- `pay`, `cancel`, `release` pakai `nonReentrant` dan mengubah status sebelum transfer; transfer lewat `SafeERC20`.
- Batas per pembayaran dan total dicek dengan angka 256-bit, jadi tidak bisa meluap.
- Pembukuan selalu cocok: kas kontrak = jumlah yang masih ditahan, sisa batas = batas - ditahan - diteruskan
  (`testFuzz_bookkeepingStaysExact`, 256 urutan acak).
- Tidak ada admin, tombol jeda, atau upgrade: tidak ada pihak (termasuk Stampudu) yang bisa mengambil uang yang ditahan.

## Catatan Slither
- "arbitrary-from in transferFrom" di `pay`: alarm palsu. `from` selalu pemilik izin, dan hanya operator yang dia pilih
  yang bisa memanggilnya, sebatas izin yang dia atur.
- "timestamp": dipakai untuk masa tunggu dalam hitungan menit sampai hari; geseran beberapa detik dari validator tidak berarti.

## Risiko yang tersisa (butuh keputusan, bukan bug)
- Kalau penerima diblokir USDC, pembayarannya tetap tertahan sampai blokirnya dibuka; pemilik tidak bisa menariknya
  kembali setelah masa tunggu habis. Penjadwal akan terus mencobanya tiap putaran (biaya gas kecil).
- Kalau kunci operator (RELAYER_PRIVATE_KEY) bocor, pencuri bisa membayar sampai batas izin; pemilik hanya punya waktu
  sepanjang masa tunggu (paling pendek 1 menit) untuk membatalkan. Masa tunggu yang lebih panjang = lebih aman.
- Pembatalan yang dikirim sangat dekat dengan akhir masa tunggu bisa masuk blok setelah batas dan ditolak (`WaitingOver`).
