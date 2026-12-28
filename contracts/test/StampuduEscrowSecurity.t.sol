// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StampuduEscrow} from "../src/StampuduEscrow.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {BlockingUSDC, FeeUSDC} from "./mocks/TrickyTokens.sol";

/// @notice Tes dari cek keamanan kontrak (Langkah Lain: "Cek keamanan smart contract").
contract StampuduEscrowSecurityTest is Test {
    address owner = makeAddr("owner");
    address operator = makeAddr("operator");
    address shop = makeAddr("shop");
    address badShop = makeAddr("badShop");
    address stranger = makeAddr("stranger");

    uint128 constant USD = 1e6;
    uint64 constant DAY = 1 days;

    event ReleaseFailed(uint256 indexed paymentId);

    function _setup(address token) internal returns (StampuduEscrow escrow, uint256 mandateId) {
        escrow = new StampuduEscrow(MockUSDC(token));
        MockUSDC(token).mint(owner, 1_000 * USD);
        vm.startPrank(owner);
        MockUSDC(token).approve(address(escrow), type(uint256).max);
        mandateId = escrow.createMandate(operator, 100 * USD, 500 * USD, DAY, uint64(block.timestamp + 30 days));
        vm.stopPrank();
    }

    // Temuan 1: uang yang dibayar ke alamat kontrak sendiri akan terkunci selamanya.
    function test_cannotPayToEscrowItself() public {
        MockUSDC usdc = new MockUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(usdc));
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.BadRecipient.selector);
        escrow.pay(mandateId, address(escrow), 10 * USD, bytes32(0));
        assertEq(usdc.balanceOf(owner), 1_000 * USD);
        assertEq(escrow.remaining(mandateId), 500 * USD);
    }

    // Temuan 2: token yang memotong biaya saat transfer membuat kas kontrak kurang dari catatannya.
    function test_feeOnTransferTokenIsRejected() public {
        FeeUSDC fee = new FeeUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(fee));
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.TransferAmountMismatch.selector);
        escrow.pay(mandateId, shop, 10 * USD, bytes32(0));
        assertEq(fee.balanceOf(owner), 1_000 * USD);
        assertEq(fee.balanceOf(address(escrow)), 0);
    }

    // Temuan 3: satu penerima yang diblokir token tidak boleh menahan penerusan pembayaran lain.
    function test_blockedRecipientDoesNotStopOtherReleases() public {
        BlockingUSDC usdc = new BlockingUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(usdc));
        vm.startPrank(operator);
        uint256 good = escrow.pay(mandateId, shop, 30 * USD, bytes32("a"));
        uint256 bad = escrow.pay(mandateId, badShop, 20 * USD, bytes32("b"));
        uint256 good2 = escrow.pay(mandateId, shop, 5 * USD, bytes32("c"));
        vm.stopPrank();
        usdc.setBlocked(badShop, true);
        vm.warp(block.timestamp + DAY);

        uint256[] memory ids = new uint256[](3);
        (ids[0], ids[1], ids[2]) = (good, bad, good2);
        vm.expectEmit(true, false, false, false, address(escrow));
        emit ReleaseFailed(bad);
        vm.prank(stranger);
        assertEq(escrow.releaseMany(ids), 2);

        assertEq(usdc.balanceOf(shop), 35 * USD);
        assertEq(usdc.balanceOf(address(escrow)), 20 * USD);
        assertEq(uint8(escrow.getPayment(good).status), uint8(StampuduEscrow.Status.Released));
        assertEq(uint8(escrow.getPayment(bad).status), uint8(StampuduEscrow.Status.Held));

        // Begitu penerima tidak diblokir lagi, pembayaran itu bisa diteruskan seperti biasa.
        usdc.setBlocked(badShop, false);
        escrow.release(bad);
        assertEq(usdc.balanceOf(badShop), 20 * USD);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_releaseManyIgnoresDuplicateAndUnknownIds() public {
        MockUSDC usdc = new MockUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(usdc));
        vm.prank(operator);
        uint256 id = escrow.pay(mandateId, shop, 40 * USD, bytes32(0));
        vm.warp(block.timestamp + DAY);
        uint256[] memory ids = new uint256[](4);
        (ids[0], ids[1], ids[2], ids[3]) = (id, id, 999, 0);
        assertEq(escrow.releaseMany(ids), 1);
        assertEq(usdc.balanceOf(shop), 40 * USD);
    }

    function test_onlyOwnerCanChangeOrRevokeMandate() public {
        MockUSDC usdc = new MockUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(usdc));
        address[2] memory others = [operator, stranger];
        for (uint256 i; i < others.length; ++i) {
            vm.startPrank(others[i]);
            vm.expectRevert(StampuduEscrow.NotOwner.selector);
            escrow.updateMandate(mandateId, 500 * USD, 500 * USD, 60, uint64(block.timestamp + 60 days));
            vm.expectRevert(StampuduEscrow.NotOwner.selector);
            escrow.revokeMandate(mandateId);
            vm.stopPrank();
        }
    }

    // Operator satu izin tidak bisa memakai izin milik orang lain, walau keduanya menyetujui kontrak yang sama.
    function test_operatorCannotUseAnotherOwnersMandate() public {
        MockUSDC usdc = new MockUSDC();
        (StampuduEscrow escrow,) = _setup(address(usdc));
        usdc.mint(stranger, 100 * USD);
        vm.startPrank(stranger);
        usdc.approve(address(escrow), type(uint256).max);
        uint256 other = escrow.createMandate(stranger, 50 * USD, 50 * USD, DAY, uint64(block.timestamp + DAY));
        vm.stopPrank();
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.NotOperator.selector);
        escrow.pay(other, shop, 10 * USD, bytes32(0));
        assertEq(usdc.balanceOf(stranger), 100 * USD);
    }

    /// Urutan acak bayar, batal dan terus: kas kontrak selalu sama dengan jumlah yang masih ditahan,
    /// dan sisa batas izin selalu sama dengan batas dikurangi yang ditahan dan yang sudah diteruskan.
    function testFuzz_bookkeepingStaysExact(uint128[6] memory amounts, uint8 cancelMask, uint8 releaseMask) public {
        MockUSDC usdc = new MockUSDC();
        (StampuduEscrow escrow, uint256 mandateId) = _setup(address(usdc));
        uint256[6] memory ids;
        uint256 count;
        for (uint256 i; i < 6; ++i) {
            uint128 a = uint128(bound(amounts[i], 1, 80 * USD));
            if (escrow.remaining(mandateId) < a) break;
            vm.prank(operator);
            ids[count++] = escrow.pay(mandateId, shop, a, bytes32(i));
        }
        for (uint256 i; i < count; ++i) {
            if (cancelMask & (1 << i) != 0) {
                vm.prank(owner);
                escrow.cancel(ids[i]);
            }
        }
        vm.warp(block.timestamp + DAY);
        for (uint256 i; i < count; ++i) {
            if (releaseMask & (1 << i) != 0 && escrow.getPayment(ids[i]).status == StampuduEscrow.Status.Held) escrow.release(ids[i]);
        }
        uint256 held;
        uint256 released;
        for (uint256 i; i < count; ++i) {
            StampuduEscrow.Payment memory p = escrow.getPayment(ids[i]);
            if (p.status == StampuduEscrow.Status.Held) held += p.amount;
            if (p.status == StampuduEscrow.Status.Released) released += p.amount;
        }
        assertEq(usdc.balanceOf(address(escrow)), held);
        assertEq(usdc.balanceOf(shop), released);
        assertEq(usdc.balanceOf(owner), 1_000 * USD - held - released);
        assertEq(escrow.remaining(mandateId), 500 * USD - held - released);
    }
}
