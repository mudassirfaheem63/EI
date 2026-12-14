// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AuthToken} from "../src/AuthToken.sol";

// Forge cheatcodes ka minimal interface (forge-std ki dependency
// ke baghair deploy script chalane ke liye).
interface Vm {
    function startBroadcast() external;
    function stopBroadcast() external;
    function envAddress(string calldata) external view returns (address);
}

contract DeployAuthToken {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    function run() public returns (address token) {
        address deployer = vm.envAddress("DEPLOYER_ADDRESS");

        vm.startBroadcast();
        AuthToken authToken = new AuthToken();
        // Holder (deployer) ko 1000 AUTH de do, taake wo authorization
        // sign karke transfer kar sake.
        authToken.mint(deployer, 1000 * 10 ** 18);
        vm.stopBroadcast();

        return address(authToken);
    }
}
