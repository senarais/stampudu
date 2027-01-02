// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StampuduEscrow} from "../src/StampuduEscrow.sol";

/// @notice Pasang kontrak di Base Sepolia. Alamat USDC test diambil dari env USDC_ADDRESS.
/// Jalankan sendiri dengan key dari GitHub Secrets, misalnya:
/// forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC_URL --broadcast
contract Deploy is Script {
    function run() external returns (StampuduEscrow escrow) {
        address usdc = vm.envAddress("USDC_ADDRESS");
        require(block.chainid == 84532, "hanya Base Sepolia");
        vm.startBroadcast();
        escrow = new StampuduEscrow(IERC20(usdc));
        vm.stopBroadcast();
        console.log("StampuduEscrow:", address(escrow));
    }
}
