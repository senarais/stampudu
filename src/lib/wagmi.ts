import { createConfig, http, injected } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { readConfig } from "@/lib/config";

const { rpcUrl } = readConfig();

/**
 * Hanya Base Sepolia (testnet) dan hanya dompet yang sudah terpasang di browser (MetaMask).
 * Stampudu tidak membuat dompet dan tidak pernah melihat private key: semua tanda tangan terjadi di MetaMask.
 */
export const wagmiConfig = createConfig({
  chains: [baseSepolia],
  connectors: [injected({ target: "metaMask" })],
  transports: { [baseSepolia.id]: http(rpcUrl) },
  ssr: true,
});

export const erc20BalanceAbi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
