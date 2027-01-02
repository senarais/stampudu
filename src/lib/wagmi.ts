import { createConfig, http, injected } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { readConfig } from "@/lib/config";

const { rpcUrl } = readConfig();

/**
 * Base Sepolia (testnet) only, and only a wallet already installed in the browser (MetaMask).
 * Stampudu creates no wallet and never sees a private key: every signature happens in MetaMask.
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
