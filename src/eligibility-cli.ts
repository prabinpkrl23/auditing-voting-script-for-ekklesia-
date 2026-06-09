import { BlockfrostClient } from "./blockfrost";
import {
  assessEligibility,
  formatEligibilityReport,
  loadSnapshotFromJson,
} from "./eligibility";
import type { EligibilitySnapshot, PublicChainState } from "./eligibility";
import { loadJsonSource } from "./json-source";
import { verifyEkklesiaBallot } from "./verifier";
import type { Network } from "./types";

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item?.startsWith("--")) {
      continue;
    }
    const key = item.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function requireString(args: Record<string, string | boolean>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing required --${key}`);
  }
  return value;
}

function parseNetwork(value: string | boolean | undefined): Network {
  const network = (typeof value === "string" ? value : "preprod") as Network;
  if (!["mainnet", "preprod", "preview"].includes(network)) {
    throw new Error(`Unsupported --network ${network}`);
  }
  return network;
}

async function loadSnapshot(snapshotSource?: string, calidusMapSource?: string): Promise<EligibilitySnapshot | undefined> {
  if (!snapshotSource && !calidusMapSource) {
    return undefined;
  }
  const snapshot = snapshotSource
    ? loadSnapshotFromJson(await loadJsonSource(snapshotSource), snapshotSource)
    : loadSnapshotFromJson({}, "calidus-map-only");
  if (calidusMapSource) {
    const mapJson = await loadJsonSource(calidusMapSource);
    const mapRecord = typeof mapJson === "object" && mapJson !== null && !Array.isArray(mapJson)
      ? (mapJson as Record<string, unknown>)
      : {};
    for (const [calidusId, poolId] of Object.entries(mapRecord)) {
      if (typeof poolId === "string") {
        snapshot.calidusToPool[calidusId] = poolId;
      }
    }
  }
  return snapshot;
}

function publicKind(voterId: string): "drep" | "pool" | undefined {
  if (voterId.startsWith("drep")) {
    return "drep";
  }
  if (voterId.startsWith("pool")) {
    return "pool";
  }
  return undefined;
}

async function fetchPublicChainStates(
  client: BlockfrostClient,
  voters: Array<{ voterId: string }>,
): Promise<Record<string, PublicChainState>> {
  const states: Record<string, PublicChainState> = {};
  for (const voter of voters) {
    const kind = publicKind(voter.voterId);
    if (!kind) {
      continue;
    }
    try {
      if (kind === "drep") {
        const info = await client.drepInfo(voter.voterId);
        states[voter.voterId] = {
          voterId: voter.voterId,
          kind,
          source: "blockfrost-current",
          active: info.active,
          amount: info.amount,
          retired: info.retired,
          expired: info.expired,
        };
      } else {
        const info = await client.poolInfo(voter.voterId);
        states[voter.voterId] = {
          voterId: voter.voterId,
          kind,
          source: "blockfrost-current",
          active: info.active,
          livePledge: info.live_pledge,
          declaredPledge: info.declared_pledge,
        };
      }
    } catch (error) {
      states[voter.voterId] = {
        voterId: voter.voterId,
        kind,
        source: "blockfrost-current",
        error: (error as Error).message,
      };
    }
  }
  return states;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const network = parseNetwork(args.network);
  const admin = requireString(args, "admin");
  const blockfrostKey = requireString(args, "blockfrost-key");

  const audit = await verifyEkklesiaBallot({
    network,
    admin,
    blockfrostKey,
    ipfsGateway: typeof args["ipfs-gateway"] === "string" ? args["ipfs-gateway"] : undefined,
    fingerprint: typeof args.fingerprint === "string" ? args.fingerprint : undefined,
    maxVoteVersion: typeof args["max-vote-version"] === "string" ? Number(args["max-vote-version"]) : undefined,
    skipLineage: args["skip-lineage"] === true,
  });

  const snapshot = await loadSnapshot(
    typeof args.snapshot === "string" ? args.snapshot : undefined,
    typeof args["calidus-map"] === "string" ? args["calidus-map"] : undefined,
  );
  const blockfrost = new BlockfrostClient(network, blockfrostKey);
  const publicChain = args["skip-public-chain"] === true
    ? undefined
    : await fetchPublicChainStates(blockfrost, audit.voters);

  const assessment = assessEligibility({
    network,
    admin,
    fingerprint: audit.fingerprint,
    ballotId: audit.settlement.ballotId,
    voters: audit.voters,
    snapshot,
    publicChain,
  });

  console.log(formatEligibilityReport(assessment));
}

main().catch((error) => {
  console.error(`ELIGIBILITY AUDIT FAILED: ${(error as Error).message}`);
  process.exitCode = 1;
});
