import assert from "node:assert/strict";
import { test } from "node:test";
import { formatAuditReport } from "../src/reporter";
import type { AuditReport } from "../src/types";

test("formats audit output as sequenced auditor steps", () => {
  const report: AuditReport = {
    network: "preprod",
    admin: "addr_test1authority",
    blockfrostBase: "https://cardano-preprod.blockfrost.io/api/v0",
    ipfsGateway: "https://ipfs.io/ipfs",
    utxoCount: 4,
    ballotPairs: [{ fingerprint: "fingerprint1", complete: true }],
    fingerprint: "fingerprint1",
    policyId: "policy1",
    checks: [{ name: "sample", ok: true }],
    ballot: {
      schemaVersion: 1,
      title: "Test Ballot",
      namespace: "vote.ekklesia.test",
      authority: "addr_test1authority",
      merkleRoot: "root600",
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
      fullQuestionRoot: "root600",
      contentHashOnlyRoot: "otherRoot",
      matchedMode: "full-question",
    },
    resultsBytes: 1234,
    proofEntries: [
      {
        name: "voter-token",
        contentHashHex: "aa",
        leafHashHex: "bb",
        merkleProof: [],
      },
    ],
    evidenceMatches: [{ voterToken: "voter-token", version: 2 }],
    voters: [
      {
        voterToken: "voter-token",
        voterId: "pool1voter",
        role: "pool",
        credentialHrp: "pool",
        calidusId: "calidus1hot",
        version: 2,
      },
    ],
    signatureResults: [
      {
        voterToken: "voter-token",
        credentialHrp: "pool",
        calidus: true,
        valid: true,
        credentialMatched: true,
      },
    ],
    historyResults: [{ voterToken: "voter-token", entries: 2 }],
    selectedVoter: {
      voterToken: "voter-token",
      voterId: "pool1voter",
      role: "pool",
      version: 2,
      calidusId: "calidus1hot",
      voteHash: "aa",
      leafHash: "bb",
      merkleProof: [],
      signatureVerified: true,
      historyEntries: 2,
      history: [
        {
          version: 1,
          txHash: "hydra-tx-v1",
          timestamp: "2026-04-25T00:00:00.000Z",
          voteHash: "oldhash",
          status: "superseded",
        },
        {
          version: 2,
          txHash: "hydra-tx-v2",
          timestamp: "2026-04-26T00:00:00.000Z",
          voteHash: "aa",
          status: "COUNTED",
        },
      ],
      answers: [
        {
          questionId: "q1",
          title: "Question 1",
          selection: [1],
        },
      ],
    },
    lineage: {
      fanoutTxHash: "1234567890abcdef",
      fanoutInputAddress: "addr_test1wscript",
      rebalanceHops: 0,
      warnings: [],
    },
    tallyResults: [{ questionId: "q1", method: "binary", title: "Question 1", ok: true }],
    summary: {
      totalVoters: 1,
      votersByRole: { pool: 1 },
      participation: {
        active: 1,
        abstainOnly: 0,
        byRole: { pool: { active: 1, abstainOnly: 0 } },
      },
      questions: [{ questionId: "q1", method: "binary", title: "Question 1" }],
    },
  };

  const output = formatAuditReport(report);

  assert.match(output, /Ekklesia independent audit - preprod/);
  assert.match(output, /--- Step 1: decode on-chain inline datums/);
  assert.match(output, /--- Step 5: per-voter merkle inclusion proofs walk back to the on-chain root/);
  assert.match(output, /voter-token -> v2 matches committed voteHash/);
  assert.match(output, /matched calidus key/);
  assert.match(output, /--- Selected voter verification/);
  assert.match(output, /voter token:   voter-token/);
  assert.match(output, /voter id:      pool1voter/);
  assert.match(output, /voteHash:      aa/);
  assert.match(output, /merkle leaf:   bb/);
  assert.match(output, /Hydra txHash:  hydra-tx-v2/);
  assert.match(output, /YOUR ANSWERS \(cryptographically anchored to the on-chain merkle root\):/);
  assert.match(output, /Q \[q1\] Question 1/);
  assert.match(output, /-> \[1\]/);
  assert.match(output, /RE-VOTE HISTORY/);
  assert.match(output, /v1\s+superseded\s+hydra-tx-v1/);
  assert.match(output, /v2\s+COUNTED\s+hydra-tx-v2/);
  assert.match(output, /\[fanout\]\s+tx 1234567890abcdef/);
  assert.match(output, /AUDIT PASSED\s+\(1 checks, 0 failures\)/);
});

