/**
 * Refusals from the MCP server are written for the AI agent that reads them.
 * On the page (the "Try paying as the agent" log) the same refusal is shown in words for the wallet owner.
 */
const ID: [RegExp, string][] = [
  [/per-payment limit/i, "The amount is above the per-payment limit you set."],
  [/left of the total budget/i, "The amount is above what is left of the mandate's total limit."],
  [/more than 0/i, "The amount must be more than 0."],
  [/permission has expired/i, "The automatic payment mandate has expired. Create a new one."],
  [/revoked this spending permission/i, "This automatic payment mandate was revoked."],
  [/not approved enough USDC/i, "Not enough USDC is approved for Stampudu yet."],
  [/does not have enough USDC/i, "The wallet doesn't have enough USDC."],
  [/escrow contract itself/i, "The recipient can't be the Stampudu contract itself."],
  [/different amount than requested/i, "The token moved a different amount than requested, so the payment was stopped."],
  [/recipient address is not valid/i, "The recipient address is not valid."],
  [/not the operator/i, "This Stampudu server is not the operator of that mandate."],
  [/permission does not exist/i, "There is no mandate with that number."],
  [/note is too long/i, "The note is too long, 31 characters at most."],
  [/token is not valid or was revoked/i, "The agent token is unknown or was revoked."],
  [/real mode is not set up/i, "Live mode is not set up on this server yet."],
  [/could not be sent to Base Sepolia|could not finish this request|cannot check agent tokens/i, "The server can't process this right now. Try again in a moment."],
  [/transaction failed on Base Sepolia/i, "The payment transaction failed on Base Sepolia."],
  [/could not read it back/i, "The payment was sent but couldn't be read back yet. Check the list in a moment."],
  [/recipient|address/i, "The recipient address must be 0x followed by 40 characters."],
  [/amount_usdc|amount/i, "The amount must be a number, for example 4.20."],
];

export function agentErrorToPlain(text: string): string {
  for (const [re, id] of ID) if (re.test(text)) return id;
  return "The server refused this request.";
}
