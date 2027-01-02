# Kontrak Stampudu

`StampuduEscrow` menahan USDC dari pembayaran AI agent selama masa tunggu.

- User membuat izin (mandate) untuk satu operator: batas per pembayaran, batas total, masa tunggu, tanggal habis.
- User memberi `approve` USDC ke kontrak lewat MetaMask. Private key tidak pernah keluar dari dompet.
- Operator (server MCP Stampudu) memanggil `pay`. USDC ditarik ke kontrak dan ditahan sampai `releaseAt`.
- Selama ditahan, pemilik bisa `cancel` dan uang langsung balik.
- Setelah masa tunggu habis, siapa pun (penjadwal Supabase) bisa `release` dan uang diteruskan ke penerima.

Hanya untuk testnet (Base Sepolia, USDC test).

## Tes

```bash
npm install          # mengambil @openzeppelin/contracts
cd contracts && forge test -vv
```

`lib/forge-std` adalah salinan forge-std v1.9.7 (MIT / Apache-2.0, lisensinya ikut di folder itu).
