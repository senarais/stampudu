/** Alasan kontrak menolak cancel(), dalam bahasa sehari-hari. Null kalau bukan salah satunya. */
export function cancelRevertMessage(e: unknown): string | null {
  const msg = e instanceof Error ? `${e.message} ${(e as { shortMessage?: string }).shortMessage ?? ""}` : String(e);
  if (/NotOwner/.test(msg)) return "Hanya dompet yang membayar yang bisa membatalkan. Cek akun MetaMask yang aktif.";
  if (/WaitingOver/.test(msg)) return "Masa tunggunya sudah habis, jadi pembayaran ini tidak bisa dibatalkan lagi.";
  if (/NotHeld/.test(msg)) return "Pembayaran ini sudah tidak ditahan (sudah dibatalkan atau diteruskan).";
  return null;
}
