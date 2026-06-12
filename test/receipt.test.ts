import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVoterReceipt } from "../src/receipt";
import type { AuditReport } from "../src/types";

test("builds a portable selected-voter receipt from an audit report", () => {
  const receipt = buildVoterReceipt({
    network: "preprod",
    admin: "addr_test1authority",
    blockfrostBase: "https://cardano-preprod.blockfrost.io/api/v0",
    ipfsGateway: "https://ipfs.io/ipfs",
    utxoCount: 4,
    ballotPairs: [{ fingerprint: "fingerprint1", complete: true }],
    fingerprint: "fingerprint1",
    policyId: "policy1",
    checks: [],
    ballot: {
      schemaVersion: 1,
      title: "Test Ballot",
      namespace: "vote.ekklesia.test",
      authority: "addr_test1authority",
      merkleRoot: "ballotRoot",
      ballotCid: "QmBallot",
      questionCount: 1,
      windowOpen: "2026-04-24T15:00:00.000Z",
      windowClose: "2026-05-01T23:59:59.000Z",
      endEpoch: 4114,
    },
    settlement: {
      schemaVersion: 1,
      ballotId: "ballot1",
      resultsHash: "resultsHash",
      evidenceCid: "QmEvidence",
      evidenceMerkleRoot: "evidenceRoot",
    },
    voterCount: 1,
    ballotRoot: {
      fullQuestionRoot: "ballotRoot",
      contentHashOnlyRoot: "other",
      matchedMode: "full-question",
    },
    resultsBytes: 12,
    proofEntries: [
      {
        name: "voter-token",
        contentHashHex: "voteHash",
        leafHashHex: "leafHash",
        merkleProof: [{ siblingHex: "sibling1" }],
      },
    ],
    evidenceMatches: [{ voterToken: "voter-token", version: 1 }],
    voters: [],
    signatureResults: [],
    historyResults: [],
    selectedVoter: {
      voterToken: "voter-token",
      voterId: "drep1voter",
      role: "drep",
      version: 1,
      voteHash: "voteHash",
      leafHash: "leafHash",
      merkleProof: [{ siblingHex: "sibling1" }],
      signatureVerified: true,
      historyEntries: 1,
      history: [
        {
          version: 1,
          txHash: "hydra-tx",
          timestamp: "2026-04-25T00:00:00.000Z",
          voteHash: "voteHash",
          status: "COUNTED",
        },
      ],
      answers: [{ questionId: "q1", title: "Question 1", selection: [1] }],
    },
    tallyResults: [],
    summary: {
      totalVoters: 1,
      votersByRole: { drep: 1 },
      participation: { active: 1, abstainOnly: 0, byRole: { drep: { active: 1, abstainOnly: 0 } } },
      questions: [{ questionId: "q1", method: "binary", title: "Question 1" }],
    },
  } satisfies AuditReport);

  assert.equal(receipt.voter.tokenName, "voter-token");
  assert.equal(receipt.onChainAnchors.evidenceMerkleRoot, "evidenceRoot");
  assert.equal(receipt.vote.voteHash, "voteHash");
  assert.deepEqual(receipt.vote.merkleProof, [{ siblingHex: "sibling1" }]);
  assert.match(receipt.verificationRecipe, /Recompute the Merkle path/);
});
