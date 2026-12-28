/**
 * Pesan tolak dari server MCP ditulis dalam bahasa Inggris karena dibaca AI agent.
 * Di halaman (log "Coba bayar sebagai agent") pesan yang sama ditampilkan dalam bahasa Indonesia.
 */
const ID: [RegExp, string][] = [
  [/per-payment limit/i, "Nominalnya melebihi batas per pembayaran yang kamu atur."],
  [/left of the total budget/i, "Nominalnya melebihi sisa batas total izin."],
  [/more than 0/i, "Nominal harus lebih dari 0."],
  [/permission has expired/i, "Izin bayar otomatis sudah lewat masa berlakunya. Buat izin baru."],
  [/revoked this spending permission/i, "Izin bayar otomatis ini sudah dicabut."],
  [/not approved enough USDC/i, "USDC yang disetujui untuk Stampudu belum cukup."],
  [/does not have enough USDC/i, "Saldo USDC di dompet tidak cukup."],
  [/escrow contract itself/i, "Alamat penerima tidak boleh alamat kontrak Stampudu sendiri."],
  [/different amount than requested/i, "Token memindahkan jumlah yang berbeda dari permintaan, jadi pembayaran dihentikan."],
  [/recipient address is not valid/i, "Alamat penerima tidak valid."],
  [/not the operator/i, "Server Stampudu ini bukan operator di izin tersebut."],
  [/permission does not exist/i, "Izin dengan nomor itu tidak ada."],
  [/note is too long/i, "Catatan terlalu panjang, maksimal 31 huruf."],
  [/token is not valid or was revoked/i, "Token agent tidak dikenal atau sudah dicabut."],
  [/real mode is not set up/i, "Mode asli belum disiapkan di server ini."],
  [/could not be sent to Base Sepolia|could not finish this request|cannot check agent tokens/i, "Server sedang tidak bisa memproses. Coba lagi sebentar lagi."],
  [/transaction failed on Base Sepolia/i, "Transaksi pembayaran gagal di Base Sepolia."],
  [/could not read it back/i, "Pembayaran terkirim, tapi belum bisa dibaca ulang. Cek daftar sebentar lagi."],
  [/recipient|address/i, "Alamat penerima harus 0x diikuti 40 karakter."],
  [/amount_usdc|amount/i, "Nominal harus angka, misalnya 4.20."],
];

export function agentErrorToIndonesian(text: string): string {
  for (const [re, id] of ID) if (re.test(text)) return id;
  return "Server menolak permintaan ini.";
}
