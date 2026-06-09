import assert from "node:assert/strict";
import { test } from "node:test";
import { BlockfrostClient, findBallotPairs, traceInstanceLineage } from "../src/blockfrost";
import type { BallotPair, BlockfrostUtxo } from "../src/types";

test("pairs (600) and (601) assets by shared ballot fingerprint", () => {
  const policy = "1b7c93b7fc343b7d1db27fc7a55e360b8a724e7589e39636816ab431";
  const fingerprint = "5adee2c01f83ffd9442cdd0158abbaee9a07ec6a87b15086fcf33963";
  const utxos: BlockfrostUtxo[] = [
    {
      tx_hash: "tx600",
      output_index: 0,
      address: "addr_test1authority",
      inline_datum: "00",
      amount: [{ unit: `${policy}00258a50${fingerprint}`, quantity: "1" }],
    },
    {
      tx_hash: "tx601",
      output_index: 1,
      address: "addr_test1authority",
      inline_datum: "01",
      amount: [{ unit: `${policy}00259a20${fingerprint}`, quantity: "1" }],
    },
  ];

  assert.deepEqual(findBallotPairs(utxos), [
    {
      fingerprint,
      policyId: policy,
      definitionAssetUnit: `${policy}00258a50${fingerprint}`,
      instanceAssetUnit: `${policy}00259a20${fingerprint}`,
      definitionUtxo: utxos[0],
      instanceUtxo: utxos[1],
    },
  ]);
});

test("accepts Hydra fanout script input without requiring datum equality", async () => {
  const pair = makePair("current-datum");
  const client = {
    async txUtxos(txHash: string) {
      assert.equal(txHash, "fanout-tx");
      return {
        outputs: [],
        inputs: [
          {
            tx_hash: "hydra-script-tx",
            output_index: 0,
            address: "addr_test1wptc3k5fdxcphvscript",
            inline_datum: "hydra-script-datum",
            amount: [{ unit: pair.instanceAssetUnit, quantity: "1" }],
          },
        ],
      };
    },
  };

  assert.deepEqual(await traceInstanceLineage(client, pair), {
    fanoutTxHash: "fanout-tx",
    fanoutInputAddress: "addr_test1wptc3k5fdxcphvscript",
    rebalanceHops: 0,
    warnings: [],
  });
});

test("rejects datum drift on normal payment-address rebalance hops", async () => {
  const pair = makePair("current-datum");
  const client = {
    async txUtxos() {
      return {
        outputs: [],
        inputs: [
          {
            tx_hash: "rebalance-input-tx",
            output_index: 0,
            address: "addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6",
            inline_datum: "different-datum",
            amount: [{ unit: pair.instanceAssetUnit, quantity: "1" }],
          },
        ],
      };
    },
  };

  await assert.rejects(
    () => traceInstanceLineage(client, pair),
    /datum changed during lineage trace/,
  );
});

test("builds Blockfrost public sanity endpoint paths", async () => {
  const client = new RecordingBlockfrostClient();

  await client.drepInfo("drep1abc");
  await client.poolInfo("pool1xyz");
  await client.txMetadataByLabel("867", { cbor: true, page: 2 });

  assert.deepEqual(client.paths, [
    "/governance/dreps/drep1abc",
    "/pools/pool1xyz",
    "/metadata/txs/labels/867/cbor?count=100&page=2&order=asc",
  ]);
});

function makePair(currentDatum: string): BallotPair {
  const policy = "1b7c93b7fc343b7d1db27fc7a55e360b8a724e7589e39636816ab431";
  const fingerprint = "5adee2c01f83ffd9442cdd0158abbaee9a07ec6a87b15086fcf33963";
  const definitionAssetUnit = `${policy}00258a50${fingerprint}`;
  const instanceAssetUnit = `${policy}00259a20${fingerprint}`;
  return {
    fingerprint,
    policyId: policy,
    definitionAssetUnit,
    instanceAssetUnit,
    definitionUtxo: {
      tx_hash: "definition-tx",
      output_index: 0,
      address: "addr_test1authority",
      inline_datum: "definition-datum",
      amount: [{ unit: definitionAssetUnit, quantity: "1" }],
    },
    instanceUtxo: {
      tx_hash: "fanout-tx",
      output_index: 1,
      address: "addr_test1authority",
      inline_datum: currentDatum,
      amount: [{ unit: instanceAssetUnit, quantity: "1" }],
    },
  };
}

class RecordingBlockfrostClient extends BlockfrostClient {
  paths: string[] = [];

  constructor() {
    super("preprod", "project-id", "https://blockfrost.test/api/v0");
  }

  override async getJson<T>(path: string): Promise<T> {
    this.paths.push(path);
    return {} as T;
  }
}
