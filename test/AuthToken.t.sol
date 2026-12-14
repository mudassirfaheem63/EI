// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AuthToken} from "../src/AuthToken.sol";

// Forge cheatcodes ka minimal interface, taake project ko koi external
// dependency (forge-std) na chahiye aur `forge test` seedha chal jaye.
interface Vm {
    function prank(address) external;
    function warp(uint256) external;
    function sign(uint256 privateKey, bytes32 digest)
        external
        pure
        returns (uint8 v, bytes32 r, bytes32 s);
    function addr(uint256 privateKey) external pure returns (address);
}

contract AuthTokenTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    AuthToken token;

    uint256 holderKey = 0xA11CE;
    address holder;
    address recipient = address(0xB0B);
    address relayer = address(0x1234); // dusra wallet jo gas dega

    function setUp() public {
        token = new AuthToken();
        holder = vm.addr(holderKey);
        token.mint(holder, 1000 * 10 ** 18);
        vm.warp(1_700_000_000); // ek fixed waqt set kar do
    }

    function _signAuthorization(
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 digest =
            token.getAuthorizationDigest(holder, recipient, value, validAfter, validBefore, nonce);
        return vm.sign(holderKey, digest);
    }

    /// Asal flow: holder sign karta hai, DUSRA wallet (relayer) submit
    /// karke gas deta hai, balance holder se recipient ko chala jata hai.
    function testRelayerSubmitsAuthorization() public {
        uint256 value = 100 * 10 ** 18;
        uint256 validAfter = block.timestamp - 10;
        uint256 validBefore = block.timestamp + 3600;
        bytes32 nonce = keccak256("nonce-1");
        (uint8 v, bytes32 r, bytes32 s) = _signAuthorization(value, validAfter, validBefore, nonce);

        vm.prank(relayer);
        token.transferWithAuthorization(
            holder, recipient, value, validAfter, validBefore, nonce, v, r, s
        );

        require(token.balanceOf(holder) == 900 * 10 ** 18, "holder ka balance 900 hona chahiye");
        require(token.balanceOf(recipient) == 100 * 10 ** 18, "recipient ka balance 100 hona chahiye");
        require(token.authorizationState(holder, nonce), "nonce used mark hona chahiye");
    }

    /// Wohi authorization dobara submit karo to revert — sirf ek dafa.
    function testReplayReverts() public {
        uint256 value = 100 * 10 ** 18;
        uint256 validAfter = block.timestamp - 10;
        uint256 validBefore = block.timestamp + 3600;
        bytes32 nonce = keccak256("nonce-2");
        (uint8 v, bytes32 r, bytes32 s) = _signAuthorization(value, validAfter, validBefore, nonce);

        vm.prank(relayer);
        token.transferWithAuthorization(
            holder, recipient, value, validAfter, validBefore, nonce, v, r, s
        );

        vm.prank(relayer);
        try token.transferWithAuthorization(
            holder, recipient, value, validAfter, validBefore, nonce, v, r, s
        ) {
            revert("dobara submit revert hona chahiye tha");
        } catch {
            // Expected: AuthorizationAlreadyUsed.
        }
        require(token.balanceOf(recipient) == 100 * 10 ** 18, "balance sirf ek dafa badhna chahiye");
    }

    /// Validity window guzar jaye to authorization expire, revert.
    function testExpiredAuthorizationReverts() public {
        uint256 value = 100 * 10 ** 18;
        uint256 validAfter = block.timestamp - 3600;
        uint256 validBefore = block.timestamp - 10; // pehle hi guzar chuka
        bytes32 nonce = keccak256("nonce-3");
        (uint8 v, bytes32 r, bytes32 s) = _signAuthorization(value, validAfter, validBefore, nonce);

        vm.prank(relayer);
        try token.transferWithAuthorization(
            holder, recipient, value, validAfter, validBefore, nonce, v, r, s
        ) {
            revert("expired authorization revert honi chahiye thi");
        } catch {
            // Expected: AuthorizationExpired.
        }
        require(token.balanceOf(recipient) == 0, "expired par balance nahi badhna chahiye");
    }

    /// Ghalat signer ki signature reject hoti hai.
    function testWrongSignerReverts() public {
        uint256 value = 100 * 10 ** 18;
        uint256 validAfter = block.timestamp - 10;
        uint256 validBefore = block.timestamp + 3600;
        bytes32 nonce = keccak256("nonce-4");
        bytes32 digest =
            token.getAuthorizationDigest(holder, recipient, value, validAfter, validBefore, nonce);
        // Holder ki bajaye kisi aur ki key se sign karo.
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, digest);

        vm.prank(relayer);
        try token.transferWithAuthorization(
            holder, recipient, value, validAfter, validBefore, nonce, v, r, s
        ) {
            revert("ghalat signature revert honi chahiye thi");
        } catch {
            // Expected: InvalidSignature.
        }
    }
}
