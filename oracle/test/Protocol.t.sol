// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Protocol} from "../contracts/Protocol.sol";
import {TestBase} from "./TestBase.sol";

contract ProtocolTest is TestBase {
    function params() internal pure returns (Protocol.Params memory p) {
        p = Protocol.Params(
            keccak256("test-spec"),
            keccak256("test-question"),
            keccak256("test-rules"),
            keccak256("test-schema"),
            keccak256("test-profile"),
            3,
            0,
            1000,
            1,
            100,
            200,
            300,
            400,
            10,
            500
        );
    }

    function testSharedGoldenVector() public {
        string memory json = vm.readFile("vectors/r1.json");
        (address[4] memory ops, uint256[4] memory keys) = operators();
        bytes32 cfg = Protocol.config(ops);
        bytes32 sep = Protocol.domain(31337, address(0x1000), keccak256("test-deployment"));
        bytes32 env =
            Protocol.envelope(params(), 31337, address(0x1000), keccak256("test-deployment"), address(0x2000), 0, cfg);
        bytes32 rid = Protocol.requestId(sep, address(0x2000), 0, env);
        Protocol.Report memory r = Protocol.Report(
            rid,
            keccak256("test-spec"),
            keccak256("test-schema"),
            keccak256("test-profile"),
            Protocol.POLICY,
            cfg,
            1,
            3,
            1,
            bytes32(uint256(42)),
            keccak256("test-evidence"),
            300
        );
        eq(cfg, vm.parseJsonBytes32(json, ".expected.configuration"));
        eq(sep, vm.parseJsonBytes32(json, ".expected.separator"));
        eq(Protocol.constraints(params()), vm.parseJsonBytes32(json, ".expected.constraints"));
        eq(env, vm.parseJsonBytes32(json, ".expected.envelope"));
        eq(rid, vm.parseJsonBytes32(json, ".expected.requestId"));
        eq(Protocol.resultHash(r), vm.parseJsonBytes32(json, ".expected.result"));
        bytes32 dg = Protocol.reportDigest(sep, r);
        eq(dg, vm.parseJsonBytes32(json, ".expected.digest"));
        eq(keccak256(signature(keys[0], dg)), keccak256(vm.parseJsonBytes(json, ".expected.signatures[0]")));
    }

    function testFuzzNonceSeparation(uint256 a, uint256 b) public pure {
        if (a == b) return;
        require(
            Protocol.requestId(bytes32(uint256(1)), address(2), a, bytes32(uint256(3)))
                != Protocol.requestId(bytes32(uint256(1)), address(2), b, bytes32(uint256(3))),
            "nonce collision"
        );
    }
}
