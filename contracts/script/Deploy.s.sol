// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StampuduEscrow} from "../src/StampuduEscrow.sol";

/// @notice Deploys the contract on Base Sepolia. The test USDC address comes from the USDC_ADDRESS env.
/// Run it yourself with the key from GitHub Secrets, for example:
/// forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC_URL --broadcast
contract Deploy is Script {
    function run() external returns (StampuduEscrow escrow) {
        address usdc = vm.envAddress("USDC_ADDRESS");
        require(block.chainid == 84532, "Base Sepolia only");
        vm.startBroadcast();
        escrow = new StampuduEscrow(IERC20(usdc));
        vm.stopBroadcast();
        console.log("StampuduEscrow:", address(escrow));
    }
}
