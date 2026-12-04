// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Protocol} from "./Protocol.sol";

/// @notice Local result-only prototype. A valid quorum is testimony, not proof of factual truth.
contract RaayoOracle {
    enum State {
        ABSENT,
        REQUESTED,
        PROPOSED,
        DISPUTED,
        FINALIZED,
        EXPIRED,
        UNRESOLVED
    }
    enum Reason {
        NONE,
        NO_PROPOSAL,
        AUTHORITY_REVOKED,
        CONFLICT,
        FINALIZATION_TIMEOUT
    }

    struct Request {
        Protocol.Params params;
        State state;
        Reason reason;
        uint64 proposedAt;
        bytes32 reportHash;
        bytes32 value;
        bytes32 evidenceHash;
    }
    error InvalidRequest();
    error InvalidReport();
    error Unauthorized();
    error InvalidState();
    error Deadline();
    error InvalidCertificate();
    error UnknownRequest();

    address public immutable admin;
    bytes32 public immutable deploymentSalt;
    bytes32 public immutable configHash;
    bool public disabled;
    mapping(address => bool) public operator;
    mapping(address => uint256) public nextNonce;
    mapping(bytes32 => Request) private requests;

    event RequestCreated(bytes32 indexed requestId, address indexed requester, uint256 nonce, bytes32 envelopeHash);
    event ReportProposed(bytes32 indexed requestId, bytes32 reportHash, bytes32 evidenceHash, uint64 proposedAt);
    event CertificateConflictRecorded(bytes32 indexed requestId, bytes32 firstReport, bytes32 secondReport);
    event RequestFinalized(bytes32 indexed requestId, uint16 resultType, bytes32 value, bytes32 evidenceHash);
    event RequestExpired(bytes32 indexed requestId);
    event RequestUnresolved(bytes32 indexed requestId, Reason reason);
    event EpochDisabled(uint64 epoch);

    constructor(address[4] memory operators, bytes32 salt) {
        if (salt == bytes32(0)) revert InvalidRequest();
        address previous;
        for (uint256 i; i < 4; ++i) {
            if (operators[i] <= previous) revert InvalidRequest();
            operator[operators[i]] = true;
            previous = operators[i];
        }
        admin = msg.sender;
        deploymentSalt = salt;
        configHash = Protocol.config(operators);
    }

    function domainSeparator() public view returns (bytes32) {
        return Protocol.domain(block.chainid, address(this), deploymentSalt);
    }

    function reportDigest(Protocol.Report memory report) public view returns (bytes32) {
        return Protocol.reportDigest(domainSeparator(), report);
    }

    function createRequest(Protocol.Params calldata p, uint256 nonce) external returns (bytes32 rid) {
        if (disabled) revert Unauthorized();
        if (
            nonce != nextNonce[msg.sender] || p.specHash == 0 || p.questionHash == 0 || p.rulesHash == 0
                || p.schemaHash == 0 || p.profilePolicyHash == 0 || p.minimum > p.maximum
                || p.observationStart >= p.observationEnd || p.observationEnd > p.sourceCutoff
                || p.sourceCutoff >= p.proposalDeadline || block.timestamp >= p.proposalDeadline || p.reviewDelay == 0
                || uint256(p.proposalDeadline) + p.reviewDelay >= p.finalDeadline
        ) revert InvalidRequest();
        if (p.profileId == 1) {
            if (p.resultType != Protocol.UINT128) revert InvalidRequest();
        } else if (p.profileId == 2 || p.profileId == 3) {
            if (p.resultType != Protocol.ENUM3 || p.minimum != 0 || p.maximum != 2) revert InvalidRequest();
        } else {
            revert InvalidRequest();
        }
        bytes32 env = Protocol.envelope(p, block.chainid, address(this), deploymentSalt, msg.sender, nonce, configHash);
        rid = Protocol.requestId(domainSeparator(), msg.sender, nonce, env);
        if (requests[rid].state != State.ABSENT) revert InvalidRequest();
        nextNonce[msg.sender] = nonce + 1;
        requests[rid].params = p;
        requests[rid].state = State.REQUESTED;
        emit RequestCreated(rid, msg.sender, nonce, env);
    }

    function propose(Protocol.Report calldata report, bytes[] calldata signatures) external {
        Request storage r = requests[report.requestId];
        if (r.state == State.ABSENT) revert UnknownRequest();
        if (disabled) revert Unauthorized();
        if (r.state != State.REQUESTED && r.state != State.PROPOSED) revert InvalidState();
        if (block.timestamp < r.params.sourceCutoff || block.timestamp >= r.params.finalDeadline) revert Deadline();
        if (r.state == State.REQUESTED && block.timestamp >= r.params.proposalDeadline) revert Deadline();
        _validate(report, r.params, signatures);
        bytes32 dg = reportDigest(report);
        if (r.state == State.PROPOSED) {
            if (dg == r.reportHash) return;
            if (report.value == r.value) revert InvalidReport();
            r.state = State.DISPUTED;
            emit CertificateConflictRecorded(report.requestId, r.reportHash, dg);
            return;
        }
        r.state = State.PROPOSED;
        r.proposedAt = uint64(block.timestamp);
        r.reportHash = dg;
        r.value = report.value;
        r.evidenceHash = report.evidenceHash;
        emit ReportProposed(report.requestId, dg, report.evidenceHash, r.proposedAt);
    }

    function _validate(Protocol.Report calldata report, Protocol.Params storage p, bytes[] calldata signatures)
        private
        view
    {
        if (
            report.specHash != p.specHash || report.schemaHash != p.schemaHash
                || report.profilePolicyHash != p.profilePolicyHash || report.mechanismPolicyHash != Protocol.POLICY
                || report.configHash != configHash || report.epoch != 1 || report.resultType != p.resultType
                || report.encodingVersion != 1 || report.sourceCutoff != p.sourceCutoff || report.evidenceHash == 0
                || uint256(report.value) < p.minimum || uint256(report.value) > p.maximum
        ) revert InvalidReport();
        if (signatures.length < 3 || signatures.length > 4) revert InvalidCertificate();
        bytes32 dg = reportDigest(report);
        address previous;
        for (uint256 i; i < signatures.length; ++i) {
            if (signatures[i].length != 65) revert InvalidCertificate();
            (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(dg, signatures[i]);
            if (err != ECDSA.RecoverError.NoError || signer <= previous || !operator[signer]) {
                revert InvalidCertificate();
            }
            previous = signer;
        }
    }

    function finalize(bytes32 rid) external {
        Request storage r = requests[rid];
        if (r.state == State.ABSENT) revert UnknownRequest();
        if (_terminal(r.state)) return;
        if (disabled) {
            _unresolved(rid, r, Reason.AUTHORITY_REVOKED);
            return;
        }
        if (r.state != State.PROPOSED) revert InvalidState();
        if (block.timestamp >= r.params.finalDeadline || block.timestamp < uint256(r.proposedAt) + r.params.reviewDelay)
        {
            revert Deadline();
        }
        r.state = State.FINALIZED;
        emit RequestFinalized(rid, r.params.resultType, r.value, r.evidenceHash);
    }

    function close(bytes32 rid) external {
        Request storage r = requests[rid];
        if (r.state == State.ABSENT) revert UnknownRequest();
        if (_terminal(r.state)) return;
        if (disabled) {
            _unresolved(rid, r, Reason.AUTHORITY_REVOKED);
            return;
        }
        if (r.state == State.DISPUTED) {
            _unresolved(rid, r, Reason.CONFLICT);
            return;
        }
        if (r.state == State.REQUESTED && block.timestamp >= r.params.proposalDeadline) {
            r.state = State.EXPIRED;
            r.reason = Reason.NO_PROPOSAL;
            emit RequestExpired(rid);
        } else if (r.state == State.PROPOSED && block.timestamp >= r.params.finalDeadline) {
            _unresolved(rid, r, Reason.FINALIZATION_TIMEOUT);
        } else {
            revert Deadline();
        }
    }

    function disableEpoch() external {
        if (msg.sender != admin) revert Unauthorized();
        if (disabled) return;
        disabled = true;
        emit EpochDisabled(1);
    }

    function _terminal(State state) private pure returns (bool) {
        return state >= State.FINALIZED;
    }

    function _unresolved(bytes32 rid, Request storage r, Reason reason) private {
        r.state = State.UNRESOLVED;
        r.reason = reason;
        // Retain proposal commitments for audit, but never expose them as an available result.
        emit RequestUnresolved(rid, reason);
    }

    function getRequest(bytes32 rid) external view returns (Request memory) {
        return requests[rid];
    }

    function result(bytes32 rid)
        external
        view
        returns (bool available, uint16 resultType, bytes32 value, bytes32 evidenceHash)
    {
        Request storage r = requests[rid];
        if (r.state != State.FINALIZED) return (false, 0, 0, 0);
        return (true, r.params.resultType, r.value, r.evidenceHash);
    }
}
