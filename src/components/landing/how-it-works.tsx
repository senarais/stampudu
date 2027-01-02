import { Timeline } from "@/components/landing/timeline";

const steps = [
  {
    title: "Hubungkan MetaMask",
    body: "Kamu cuma menandatangani izin dari dompet sendiri. Private key tidak pernah keluar dari MetaMask, dan Stampudu tidak membuatkan dompet baru.",
    detail: "Izin USDC dengan batas jumlah",
  },
  {
    title: "Atur batas",
    body: "Tentukan batas per pembayaran, batas total, dan berapa lama uang ditahan sebelum diteruskan. Bawaannya 24 jam.",
    detail: "Bisa diubah kapan saja",
  },
  {
    title: "Agent membayar",
    body: "Agent memanggil tool bayar lewat MCP. Uang pindah dari dompetmu ke smart contract, belum ke penerima. Kamu langsung dapat kabar.",
    detail: "Tanpa API key di agent",
  },
  {
    title: "Batalkan atau biarkan",
    body: "Selama masa tunggu kamu bisa membatalkan, dan uang langsung kembali. Kalau didiamkan, uang diteruskan ke penerima secara otomatis.",
    detail: "Dibatalkan atau terkirim, tercatat di riwayat",
  },
];

export function HowItWorks() {
  return (
    <section id="cara-kerja" className="scroll-mt-28 border-t border-line bg-surface">
      <div className="mx-auto max-w-[1120px] px-5 py-20 md:px-8 md:py-28">
        <h2 className="max-w-[18ch] font-wide text-[34px] font-extrabold leading-[1.02] tracking-tight md:text-[48px]">
          Agent boleh bayar sendiri. Keputusan akhir tetap di kamu.
        </h2>
        <div className="mt-14">
          <Timeline
            data={steps.map((s) => ({
              title: s.title,
              content: (
                <div className="max-w-xl">
                  <p className="text-lg leading-relaxed">{s.body}</p>
                  <p className="mt-3 text-sm text-ink-soft">{s.detail}</p>
                </div>
              ),
            }))}
          />
        </div>
      </div>
    </section>
  );
}
