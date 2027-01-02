# StampuduEscrow security check

Checked on Dec 28, 2026 (the "Smart contract security check" step). This is a self-review by Claude, not an audit by an
audit firm. The contract is not deployed on any testnet yet.

## How it was checked
- Reread every externally callable function (`createMandate`, `updateMandate`, `revokeMandate`, `pay`,
  `cancel`, `release`, `releaseMany`) against a checklist: who may call it, check-effects-interactions order,
  reentrancy, rounding and overflow, block time, unusual tokens, and money that could get locked.
- Slither 0.11.6 (static analysis), `src/` code only.
- New Foundry tests in `test/StampuduEscrowSecurity.t.sol`, including a fuzz test of random pay, cancel and release sequences.
  The three finding tests below were first seen failing on the old code, then passing on the new code.

## Fixed findings
| # | Finding | Severity | Fix | Test |
|---|---|---|---|---|
| 1 | One payment that fails to release (for example a recipient blocked by USDC) made all of `releaseMany` fail, so the scheduler couldn't release any other payment. | Medium | Each payment in `releaseMany` is tried on its own; a failure is skipped and logged with the `ReleaseFailed` event. | `test_blockedRecipientDoesNotStopOtherReleases` |
| 2 | The agent could "pay" the escrow contract's own address; after the waiting period the money was locked forever. | Low | `pay` refuses the contract's own address as recipient (`BadRecipient`). The MCP server explains it to the agent. | `test_cannotPayToEscrowItself`, the anvil test in `mcp-real.test.ts` |
| 3 | If the token took a fee on transfer, the contract recorded more than actually arrived. USDC doesn't do that today, but its issuer can upgrade USDC. | Low | `pay` compares the balance before and after, and refuses when they differ (`TransferAmountMismatch`). | `test_feeOnTransferTokenIsRejected` |

## Already safe (checked, unchanged)
- Only a mandate's operator can `pay`, and only from that mandate owner's wallet; a mandate can only be created by the
  wallet owner. The operator of mandate A can't use mandate B (`test_operatorCannotUseAnotherOwnersMandate`).
- Only the owner can change or revoke a mandate and cancel a payment (`test_onlyOwnerCanChangeOrRevokeMandate`).
- `pay`, `cancel`, `release` use `nonReentrant` and change state before transferring; transfers go through `SafeERC20`.
- The per-payment and total limits are checked with 256-bit numbers, so they can't overflow.
- The books always match: contract balance = amount still held, limit left = limit - held - released
  (`testFuzz_bookkeepingStaysExact`, 256 random sequences).
- There is no admin, pause switch or upgrade: nobody (Stampudu included) can take the held money.

## Slither notes
- "arbitrary-from in transferFrom" in `pay`: a false alarm. `from` is always the mandate owner, and only the operator
  they chose can call it, within the limits they set.
- "timestamp": used for waiting periods of minutes to days; a validator shifting it by a few seconds doesn't matter.

## Remaining risks (decisions, not bugs)
- If the recipient is blocked by USDC, the payment stays held until the block is lifted; the owner can't pull it
  back after the waiting period. The scheduler keeps retrying it every round (a small gas cost).
- If the operator key (RELAYER_PRIVATE_KEY) leaks, a thief can pay up to the mandate limit; the owner only has the
  waiting period (at least 1 minute) to cancel. A longer waiting period is safer.
- A cancel sent very close to the end of the waiting period can land in a block after the deadline and be refused (`WaitingOver`).
