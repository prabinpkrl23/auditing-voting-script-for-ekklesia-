import assert from "node:assert/strict";
import { test } from "node:test";
import { Encoder, Tag } from "cbor-x";
import { decodeBallotDefinitionDatum, decodeBallotInstanceDatum } from "../src/datum";

const encoder = new Encoder({ mapsAsObjects: false });

test("decodes Ekklesia (600) Plutus Constr 0 datum", () => {
  const encoded = encoder.encode(
    new Tag(
      [
        [
          Buffer.from("Test Ballot"),
          Buffer.from("vote.ekklesia.test"),
          Buffer.from("addr_test1authority"),
          Buffer.from("aa".repeat(32), "hex"),
          Buffer.from("QmBallotCid"),
          3,
          Buffer.from("2026-04-24T15:00:00.000Z"),
          Buffer.from("2026-05-01T23:59:59.000Z"),
          4114,
        ],
        1,
      ],
      121,
    ),
  );

  assert.deepEqual(decodeBallotDefinitionDatum(Buffer.from(encoded).toString("hex")), {
    schemaVersion: 1,
    title: "Test Ballot",
    namespace: "vote.ekklesia.test",
    authority: "addr_test1authority",
    merkleRoot: "aa".repeat(32),
    ballotCid: "QmBallotCid",
    questionCount: 3,
    windowOpen: "2026-04-24T15:00:00.000Z",
    windowClose: "2026-05-01T23:59:59.000Z",
    endEpoch: 4114,
  });
});

test("decodes Ekklesia (601) Plutus Constr 0 datum", () => {
  const encoded = encoder.encode(
    new Tag(
      [
        [
          Buffer.from("ballot-1"),
          Buffer.from("bb".repeat(32), "hex"),
          Buffer.from("QmEvidenceCid"),
          Buffer.from("cc".repeat(32), "hex"),
        ],
        1,
      ],
      121,
    ),
  );

  assert.deepEqual(decodeBallotInstanceDatum(Buffer.from(encoded).toString("hex")), {
    schemaVersion: 1,
    ballotId: "ballot-1",
    resultsHash: "bb".repeat(32),
    evidenceCid: "QmEvidenceCid",
    evidenceMerkleRoot: "cc".repeat(32),
  });
});

test("decodes raw-byte Ekklesia (601) ballot id as hex", () => {
  const encoded = encoder.encode(
    new Tag(
      [
        [
          Buffer.from("69eb7c30de38abee19cd9b1a", "hex"),
          Buffer.from("bb".repeat(32), "hex"),
          Buffer.from("QmEvidenceCid"),
          Buffer.from("cc".repeat(32), "hex"),
        ],
        1,
      ],
      121,
    ),
  );

  assert.equal(
    decodeBallotInstanceDatum(Buffer.from(encoded).toString("hex")).ballotId,
    "69eb7c30de38abee19cd9b1a",
  );
});
