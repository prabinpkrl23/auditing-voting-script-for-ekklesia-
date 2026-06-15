import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MAX_VOTE_VERSION, resolveExpectedSignedPayloadBallotId } from "../src/verifier";

test("default vote evidence probe limit covers high re-vote mainnet ballots", () => {
  assert.ok(DEFAULT_MAX_VOTE_VERSION >= 50);
});

test("uses the shared signed payload ballot id when settlement ballot id is a token fingerprint", () => {
  const expected = resolveExpectedSignedPayloadBallotId(
    "c66f333a5b73775a8938051a3e9779008f9287cc1b9664e096263151",
    [
      { evidence: { ekklesia: { signedPayload: { ballotId: "6a1512d782978c99456fe6de" } } } },
      { evidence: { ekklesia: { signedPayload: { ballotId: "6a1512d782978c99456fe6de" } } } },
    ],
  );

  assert.equal(expected, "6a1512d782978c99456fe6de");
});

test("keeps strict settlement ballot id matching when settlement uses a signed-payload-sized id", () => {
  const expected = resolveExpectedSignedPayloadBallotId("69eb7c30de38abee19cd9b1a", [
    { evidence: { ekklesia: { signedPayload: { ballotId: "69eb7c30de38abee19cd9b1a" } } } },
  ]);

  assert.equal(expected, "69eb7c30de38abee19cd9b1a");
});

test("rejects inconsistent signed payload ballot ids", () => {
  assert.throws(
    () =>
      resolveExpectedSignedPayloadBallotId(
        "c66f333a5b73775a8938051a3e9779008f9287cc1b9664e096263151",
        [
          { evidence: { ekklesia: { signedPayload: { ballotId: "6a1512d782978c99456fe6de" } } } },
          { evidence: { ekklesia: { signedPayload: { ballotId: "different" } } } },
        ],
      ),
    /Inconsistent signed payload ballot ids/,
  );
});
