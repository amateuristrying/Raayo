// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Protocol} from "../contracts/Protocol.sol";
import {RaayoOracle} from "../contracts/RaayoOracle.sol";
import {TestBase, Vm} from "./TestBase.sol";

contract OracleTest is TestBase {
    RaayoOracle internal oracle;
    Protocol.Params internal p;
    uint256[4] internal keys;
    bytes32 internal rid;

    function setUp() public {
        vm.warp(1);
        (address[4] memory ops, uint256[4] memory ks) = operators();
        keys = ks;
        oracle = new RaayoOracle(ops, keccak256("local-test"));
        p = Protocol.Params(
            keccak256("spec"),
            keccak256("question"),
            keccak256("rules"),
            keccak256("schema"),
            keccak256("profile"),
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
        rid = oracle.createRequest(p, 0);
    }

    function report(uint256 value) internal view returns (Protocol.Report memory) {
        return Protocol.Report(
            rid,
            p.specHash,
            p.schemaHash,
            p.profilePolicyHash,
            Protocol.POLICY,
            oracle.configHash(),
            1,
            p.resultType,
            1,
            bytes32(value),
            keccak256("evidence"),
            p.sourceCutoff
        );
    }

    function sigs(Protocol.Report memory r, uint256 count) internal returns (bytes[] memory ss) {
        ss = new bytes[](count);
        for (uint256 i; i < count; ++i) {
            ss[i] = signature(keys[i], oracle.reportDigest(r));
        }
    }

    function submit(uint256 value) internal {
        vm.warp(300);
        Protocol.Report memory r = report(value);
        oracle.propose(r, sigs(r, 3));
    }

    function state(RaayoOracle.State expected) internal view {
        eq(uint256(oracle.getRequest(rid).state), uint256(expected));
    }

    function testFinalizationAndIdempotency() public {
        submit(42);
        vm.expectRevert(RaayoOracle.Deadline.selector);
        oracle.finalize(rid);
        vm.warp(310);
        vm.recordLogs();
        oracle.finalize(rid);
        oracle.finalize(rid);
        oracle.close(rid);
        eq(vm.getRecordedLogs().length, 1);
        state(RaayoOracle.State.FINALIZED);
        (bool available, uint16 typ, bytes32 value,) = oracle.result(rid);
        require(available);
        eq(typ, 3);
        eq(uint256(value), 42);
    }

    function testRepeatedProposalNoEvent() public {
        submit(42);
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 3);
        vm.recordLogs();
        oracle.propose(r, ss);
        eq(vm.getRecordedLogs().length, 0);
        r.evidenceHash = keccak256("replacement");
        ss = sigs(r, 3);
        vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
    }

    function testConflictingCertificatesFailClosed() public {
        submit(42);
        Protocol.Report memory r = report(43);
        oracle.propose(r, sigs(r, 3));
        state(RaayoOracle.State.DISPUTED);
        vm.expectRevert(RaayoOracle.InvalidState.selector);
        oracle.finalize(rid);
        oracle.close(rid);
        state(RaayoOracle.State.UNRESOLVED);
        (bool available,, bytes32 value,) = oracle.result(rid);
        require(!available);
        eq(value, bytes32(0));
    }

    function testFinalThenConflictCannotRewrite() public {
        submit(42);
        vm.warp(310);
        oracle.finalize(rid);
        Protocol.Report memory r = report(43);
        bytes[] memory ss = sigs(r, 3);
        vm.expectRevert(RaayoOracle.InvalidState.selector);
        oracle.propose(r, ss);
        state(RaayoOracle.State.FINALIZED);
    }

    function testDeadlineBoundaries() public {
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 3);
        vm.warp(299);
        vm.expectRevert(RaayoOracle.Deadline.selector);
        oracle.propose(r, ss);
        vm.warp(400);
        vm.expectRevert(RaayoOracle.Deadline.selector);
        oracle.propose(r, ss);
        oracle.close(rid);
        state(RaayoOracle.State.EXPIRED);
    }

    function testFinalizationTimeout() public {
        submit(42);
        vm.warp(500);
        vm.expectRevert(RaayoOracle.Deadline.selector);
        oracle.finalize(rid);
        oracle.close(rid);
        state(RaayoOracle.State.UNRESOLVED);
        eq(uint256(oracle.getRequest(rid).reason), uint256(RaayoOracle.Reason.FINALIZATION_TIMEOUT));
    }

    function testRevocationAndAuthorization() public {
        vm.prank(address(999));
        vm.expectRevert(RaayoOracle.Unauthorized.selector);
        oracle.disableEpoch();
        submit(42);
        oracle.disableEpoch();
        oracle.finalize(rid);
        state(RaayoOracle.State.UNRESOLVED);
        eq(uint256(oracle.getRequest(rid).reason), uint256(RaayoOracle.Reason.AUTHORITY_REVOKED));
        vm.expectRevert(RaayoOracle.Unauthorized.selector);
        oracle.createRequest(p, 1);
    }

    function testRevocationCannotRewriteFinal() public {
        submit(42);
        vm.warp(310);
        oracle.finalize(rid);
        oracle.disableEpoch();
        oracle.close(rid);
        state(RaayoOracle.State.FINALIZED);
    }

    function testMalformedAndInsufficientCertificates() public {
        vm.warp(300);
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 2);
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        ss = sigs(r, 3);
        ss[1] = ss[0];
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        ss = sigs(r, 3);
        (ss[0], ss[1]) = (ss[1], ss[0]);
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        ss = sigs(r, 3);
        ss[1] = hex"1234";
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        ss = sigs(r, 3);
        ss[1] = signature(999, oracle.reportDigest(r));
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
    }

    function testHighSAndRecoveryIdRejected() public {
        vm.warp(300);
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 3);
        (uint8 v, bytes32 a, bytes32 b) = vm.sign(keys[0], oracle.reportDigest(r));
        uint256 order = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        ss[0] = abi.encodePacked(a, bytes32(order - uint256(b)), uint8(v == 27 ? 28 : 27));
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        ss[0] = abi.encodePacked(a, b, uint8(0));
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
    }

    function testWrongChainAndContractReplay() public {
        vm.warp(300);
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 3);
        vm.chainId(block.chainid + 1);
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
        (address[4] memory ops,) = operators();
        RaayoOracle other = new RaayoOracle(ops, keccak256("other"));
        bytes32 otherId = other.createRequest(p, 0);
        r.requestId = otherId;
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        other.propose(r, ss);
    }

    function testNonceAndCrossRequestReplay() public {
        vm.expectRevert(RaayoOracle.InvalidRequest.selector);
        oracle.createRequest(p, 0);
        bytes32 second = oracle.createRequest(p, 1);
        require(second != rid);
        vm.warp(300);
        Protocol.Report memory r = report(42);
        bytes[] memory ss = sigs(r, 3);
        r.requestId = second;
        vm.expectRevert(RaayoOracle.InvalidCertificate.selector);
        oracle.propose(r, ss);
    }

    function testForgedBindings() public {
        vm.warp(300);
        Protocol.Report memory r = report(42);
        r.epoch = 2;
        bytes[] memory ss = sigs(r, 3);
        vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
        r = report(42);
        r.profilePolicyHash = keccak256("bad");
        ss = sigs(r, 3);
        vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
        r = report(42);
        r.encodingVersion = 2;
        ss = sigs(r, 3);
        vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
    }

    function testInvalidRequestsAndUnknownState() public {
        Protocol.Params memory bad = p;
        bad.resultType = 99;
        vm.expectRevert(RaayoOracle.InvalidRequest.selector);
        oracle.createRequest(bad, 1);
        bad = p;
        bad.finalDeadline = 410;
        vm.expectRevert(RaayoOracle.InvalidRequest.selector);
        oracle.createRequest(bad, 1);
        bad = p;
        bad.specHash = 0;
        vm.expectRevert(RaayoOracle.InvalidRequest.selector);
        oracle.createRequest(bad, 1);
        vm.expectRevert(RaayoOracle.UnknownRequest.selector);
        oracle.close(keccak256("missing"));
        vm.expectRevert(RaayoOracle.InvalidState.selector);
        oracle.finalize(rid);
    }

    function testEnumInvalidIsAvailableNotUnresolved() public {
        p.resultType = 2;
        p.profileId = 2;
        p.maximum = 2;
        rid = oracle.createRequest(p, 1);
        submit(2);
        vm.warp(310);
        oracle.finalize(rid);
        (bool available, uint16 typ, bytes32 value,) = oracle.result(rid);
        require(available);
        eq(typ, 2);
        eq(uint256(value), 2);
    }

    function testFourSignersAndFalseQuorumLimit() public {
        vm.warp(300);
        Protocol.Report memory r = report(999);
        oracle.propose(r, sigs(r, 4));
        vm.warp(310);
        oracle.finalize(rid);
        (,, bytes32 value,) = oracle.result(rid); // On-chain signatures cannot establish internet truth.
        eq(uint256(value), 999);
    }

    function testFuzzNumericBounds(uint128 value) public {
        vm.warp(300);
        Protocol.Report memory r = report(value);
        bytes[] memory ss = sigs(r, 3);
        if (value > 1000) vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
    }

    function testFuzzEnumEncoding(uint256 value) public {
        p.resultType = 2;
        p.profileId = 2;
        p.maximum = 2;
        rid = oracle.createRequest(p, 1);
        vm.warp(300);
        Protocol.Report memory r = report(value);
        bytes[] memory ss = sigs(r, 3);
        if (value > 2) vm.expectRevert(RaayoOracle.InvalidReport.selector);
        oracle.propose(r, ss);
    }
}
