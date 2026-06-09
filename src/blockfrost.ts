import type { BallotPair, BlockfrostUtxo, Network } from "./types";

const BALLOT_DEFINITION_PREFIX = "00258a50";
const BALLOT_INSTANCE_PREFIX = "00259a20";
const POLICY_ID_HEX_LENGTH = 56;

const BASE_URLS: Record<Network, string> = {
  mainnet: "https://cardano-mainnet.blockfrost.io/api/v0",
  preprod: "https://cardano-preprod.blockfrost.io/api/v0",
  preview: "https://cardano-preview.blockfrost.io/api/v0",
};

interface PendingPair {
  fingerprint: string;
  policyId: string;
  definitionAssetUnit?: string;
  instanceAssetUnit?: string;
  definitionUtxo?: BlockfrostUtxo;
  instanceUtxo?: BlockfrostUtxo;
}

export interface BlockfrostDrepInfo {
  drep_id: string;
  hex?: string;
  amount?: string;
  active?: boolean;
  active_epoch?: number;
  has_script?: boolean;
  last_active_epoch?: number;
  retired?: boolean;
  expired?: boolean;
}

export interface BlockfrostPoolInfo {
  pool_id: string;
  hex?: string;
  active?: boolean;
  live_pledge?: string;
  declared_pledge?: string;
  live_stake?: string;
  margin_cost?: number;
}

export interface BlockfrostTxMetadata {
  tx_hash: string;
  json_metadata?: unknown;
  cbor_metadata?: string;
  metadata?: unknown;
}

export class BlockfrostClient {
  readonly baseUrl: string;
  private readonly projectId: string;

  constructor(network: Network, projectId: string, baseUrl = BASE_URLS[network]) {
    this.baseUrl = baseUrl;
    this.projectId = projectId;
  }

  async getJson<T>(path: string): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      headers: { project_id: this.projectId },
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Blockfrost ${response.status} for ${path}: ${body}`);
    }
    return (await response.json()) as T;
  }

  async addressUtxos(address: string): Promise<BlockfrostUtxo[]> {
    const all: BlockfrostUtxo[] = [];
    for (let page = 1; ; page += 1) {
      const batch = await this.getJson<BlockfrostUtxo[]>(
        `/addresses/${address}/utxos?count=100&page=${page}&order=asc`,
      );
      all.push(...batch);
      if (batch.length < 100) {
        return all;
      }
    }
  }

  async txUtxos(txHash: string): Promise<{ inputs: BlockfrostUtxo[]; outputs: BlockfrostUtxo[] }> {
    return this.getJson(`/txs/${txHash}/utxos`);
  }

  async drepInfo(drepId: string): Promise<BlockfrostDrepInfo> {
    return this.getJson(`/governance/dreps/${encodeURIComponent(drepId)}`);
  }

  async poolInfo(poolId: string): Promise<BlockfrostPoolInfo> {
    return this.getJson(`/pools/${encodeURIComponent(poolId)}`);
  }

  async txMetadataByLabel(
    label: string,
    options: { cbor?: boolean; page?: number; count?: number; order?: "asc" | "desc" } = {},
  ): Promise<BlockfrostTxMetadata[]> {
    const count = options.count ?? 100;
    const page = options.page ?? 1;
    const order = options.order ?? "asc";
    const suffix = options.cbor ? "/cbor" : "";
    return this.getJson(
      `/metadata/txs/labels/${encodeURIComponent(label)}${suffix}?count=${count}&page=${page}&order=${order}`,
    );
  }
}

function inspectAsset(unit: string): { policyId: string; prefix: string; fingerprint: string } | null {
  if (unit === "lovelace" || unit.length <= POLICY_ID_HEX_LENGTH + 8) {
    return null;
  }
  const policyId = unit.slice(0, POLICY_ID_HEX_LENGTH);
  const assetName = unit.slice(POLICY_ID_HEX_LENGTH);
  const prefix = assetName.slice(0, 8);
  if (prefix !== BALLOT_DEFINITION_PREFIX && prefix !== BALLOT_INSTANCE_PREFIX) {
    return null;
  }
  return {
    policyId,
    prefix,
    fingerprint: assetName.slice(8),
  };
}

export function findBallotPairs(utxos: BlockfrostUtxo[]): BallotPair[] {
  const pairs = new Map<string, PendingPair>();
  for (const utxo of utxos) {
    for (const amount of utxo.amount) {
      if (amount.quantity !== "1") {
        continue;
      }
      const asset = inspectAsset(amount.unit);
      if (!asset) {
        continue;
      }
      const key = `${asset.policyId}.${asset.fingerprint}`;
      const pair = pairs.get(key) ?? {
        fingerprint: asset.fingerprint,
        policyId: asset.policyId,
      };
      if (asset.prefix === BALLOT_DEFINITION_PREFIX) {
        pair.definitionAssetUnit = amount.unit;
        pair.definitionUtxo = utxo;
      } else {
        pair.instanceAssetUnit = amount.unit;
        pair.instanceUtxo = utxo;
      }
      pairs.set(key, pair);
    }
  }

  return Array.from(pairs.values())
    .filter(
      (pair): pair is Required<PendingPair> =>
        Boolean(pair.definitionAssetUnit && pair.instanceAssetUnit && pair.definitionUtxo && pair.instanceUtxo),
    )
    .map((pair) => ({
      fingerprint: pair.fingerprint,
      policyId: pair.policyId,
      definitionAssetUnit: pair.definitionAssetUnit,
      instanceAssetUnit: pair.instanceAssetUnit,
      definitionUtxo: pair.definitionUtxo,
      instanceUtxo: pair.instanceUtxo,
    }));
}

export function utxoContainsAsset(utxo: BlockfrostUtxo, assetUnit: string): boolean {
  return utxo.amount.some((amount) => amount.unit === assetUnit && amount.quantity !== "0");
}

export interface TxUtxoClient {
  txUtxos(txHash: string): Promise<{ inputs: BlockfrostUtxo[]; outputs: BlockfrostUtxo[] }>;
}

function isScriptAddress(address: string): boolean {
  return address.startsWith("addr_test1w") || address.startsWith("addr1w");
}

export async function traceInstanceLineage(
  client: TxUtxoClient,
  pair: BallotPair,
): Promise<{ fanoutTxHash?: string; fanoutInputAddress?: string; rebalanceHops: number; warnings: string[] }> {
  let currentTxHash = pair.instanceUtxo.tx_hash;
  let currentDatum = pair.instanceUtxo.inline_datum ?? "";
  let rebalanceHops = 0;
  const warnings: string[] = [];
  const seen = new Set<string>();

  for (let depth = 0; depth < 20; depth += 1) {
    if (seen.has(currentTxHash)) {
      warnings.push("lineage loop detected");
      return { rebalanceHops, warnings };
    }
    seen.add(currentTxHash);
    const tx = await client.txUtxos(currentTxHash);
    const previous = tx.inputs.find((input) => utxoContainsAsset(input, pair.instanceAssetUnit));
    if (!previous) {
      warnings.push("no previous (601) input found");
      return { rebalanceHops, warnings };
    }
    if (isScriptAddress(previous.address)) {
      return { fanoutTxHash: currentTxHash, fanoutInputAddress: previous.address, rebalanceHops, warnings };
    }
    if ((previous.inline_datum ?? "") !== currentDatum) {
      throw new Error("(601) datum changed during lineage trace");
    }
    rebalanceHops += 1;
    currentTxHash = previous.tx_hash;
    currentDatum = previous.inline_datum ?? "";
  }

  warnings.push("lineage depth limit reached");
  return { rebalanceHops, warnings };
}
