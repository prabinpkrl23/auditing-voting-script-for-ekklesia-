import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyHistoryChain } from "../src/history";

test("accepts strictly ascending history inside the voting window", () => {
  const result = verifyHistoryChain(
    [
      {
        version: 1,
        txHash: "tx1",
        voteHash: "aa".repeat(32),
        timestamp: "2026-04-24T15:01:00.000Z",
      },
      {
        version: 2,
        txHash: "tx2",
        prevTxHash: "tx1",
        voteHash: "bb".repeat(32),
        timestamp: 1777651199000,
      },
    ],
    {
      committedVoteHash: "bb".repeat(32),
      windowOpen: "2026-04-24T15:00:00.000Z",
      windowClose: "2026-05-01T23:59:59.000Z",
    },
  );

  assert.deepEqual(result, { ok: true, errors: [] });
});

test("rejects gaps, broken prevTxHash links, wrong final hash, and outside-window votes", () => {
  const result = verifyHistoryChain(
    [
      {
        version: 1,
        txHash: "tx1",
        voteHash: "aa".repeat(32),
        timestamp: "2026-05-02T00:00:00.000Z",
      },
      {
        version: 3,
        txHash: "tx2",
        prevTxHash: "wrong",
        voteHash: "cc".repeat(32),
        timestamp: "2026-05-02T00:01:00.000Z",
      },
    ],
    {
      committedVoteHash: "bb".repeat(32),
      windowOpen: "2026-04-24T15:00:00.000Z",
      windowClose: "2026-05-01T23:59:59.000Z",
    },
  );

  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, [
    "entry 1 timestamp is outside voting window",
    "entry 2 version should be 2",
    "entry 2 prevTxHash does not match previous txHash",
    "entry 2 timestamp is outside voting window",
    "last history voteHash does not match committed vote hash",
  ]);
});
