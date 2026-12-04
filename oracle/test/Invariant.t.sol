// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Protocol} from "../contracts/Protocol.sol";
import {RaayoOracle} from "../contracts/RaayoOracle.sol";
import {TestBase} from "./TestBase.sol";

contract OracleHandler is TestBase {
    RaayoOracle public oracle;
    uint256[4] internal keys;
    bytes32[] public ids;
    mapping(bytes32 => bytes32) public definitions;
    mapping(bytes32 => bytes32) public terminalSnapshots;
    mapping(bytes32 => bool) public certified;
    uint256 public successfulProposals;
    uint256 public successfulFinalizations;

    constructor() {
        vm.warp(1);
        (address[4] memory ops, uint256[4] memory ks) = operators();
        keys = ks;
        oracle = new RaayoOracle(ops, keccak256("invariant"));
        create();
        propose(0, 42);
        advance(10);
        finalize(0);
        create();
    }

    function create() public {
        if (oracle.disabled() || ids.length >= 8) return;
        uint64 t = uint64(block.timestamp);
        Protocol.Params memory p = Protocol.Params(
            keccak256("spec"),
            keccak256("q"),
            keccak256("r"),
            keccak256("s"),
            keccak256("p"),
            3,
            0,
            1000,
            1,
            t,
            t + 1,
            t + 2,
            t + 100,
            10,
            t + 200
        );
        bytes32 rid = oracle.createRequest(p, ids.length);
        ids.push(rid);
        definitions[rid] = keccak256(abi.encode(p));
    }

    function propose(uint256 index, uint256 value) public {
        bytes32 rid = ids[index % ids.length];
        RaayoOracle.Request memory r = oracle.getRequest(rid);
        if (oracle.disabled() || r.state != RaayoOracle.State.REQUESTED || block.timestamp >= r.params.proposalDeadline)
        {
            return;
        }
        if (block.timestamp < r.params.sourceCutoff) vm.warp(r.params.sourceCutoff);
        Protocol.Report memory report = makeReport(rid, r.params, value % 1001);
        oracle.propose(report, cert(report));
        certified[rid] = true;
        ++successfulProposals;
        check();
    }

    function conflict(uint256 index) public {
        bytes32 rid = ids[index % ids.length];
        RaayoOracle.Request memory r = oracle.getRequest(rid);
        if (oracle.disabled() || r.state != RaayoOracle.State.PROPOSED || block.timestamp >= r.params.finalDeadline) {
            return;
        }
        Protocol.Report memory report = makeReport(rid, r.params, (uint256(r.value) + 1) % 1001);
        oracle.propose(report, cert(report));
        check();
    }

    function advance(uint256 seconds_) public {
        vm.warp(block.timestamp + seconds_ % 51);
        check();
    }

    function finalize(uint256 index) public {
        bytes32 rid = ids[index % ids.length];
        RaayoOracle.Request memory r = oracle.getRequest(rid);
        if (
            !oracle.disabled()
                && (r.state != RaayoOracle.State.PROPOSED
                    || block.timestamp < uint256(r.proposedAt) + r.params.reviewDelay
                    || block.timestamp >= r.params.finalDeadline)
        ) return;
        oracle.finalize(rid);
        if (oracle.getRequest(rid).state == RaayoOracle.State.FINALIZED) ++successfulFinalizations;
        check();
    }

    function close(uint256 index) public {
        bytes32 rid = ids[index % ids.length];
        RaayoOracle.Request memory r = oracle.getRequest(rid);
        if (
            !oracle.disabled() && r.state < RaayoOracle.State.FINALIZED && r.state != RaayoOracle.State.DISPUTED
                && !(r.state == RaayoOracle.State.REQUESTED && block.timestamp >= r.params.proposalDeadline)
                && !(r.state == RaayoOracle.State.PROPOSED && block.timestamp >= r.params.finalDeadline)
        ) return;
        oracle.close(rid);
        check();
    }

    function disable() public {
        oracle.disableEpoch();
        check();
    }

    function invalidCertificate(uint256 index) public {
        bytes32 rid = ids[index % ids.length];
        RaayoOracle.Request memory r = oracle.getRequest(rid);
        bytes32 beforeHash = keccak256(abi.encode(r));
        bytes[] memory empty = new bytes[](0);
        (bool ok,) = address(oracle).call(abi.encodeCall(oracle.propose, (makeReport(rid, r.params, 42), empty)));
        require(!ok, "empty certificate accepted");
        eq(beforeHash, keccak256(abi.encode(oracle.getRequest(rid))));
        check();
    }

    function makeReport(bytes32 rid, Protocol.Params memory p, uint256 value)
        internal
        view
        returns (Protocol.Report memory)
    {
        return Protocol.Report(
            rid,
            p.specHash,
            p.schemaHash,
            p.profilePolicyHash,
            Protocol.POLICY,
            oracle.configHash(),
            1,
            3,
            1,
            bytes32(value),
            keccak256("evidence"),
            p.sourceCutoff
        );
    }

    function cert(Protocol.Report memory r) internal returns (bytes[] memory ss) {
        ss = new bytes[](3);
        for (uint256 i; i < 3; ++i) {
            ss[i] = signature(keys[i], oracle.reportDigest(r));
        }
    }

    function check() public {
        for (uint256 i; i < ids.length; ++i) {
            bytes32 rid = ids[i];
            RaayoOracle.Request memory r = oracle.getRequest(rid);
            eq(definitions[rid], keccak256(abi.encode(r.params)));
            (bool available,, bytes32 value,) = oracle.result(rid);
            require(available == (r.state == RaayoOracle.State.FINALIZED));
            if (available) {
                require(certified[rid]);
                require(uint256(value) <= 1000);
            } else {
                eq(value, bytes32(0));
            }
            if (r.state >= RaayoOracle.State.FINALIZED) {
                bytes32 snapshot = keccak256(abi.encode(r));
                if (terminalSnapshots[rid] != 0) eq(terminalSnapshots[rid], snapshot);
                else terminalSnapshots[rid] = snapshot;
            }
        }
    }
}

contract OracleInvariantTest {
    OracleHandler internal handler;

    function setUp() public {
        handler = new OracleHandler();
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    function invariantStateAndAuthorization() public {
        handler.check();
        require(handler.successfulProposals() > 0 && handler.successfulFinalizations() > 0, "vacuous run");
    }
}
