// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title StampuduEscrow
/// @notice Menahan pembayaran AI agent selama masa tunggu supaya pemilik dompet masih bisa membatalkannya.
/// @dev Uang tidak pernah dipegang platform: USDC ditarik dari dompet pemilik hanya saat agent membayar,
///      lalu ditahan di kontrak ini sampai dibatalkan (balik ke pemilik) atau diteruskan (ke penerima).
contract StampuduEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Held,
        Cancelled,
        Released
    }

    struct Mandate {
        address owner;
        address operator;
        uint128 maxPerPayment;
        uint128 totalLimit;
        uint128 spent;
        uint64 delay;
        uint64 expiresAt;
        bool active;
    }

    struct Payment {
        uint256 mandateId;
        address payer;
        address recipient;
        uint128 amount;
        uint64 createdAt;
        uint64 releaseAt;
        Status status;
        bytes32 memo;
    }

    /// @notice Masa tunggu paling pendek (1 menit, supaya demo bisa cepat) dan paling panjang (30 hari).
    uint64 public constant MIN_DELAY = 60;
    uint64 public constant MAX_DELAY = 30 days;

    IERC20 public immutable token;

    uint256 public mandateCount;
    uint256 public paymentCount;

    mapping(uint256 => Mandate) public mandates;
    mapping(uint256 => Payment) public payments;

    event MandateCreated(
        uint256 indexed mandateId,
        address indexed owner,
        address indexed operator,
        uint128 maxPerPayment,
        uint128 totalLimit,
        uint64 delay,
        uint64 expiresAt
    );
    event MandateUpdated(uint256 indexed mandateId, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt);
    event MandateRevoked(uint256 indexed mandateId);
    event PaymentHeld(
        uint256 indexed paymentId,
        uint256 indexed mandateId,
        address indexed payer,
        address recipient,
        uint128 amount,
        uint64 releaseAt,
        bytes32 memo
    );
    event PaymentCancelled(uint256 indexed paymentId, address indexed payer, uint128 amount);
    event PaymentReleased(uint256 indexed paymentId, address indexed recipient, uint128 amount);
    /// @notice releaseMany melewati pembayaran yang gagal diteruskan (misalnya penerima diblokir token) tanpa menggagalkan sisanya.
    event ReleaseFailed(uint256 indexed paymentId);

    error ZeroAddress();
    error BadDelay();
    error BadLimits();
    error NotOwner();
    error NotOperator();
    error MandateInactive();
    error MandateExpired();
    error OverPerPaymentLimit();
    error OverTotalLimit();
    error ZeroAmount();
    error NotHeld();
    error StillWaiting();
    error WaitingOver();
    error BadRecipient();
    error TransferAmountMismatch();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ---------------------------------------------------------------- izin (mandate)

    function createMandate(address operator, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt)
        external
        returns (uint256 mandateId)
    {
        if (operator == address(0)) revert ZeroAddress();
        _checkTerms(maxPerPayment, totalLimit, delay, expiresAt);
        mandateId = ++mandateCount;
        mandates[mandateId] = Mandate({
            owner: msg.sender,
            operator: operator,
            maxPerPayment: maxPerPayment,
            totalLimit: totalLimit,
            spent: 0,
            delay: delay,
            expiresAt: expiresAt,
            active: true
        });
        emit MandateCreated(mandateId, msg.sender, operator, maxPerPayment, totalLimit, delay, expiresAt);
    }

    /// @notice Ubah batas atau masa tunggu. Berlaku untuk pembayaran berikutnya, bukan yang sudah ditahan.
    function updateMandate(uint256 mandateId, uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt)
        external
    {
        Mandate storage m = mandates[mandateId];
        if (m.owner != msg.sender) revert NotOwner();
        if (!m.active) revert MandateInactive();
        _checkTerms(maxPerPayment, totalLimit, delay, expiresAt);
        if (totalLimit < m.spent) revert BadLimits();
        m.maxPerPayment = maxPerPayment;
        m.totalLimit = totalLimit;
        m.delay = delay;
        m.expiresAt = expiresAt;
        emit MandateUpdated(mandateId, maxPerPayment, totalLimit, delay, expiresAt);
    }

    /// @notice Cabut izin. Agent tidak bisa bayar lagi; pembayaran yang sudah ditahan tetap bisa dibatalkan.
    function revokeMandate(uint256 mandateId) external {
        Mandate storage m = mandates[mandateId];
        if (m.owner != msg.sender) revert NotOwner();
        if (!m.active) revert MandateInactive();
        m.active = false;
        emit MandateRevoked(mandateId);
    }

    // ---------------------------------------------------------------- pembayaran

    /// @notice Dipanggil operator (server MCP) saat AI agent membayar. Uang ditarik dan ditahan.
    function pay(uint256 mandateId, address recipient, uint128 amount, bytes32 memo)
        external
        nonReentrant
        returns (uint256 paymentId)
    {
        Mandate storage m = mandates[mandateId];
        if (m.operator != msg.sender) revert NotOperator();
        if (!m.active) revert MandateInactive();
        if (block.timestamp >= m.expiresAt) revert MandateExpired();
        if (recipient == address(0)) revert ZeroAddress();
        // Uang yang "dibayar" ke kontrak ini sendiri tidak akan pernah bisa keluar lagi.
        if (recipient == address(this)) revert BadRecipient();
        if (amount == 0) revert ZeroAmount();
        if (amount > m.maxPerPayment) revert OverPerPaymentLimit();
        if (uint256(m.spent) + amount > m.totalLimit) revert OverTotalLimit();

        m.spent += amount;
        uint64 releaseAt = uint64(block.timestamp) + m.delay;
        paymentId = ++paymentCount;
        payments[paymentId] = Payment({
            mandateId: mandateId,
            payer: m.owner,
            recipient: recipient,
            amount: amount,
            createdAt: uint64(block.timestamp),
            releaseAt: releaseAt,
            status: Status.Held,
            memo: memo
        });

        // Kontrak hanya mencatat `amount`; kalau token memotong biaya saat transfer, kas kontrak akan kurang dari catatannya.
        uint256 balanceBefore = token.balanceOf(address(this));
        token.safeTransferFrom(m.owner, address(this), amount);
        if (token.balanceOf(address(this)) - balanceBefore != amount) revert TransferAmountMismatch();
        emit PaymentHeld(paymentId, mandateId, m.owner, recipient, amount, releaseAt, memo);
    }

    /// @notice Pemilik membatalkan pembayaran yang masih ditahan. Uang langsung balik ke dompetnya.
    function cancel(uint256 paymentId) external nonReentrant {
        Payment storage p = payments[paymentId];
        if (p.status != Status.Held) revert NotHeld();
        if (p.payer != msg.sender) revert NotOwner();
        if (block.timestamp >= p.releaseAt) revert WaitingOver();

        p.status = Status.Cancelled;
        mandates[p.mandateId].spent -= p.amount;
        token.safeTransfer(p.payer, p.amount);
        emit PaymentCancelled(paymentId, p.payer, p.amount);
    }

    /// @notice Teruskan pembayaran yang masa tunggunya sudah habis. Boleh dipanggil siapa saja.
    function release(uint256 paymentId) public nonReentrant {
        Payment storage p = payments[paymentId];
        if (p.status != Status.Held) revert NotHeld();
        if (block.timestamp < p.releaseAt) revert StillWaiting();

        p.status = Status.Released;
        token.safeTransfer(p.recipient, p.amount);
        emit PaymentReleased(paymentId, p.recipient, p.amount);
    }

    /// @notice Versi banyak sekaligus untuk penjadwal. Yang belum waktunya atau sudah selesai dilewati.
    /// @dev Satu pembayaran yang gagal diteruskan (penerima diblokir token, dsb.) tidak boleh menahan yang lain,
    ///      jadi tiap pembayaran dicoba lewat panggilan terpisah dan kegagalannya dicatat sebagai ReleaseFailed.
    function releaseMany(uint256[] calldata paymentIds) external returns (uint256 released) {
        for (uint256 i; i < paymentIds.length; ++i) {
            uint256 id = paymentIds[i];
            Payment storage p = payments[id];
            if (p.status == Status.Held && block.timestamp >= p.releaseAt) {
                try this.release(id) {
                    ++released;
                } catch {
                    emit ReleaseFailed(id);
                }
            }
        }
    }

    // ---------------------------------------------------------------- baca

    function getMandate(uint256 mandateId) external view returns (Mandate memory) {
        return mandates[mandateId];
    }

    function getPayment(uint256 paymentId) external view returns (Payment memory) {
        return payments[paymentId];
    }

    function remaining(uint256 mandateId) external view returns (uint128) {
        Mandate storage m = mandates[mandateId];
        return m.totalLimit - m.spent;
    }

    function _checkTerms(uint128 maxPerPayment, uint128 totalLimit, uint64 delay, uint64 expiresAt) private view {
        if (delay < MIN_DELAY || delay > MAX_DELAY) revert BadDelay();
        if (maxPerPayment == 0 || totalLimit == 0 || maxPerPayment > totalLimit) revert BadLimits();
        if (expiresAt <= block.timestamp) revert MandateExpired();
    }
}