test("formats collected audit failures in their audit steps", () => {
  const report: AuditReport = {
    network: "mainnet",
    admin: "addr1authority",
    blockfrostBase: "https://cardano-mainnet.blockfrost.io/api/v0",
    ipfsGateway: "https://ipfs.io/ipfs",
    utxoCount: 4,
    ballotPairs: [{ fingerprint: "fingerprint1", complete: true }],
    fingerprint: "fingerprint1",
    policyId: "policy1",
    checks: [
      { name: "Merkle proof for voter-ok", ok: true },
      { name: "Merkle proof for voter-bad-proof", ok: false, detail: "proof did not reproduce root" },
      { name: "vote evidence hash for voter-ok", ok: true, detail: "v2" },
      { name: "vote evidence hash for voter-missing", ok: false, detail: "NO version 1..10 reproduced voteHash" },
      { name: "COSE signature for voter-ok", ok: true },
      { name: "COSE signature for voter-bad-signature", ok: false, detail: "signedPayload.ballotId mismatch" },
      { name: "history chain for voter-ok", ok: true },
      { name: "history chain for voter-bad-history", ok: false, detail: "last voteHash mismatch" },
      { name: "question tally q1", ok: false, detail: "published tally mismatch" },
      { name: "(601) lineage reaches Hydra fanout", ok: false, detail: "fanout not found" },
    ],
    ballot: {
      schemaVersion: 1,
      title: "Mainnet Ballot",
      namespace: "vote.ekklesia.test",
      authority: "addr1authority",
      merkleRoot: "root600",
      ballotCid: "QmBallot",
      questionCount: 1,
      windowOpen: "2026-05-26T12:00:00.000Z",
      windowClose: "2026-06-12T12:00:00.000Z",
      endEpoch: 636,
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
      fullQuestionRoot: "root600",
      contentHashOnlyRoot: "otherRoot",
      matchedMode: "full-question",
    },
    resultsBytes: 1234,
    proofEntries: [
      { name: "voter-ok", contentHashHex: "aa", leafHashHex: "bb", merkleProof: [] },
      { name: "voter-bad-proof", contentHashHex: "cc", leafHashHex: "dd", merkleProof: [] },
      { name: "voter-missing", contentHashHex: "ee", leafHashHex: "ff", merkleProof: [] },
    ],
    evidenceMatches: [
      { voterToken: "voter-ok", version: 2 },
      { voterToken: "voter-missing", ok: false, detail: "NO version 1..10 reproduced voteHash" },
    ],
    voters: [
      {
        voterToken: "voter-ok",
        voterId: "drep1voter",
        role: "drep",
        credentialHrp: "drep",
        version: 2,
      },
    ],
    signatureResults: [
      {
        voterToken: "voter-ok",
        credentialHrp: "drep",
        calidus: false,
        valid: true,
        credentialMatched: true,
      },
      {
        voterToken: "voter-bad-signature",
        credentialHrp: "drep",
        calidus: false,
        valid: false,
        credentialMatched: false,
        detail: "signedPayload.ballotId mismatch",
      },
    ],
    historyResults: [
      { voterToken: "voter-ok", entries: 2 },
      { voterToken: "voter-bad-history", ok: false, detail: "last voteHash mismatch" },
    ],
    lineage: {
      rebalanceHops: 0,
      warnings: ["fanout not found"],
    },
    tallyResults: [{ questionId: "q1", method: "binary", title: "Question 1", ok: false, detail: "published tally mismatch" }],
    summary: {
      totalVoters: 1,
      votersByRole: { drep: 1 },
      participation: {
        active: 1,
        abstainOnly: 0,
        byRole: { drep: { active: 1, abstainOnly: 0 } },
      },
      questions: [{ questionId: "q1", method: "binary", title: "Question 1" }],
    },
  };

  const output = formatAuditReport(report);

  assert.match(output, /\[FAIL\]\s+voter voter-bad-proof -> root \(proof did not reproduce root\)/);
  assert.match(output, /\[FAIL\]\s+voter voter-missing -> NO version 1\.\.10 reproduced voteHash/);
  assert.match(output, /\[FAIL\]\s+voter voter-bad-signature: signedPayload\.ballotId mismatch/);
  assert.match(output, /\[FAIL\]\s+voter voter-bad-history: last voteHash mismatch/);
  assert.match(output, /\[FAIL\]\s+Q q1 \(binary\): published tally mismatch/);
  assert.match(output, /\[FAIL\]\s+\(601\) lineage reaches Hydra fanout: fanout not found/);
  assert.match(output, /AUDIT FAILED\s+\(4 checks, 6 failures\)/);
});
