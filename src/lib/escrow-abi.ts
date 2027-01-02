import { parseAbi } from "viem";

/** The part of the StampuduEscrow ABI used by the website and the MCP server. Source: contracts/src/StampuduEscrow.sol */
export const escrowAbi = parseAbi([
  "struct Mandate { address owner; address operator; uint128 maxPerPayment; uint128 totalLimit; uint128 spent; uint64 delay; uint64 expiresAt; bool active; }",
  "struct Payment { uint256 mandateId; address payer; address recipient; uint128 amount; uint64 createdAt; uint64 releaseAt; uint8 status; bytes32 memo; }",
  "function createMandate(address operator, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt) returns (uint256)",
  "function pay(uint256 mandateId, address recipient, uint128 amount, bytes32 memo) returns (uint256)",
  "function updateMandate(uint256 mandateId, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt)",
  "function revokeMandate(uint256 mandateId)",
  "function cancel(uint256 paymentId)",
  "function release(uint256 paymentId)",
  "function releaseMany(uint256[] paymentIds) returns (uint256)",
  "function getMandate(uint256 mandateId) view returns (Mandate)",
  "function getPayment(uint256 paymentId) view returns (Payment)",
  "function remaining(uint256 mandateId) view returns (uint128)",
  "function token() view returns (address)",
  "event MandateCreated(uint256 indexed mandateId, address indexed owner, address indexed operator, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt)",
  "event MandateUpdated(uint256 indexed mandateId, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt)",
  "event MandateRevoked(uint256 indexed mandateId)",
  "event PaymentCancelled(uint256 indexed paymentId, address indexed payer, uint128 amount)",
  "event PaymentReleased(uint256 indexed paymentId, address indexed recipient, uint128 amount)",
  "event ReleaseFailed(uint256 indexed paymentId)",
  "event PaymentHeld(uint256 indexed paymentId, uint256 indexed mandateId, address indexed payer, address recipient, uint128 amount, uint64 releaseAt, bytes32 memo)",
  "error ZeroAddress()",
  "error BadDelay()",
  "error BadLimits()",
  "error NotOwner()",
  "error NotOperator()",
  "error MandateInactive()",
  "error MandateExpired()",
  "error OverPerPaymentLimit()",
  "error OverTotalLimit()",
  "error ZeroAmount()",
  "error NotHeld()",
  "error StillWaiting()",
  "error WaitingOver()",
  "error BadRecipient()",
  "error TransferAmountMismatch()",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
]);

/** Status in the contract: 0 None, 1 Held, 2 Cancelled, 3 Released. */
export const STATUS_NAMES = ["none", "held", "cancelled", "released"] as const;
export type ChainStatus = (typeof STATUS_NAMES)[number];
