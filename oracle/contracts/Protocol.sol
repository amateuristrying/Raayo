// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

library Protocol {
    uint16 internal constant ENUM3 = 2;
    uint16 internal constant UINT128 = 3;
    bytes32 internal constant POLICY = keccak256("RAAYO_O2_QUORUM_3_OF_4_NO_EXTENSIONS_V1");
    bytes32 internal constant REPORT_TYPEHASH = keccak256(
        "Report(bytes32 requestId,bytes32 specHash,bytes32 schemaHash,bytes32 profilePolicyHash,bytes32 mechanismPolicyHash,bytes32 configHash,uint64 epoch,uint16 resultType,uint16 encodingVersion,bytes32 value,bytes32 evidenceHash,uint64 sourceCutoff)"
    );

    struct Params {
        bytes32 specHash;
        bytes32 questionHash;
        bytes32 rulesHash;
        bytes32 schemaHash;
        bytes32 profilePolicyHash;
        uint16 resultType;
        uint128 minimum;
        uint128 maximum;
        uint16 profileId;
        uint64 observationStart;
        uint64 observationEnd;
        uint64 sourceCutoff;
        uint64 proposalDeadline;
        uint64 reviewDelay;
        uint64 finalDeadline;
    }

    struct Report {
        bytes32 requestId;
        bytes32 specHash;
        bytes32 schemaHash;
        bytes32 profilePolicyHash;
        bytes32 mechanismPolicyHash;
        bytes32 configHash;
        uint64 epoch;
        uint16 resultType;
        uint16 encodingVersion;
        bytes32 value;
        bytes32 evidenceHash;
        uint64 sourceCutoff;
    }

    function domain(uint256 chainId, address instance, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract,bytes32 salt)"
                ),
                keccak256("RaayoOracle"),
                keccak256("1"),
                chainId,
                instance,
                salt
            )
        );
    }

    function config(address[4] memory operators) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256("RAAYO_CONFIG_R1"), uint64(1), uint8(3), operators));
    }

    function constraints(Params memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(keccak256("RAAYO_CONSTRAINTS_R1"), p.resultType, p.minimum, p.maximum));
    }

    function envelope(
        Params memory p,
        uint256 chainId,
        address instance,
        bytes32 salt,
        address requester,
        uint256 nonce,
        bytes32 configuration
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256("RAAYO_ENVELOPE_R1"),
                uint16(1),
                uint16(1),
                chainId,
                instance,
                salt,
                requester,
                nonce,
                p.specHash,
                p.questionHash,
                p.rulesHash,
                p.schemaHash,
                p.profilePolicyHash,
                p.resultType,
                constraints(p),
                p.profileId,
                uint16(1),
                uint16(1),
                POLICY,
                uint64(1),
                configuration,
                p.observationStart,
                p.observationEnd,
                p.sourceCutoff,
                p.proposalDeadline,
                p.reviewDelay,
                p.finalDeadline
            )
        );
    }

    function requestId(bytes32 separator, address requester, uint256 nonce, bytes32 envelopeHash)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(keccak256("RAAYO_REQUEST_R1"), separator, requester, nonce, envelopeHash));
    }

    function resultHash(Report memory r) internal pure returns (bytes32) {
        return
            keccak256(abi.encode(keccak256("RAAYO_RESULT_R1"), r.resultType, r.encodingVersion, r.schemaHash, r.value));
    }

    function reportDigest(bytes32 separator, Report memory r) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", separator, keccak256(abi.encode(REPORT_TYPEHASH, r))));
    }
}
