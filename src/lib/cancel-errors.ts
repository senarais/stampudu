/** Why the contract refused cancel(), in plain words. Null when it's none of these. */
export function cancelRevertMessage(e: unknown): string | null {
  const msg = e instanceof Error ? `${e.message} ${(e as { shortMessage?: string }).shortMessage ?? ""}` : String(e);
  if (/NotOwner/.test(msg)) return "Only the wallet that paid can cancel. Check which MetaMask account is active.";
  if (/WaitingOver/.test(msg)) return "The waiting period is over, so this payment can no longer be cancelled.";
  if (/NotHeld/.test(msg)) return "This payment is no longer held (it was cancelled or released).";
  return null;
}
