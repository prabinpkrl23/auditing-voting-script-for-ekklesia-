import assert from "node:assert/strict";
import { test } from "node:test";
import { bech32 } from "bech32";
import { keyHashFromVoterId } from "../src/credential";
import { verifyWitness } from "../src/cose";
import { blake2b256Hex, canonicalJson } from "../src/crypto";

const signedPayload = {
  ballotId: "69eb7c30de38abee19cd9b1a",
  nonce: 1,
  votes: [
    {
      questionId: "69eb7c30de38abee19cd9b1b",
      selection: [1],
    },
    {
      questionId: "69eb7c30de38abee19cd9b1c",
      selection: [
        { option: 1, value: 1 },
        { option: 2, value: 1 },
        { option: 3, value: 5 },
        { option: 4, value: 4 },
        { option: 5, value: 1 },
        { option: 6, value: 1 },
        { option: 7, value: 1 },
      ],
    },
    {
      questionId: "69eb7c30de38abee19cd9b1d",
      selection: [1],
    },
    {
      questionId: "69eb7c30de38abee19cd9b1e",
      selection: [
        { option: 1, value: 1 },
        { option: 2, value: 5 },
        { option: 3, value: 4 },
        { option: 4, value: 1 },
        { option: 5, value: 1 },
        { option: 6, value: 1 },
        { option: 7, value: 1 },
      ],
    },
    {
      questionId: "69eb7c30de38abee19cd9b1f",
      selection: [
        { option: 1, value: 1 },
        { option: 2, value: 4 },
        { option: 3, value: 5 },
        { option: 4, value: 1 },
        { option: 5, value: 1 },
        { option: 6, value: 1 },
      ],
    },
  ],
};

const witness = {
  coseSign1Hex:
    "845829a201276761646472657373581c9816db59cc3cefc2d41dd05fde9c04b4012afc74bb9d0072cae72f11a166686173686564f458406439343165353936343131636466626534303634663263303036313233386336383361316465363430616132646662353531366161386234643563313938383158403971fbb463ab137b2975bf96c661418aa08f6f660a200e427865e5e28a308fdd96155f9724476a9c278f013a8c356144958584b7e9f249388fb1fd148ec41803",
  coseKeyHex:
    "a4010103272006215820f70da7b6018154e3246fd584da14a52fb2a3d32f93451d58c9588902cf130e6f",
  key: "9816db59cc3cefc2d41dd05fde9c04b4012afc74bb9d0072cae72f11",
  signature:
    "3971fbb463ab137b2975bf96c661418aa08f6f660a200e427865e5e28a308fdd96155f9724476a9c278f013a8c356144958584b7e9f249388fb1fd148ec41803",
};

test("verifies a real Ekklesia COSE_Sign1 witness and drep credential hash", () => {
  const voterId = "drep1y2vpdk6ees7wlsk5rhg9lh5uqj6qz2huwjae6qrjetnj7ygllepll";
  const expectedPayloadHash = blake2b256Hex(canonicalJson(signedPayload));

  assert.equal(expectedPayloadHash, "d941e596411cdfbe4064f2c0061238c683a1de640aa2dfb5516aa8b4d5c19881");
  assert.equal(keyHashFromVoterId(voterId).credentialHex, witness.key);

  const result = verifyWitness(witness, signedPayload, {
    ballotId: "69eb7c30de38abee19cd9b1a",
    nonce: 1,
    voterId,
  });

  assert.deepEqual(result, {
    valid: true,
    credentialMatched: true,
    payloadHashHex: "d941e596411cdfbe4064f2c0061238c683a1de640aa2dfb5516aa8b4d5c19881",
    publicKeyHashHex: witness.key,
  });
});

test("matches witness key against an alternate bech32 Calidus credential id", () => {
  const words = bech32.toWords(Buffer.from(`a1${witness.key}`, "hex"));
  const calidusId = bech32.encode("calidus", words, 2000);

  const result = verifyWitness(witness, signedPayload, {
    ballotId: "69eb7c30de38abee19cd9b1a",
    nonce: 1,
    voterId: "pool10dtwvn64akqjdtn9d4pd2mnhpxfgp76hvsfkgmfwugrsxef3y2p",
    alternateCredentialId: calidusId,
  });

  assert.equal(result.valid, true);
  assert.equal(result.credentialMatched, true);
  assert.equal(result.publicKeyHashHex, witness.key);
});
