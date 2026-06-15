import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  assessEligibility,
  formatEligibilityReport,
  loadSnapshotFromJson,
} from "../src/eligibility";
import type { VerifiedVoterForEligibility } from "../src/eligibility";

const voters: VerifiedVoterForEligibility[] = [
  {
    voterToken: "token-drep",
    voterId: "drep1abc",
    role: "drep",
    credentialHrp: "drep",
    version: 1,
  },
  {
    voterToken: "token-pool",
    voterId: "pool1xyz",
    role: "pool",
    credentialHrp: "pool",
    calidusId: "calidus1hot",
    version: 2,
  },
];

test("marks eligibility and voting power as unchecked when snapshot is missing", () => {
  const assessment = assessEligibility({
    network: "preprod",
    admin: "addr_test1authority",
    fingerprint: "fingerprint1",
    ballotId: "ballot1",
    voters,
  });

  assert.equal(assessment.summary.fail, 0);
  assert.equal(assessment.summary.unchecked, 5);
  assert.match(assessment.voters[0]!.checks.map((check) => check.name).join(","), /eligibility/);
  assert.equal(assessment.voters[1]!.checks.find((check) => check.name === "calidus-to-pool")?.status, "unchecked");
});

test("matches voters against snapshot entries and Calidus registry", () => {
  const snapshot = loadSnapshotFromJson({
    snapshotHash: "hash1",
    snapshotEpoch: 4114,
    eligibleKeys: [
      { voterId: "drep1abc", role: "drep", votingPower: "100" },
      {
        voterId: "pool1xyz",
        role: "pool",
        votingPower: "200",
        poolId: "pool1xyz",
        calidusId: "calidus1hot",
      },
    ],
    calidusToPool: {
      calidus1hot: "pool1xyz",
    },
  });

  const assessment = assessEligibility({
    network: "preprod",
    admin: "addr_test1authority",
    fingerprint: "fingerprint1",
    ballotId: "ballot1",
    voters,
    snapshot,
  });

  assert.equal(assessment.summary.fail, 0);
  assert.equal(assessment.summary.unchecked, 0);
  assert.equal(assessment.voters[0]!.snapshotVotingPower, "100");
  assert.equal(assessment.voters[1]!.snapshotVotingPower, "200");
  assert.equal(assessment.voters[1]!.checks.find((check) => check.name === "calidus-to-pool")?.status, "ok");
});

test("accepts the documented mock authority snapshot fixture", () => {
  const fixture = JSON.parse(readFileSync("examples/mock-authority-snapshot.json", "utf8")) as unknown;
  const snapshot = loadSnapshotFromJson(fixture, "examples/mock-authority-snapshot.json");

  const assessment = assessEligibility({
    network: "preprod",
    admin: "addr_test1authority",
    fingerprint: "fingerprint1",
    ballotId: "ballot1",
    voters,
    snapshot,
  });

  assert.equal(assessment.summary.fail, 0);
  assert.equal(assessment.summary.unchecked, 0);
  assert.equal(snapshot.snapshotEpoch, 4114);
  assert.equal(assessment.voters[0]!.snapshotVotingPower, "123456789");
  assert.equal(assessment.voters[1]!.snapshotVotingPower, "987654321");
  assert.equal(
    assessment.voters[1]!.checks.find((check) => check.name === "calidus-to-pool")?.detail,
    "Calidus calidus1hot maps to pool pool1xyz",
  );
});

test("fails when a voter is not present in the provided snapshot", () => {
  const snapshot = loadSnapshotFromJson({
    eligibleKeys: [{ voterId: "drep1abc", role: "drep", votingPower: "100" }],
  });

  const assessment = assessEligibility({
    network: "preprod",
    admin: "addr_test1authority",
    fingerprint: "fingerprint1",
    ballotId: "ballot1",
    voters,
    snapshot,
  });

  assert.equal(assessment.summary.fail, 1);
  assert.equal(assessment.voters[1]!.checks.find((check) => check.name === "eligibility")?.status, "fail");
});

test("formats a report with pass, unchecked, and source-boundary language", () => {
  const assessment = assessEligibility({
    network: "preprod",
    admin: "addr_test1authority",
    fingerprint: "fingerprint1",
    ballotId: "ballot1",
    voters,
  });

  const output = formatEligibilityReport(assessment);

  assert.match(output, /Ekklesia eligibility and voting-power audit - preprod/);
  assert.match(output, /Snapshot:     not provided/);
  assert.match(output, /\[UNCHECKED\] eligibility/);
  assert.match(output, /AUDIT INCOMPLETE/);
});
