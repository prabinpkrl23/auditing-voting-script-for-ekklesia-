import { writeFile } from "node:fs/promises";
import { formatAuditReport } from "./reporter";
import { buildVoterReceipt } from "./receipt";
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

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const network = (typeof args.network === "string" ? args.network : "preprod") as Network;
  if (!["mainnet", "preprod", "preview"].includes(network)) {
    throw new Error(`Unsupported --network ${network}`);
  }

  const report = await verifyEkklesiaBallot({
    network,
    admin: requireString(args, "admin"),
    blockfrostKey: requireString(args, "blockfrost-key"),
    ipfsGateway: typeof args["ipfs-gateway"] === "string" ? args["ipfs-gateway"] : undefined,
    fingerprint: typeof args.fingerprint === "string" ? args.fingerprint : undefined,
    voter: typeof args.voter === "string" ? args.voter : undefined,
    maxVoteVersion: typeof args["max-vote-version"] === "string" ? Number(args["max-vote-version"]) : undefined,
    skipLineage: args["skip-lineage"] === true,
    skipHistory: args["skip-history"] === true,
    skipSignatures: args["skip-signatures"] === true,
  });

  console.log(formatAuditReport(report));
  if (report.checks.some((check) => !check.ok)) {
    process.exitCode = 1;
  }
  if (typeof args["voter-receipt"] === "string") {
    await writeFile(args["voter-receipt"], `${JSON.stringify(buildVoterReceipt(report), null, 2)}\n`, "utf8");
    console.log(`\nWrote voter receipt -> ${args["voter-receipt"]}`);
  }
}

main().catch((error) => {
  console.error(`AUDIT FAILED: ${(error as Error).message}`);
  process.exitCode = 1;
});
