// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StampuduEscrow} from "../src/StampuduEscrow.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract StampuduEscrowTest is Test {
    StampuduEscrow escrow;
    MockUSDC usdc;

    address owner = makeAddr("owner");
    address operator = makeAddr("operator");
    address shop = makeAddr("shop");
    address stranger = makeAddr("stranger");

    uint128 constant USD = 1e6;
    uint64 constant DAY = 1 days;
    uint256 mandateId;

    function setUp() public {
        usdc = new MockUSDC();
        escrow = new StampuduEscrow(usdc);
        usdc.mint(owner, 1_000 * USD);
        vm.startPrank(owner);
        usdc.approve(address(escrow), type(uint256).max);
        mandateId = escrow.createMandate(operator, 50 * USD, 200 * USD, DAY, uint64(block.timestamp + 30 days));
        vm.stopPrank();
    }

    function _pay(uint128 amount) internal returns (uint256 id) {
        vm.prank(operator);
        id = escrow.pay(mandateId, shop, amount, bytes32("order-1"));
    }

    // alur ditahan lalu dibatalkan
    function test_cancelReturnsMoneyToOwner() public {
        uint256 id = _pay(30 * USD);
        assertEq(usdc.balanceOf(address(escrow)), 30 * USD);
        assertEq(usdc.balanceOf(owner), 970 * USD);

        vm.warp(block.timestamp + DAY - 1);
        vm.prank(owner);
        escrow.cancel(id);

        assertEq(usdc.balanceOf(owner), 1_000 * USD);
        assertEq(usdc.balanceOf(shop), 0);
        assertEq(uint8(escrow.getPayment(id).status), uint8(StampuduEscrow.Status.Cancelled));
        assertEq(escrow.remaining(mandateId), 200 * USD, "budget dikembalikan");
    }

    // alur didiamkan lalu diteruskan
    function test_releaseAfterWaitingPeriod() public {
        uint256 id = _pay(30 * USD);
        vm.warp(block.timestamp + DAY);
        vm.prank(stranger);
        escrow.release(id);
        assertEq(usdc.balanceOf(shop), 30 * USD);
        assertEq(uint8(escrow.getPayment(id).status), uint8(StampuduEscrow.Status.Released));
    }

    function test_cannotReleaseEarly() public {
        uint256 id = _pay(10 * USD);
        vm.warp(block.timestamp + DAY - 1);
        vm.expectRevert(StampuduEscrow.StillWaiting.selector);
        escrow.release(id);
    }

    function test_cannotCancelAfterWaitingOver() public {
        uint256 id = _pay(10 * USD);
        vm.warp(block.timestamp + DAY);
        vm.prank(owner);
        vm.expectRevert(StampuduEscrow.WaitingOver.selector);
        escrow.cancel(id);
    }

    function test_onlyOwnerCanCancel() public {
        uint256 id = _pay(10 * USD);
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.NotOwner.selector);
        escrow.cancel(id);
        vm.prank(stranger);
        vm.expectRevert(StampuduEscrow.NotOwner.selector);
        escrow.cancel(id);
    }

    function test_cannotCancelTwiceOrReleaseCancelled() public {
        uint256 id = _pay(10 * USD);
        vm.startPrank(owner);
        escrow.cancel(id);
        vm.expectRevert(StampuduEscrow.NotHeld.selector);
        escrow.cancel(id);
        vm.stopPrank();
        vm.warp(block.timestamp + DAY);
        vm.expectRevert(StampuduEscrow.NotHeld.selector);
        escrow.release(id);
    }

    function test_onlyOperatorCanPay() public {
        vm.prank(stranger);
        vm.expectRevert(StampuduEscrow.NotOperator.selector);
        escrow.pay(mandateId, shop, 1 * USD, bytes32(0));
    }

    function test_limitsAreEnforced() public {
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.OverPerPaymentLimit.selector);
        escrow.pay(mandateId, shop, 51 * USD, bytes32(0));

        for (uint256 i; i < 4; ++i) _pay(50 * USD);
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.OverTotalLimit.selector);
        escrow.pay(mandateId, shop, 1 * USD, bytes32(0));
    }

    function test_revokedOrExpiredMandateCannotPay() public {
        vm.warp(block.timestamp + 30 days);
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.MandateExpired.selector);
        escrow.pay(mandateId, shop, 1 * USD, bytes32(0));

        vm.prank(owner);
        uint256 m2 = escrow.createMandate(operator, 5 * USD, 10 * USD, 60, uint64(block.timestamp + 1 days));
        vm.prank(owner);
        escrow.revokeMandate(m2);
        vm.prank(operator);
        vm.expectRevert(StampuduEscrow.MandateInactive.selector);
        escrow.pay(m2, shop, 1 * USD, bytes32(0));
    }

    function test_heldPaymentCanBeCancelledAfterRevoke() public {
        uint256 id = _pay(10 * USD);
        vm.startPrank(owner);
        escrow.revokeMandate(mandateId);
        escrow.cancel(id);
        vm.stopPrank();
        assertEq(usdc.balanceOf(owner), 1_000 * USD);
    }

    function test_updateDelayOnlyAffectsNewPayments() public {
        uint256 first = _pay(10 * USD);
        vm.prank(owner);
        escrow.updateMandate(mandateId, 50 * USD, 200 * USD, 2 hours, uint64(block.timestamp + 30 days));
        uint256 second = _pay(10 * USD);
        assertEq(escrow.getPayment(first).releaseAt, block.timestamp + DAY);
        assertEq(escrow.getPayment(second).releaseAt, block.timestamp + 2 hours);
    }

    function test_badTermsRejected() public {
        vm.startPrank(owner);
        vm.expectRevert(StampuduEscrow.BadDelay.selector);
        escrow.createMandate(operator, 1, 2, 59, uint64(block.timestamp + 1));
        vm.expectRevert(StampuduEscrow.BadLimits.selector);
        escrow.createMandate(operator, 3, 2, 60, uint64(block.timestamp + 1));
        vm.expectRevert(StampuduEscrow.ZeroAddress.selector);
        escrow.createMandate(address(0), 1, 2, 60, uint64(block.timestamp + 1));
        vm.stopPrank();
        vm.prank(stranger);
        vm.expectRevert(StampuduEscrow.NotOwner.selector);
        escrow.updateMandate(mandateId, 1, 2, 60, uint64(block.timestamp + 1));
    }

    function test_releaseManySkipsIneligible() public {
        uint256 a = _pay(10 * USD);
        uint256 b = _pay(20 * USD);
        vm.warp(block.timestamp + 1 hours);
        uint256 c = _pay(5 * USD);
        vm.prank(owner);
        escrow.cancel(b);
        vm.warp(block.timestamp + DAY - 1 hours);
        uint256[] memory ids = new uint256[](3);
        (ids[0], ids[1], ids[2]) = (a, b, c);
        assertEq(escrow.releaseMany(ids), 1);
        assertEq(usdc.balanceOf(shop), 10 * USD);
    }

    function testFuzz_moneyIsConserved(uint128 amount, bool doCancel) public {
        amount = uint128(bound(amount, 1, 50 * USD));
        uint256 id = _pay(amount);
        if (doCancel) {
            vm.prank(owner);
            escrow.cancel(id);
        } else {
            vm.warp(block.timestamp + DAY);
            escrow.release(id);
        }
        assertEq(usdc.balanceOf(owner) + usdc.balanceOf(shop) + usdc.balanceOf(address(escrow)), 1_000 * USD);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }
}
