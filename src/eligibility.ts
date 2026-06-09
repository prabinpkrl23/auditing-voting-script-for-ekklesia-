import type { Network } from "./types";

export type EligibilityStatus = "ok" | "warn" | "unchecked" | "fail";

export interface VerifiedVoterForEligibility {
  voterToken: string;
  voterId: string;
  role: string;
  credentialHrp?: string;
  calidusId?: string;
  version?: number;
}

export interface SnapshotEntry {
  voterId?: string;
  voterToken?: string;
  key?: string;
  id?: string;
  role?: string;
  group?: string;
  votingPower?: string | number;
  voting_power?: string | number;
  power?: string | number;
  poolId?: string;
  calidusId?: string;
  eligible?: boolean;
}

export interface EligibilitySnapshot {
  source?: string;
  snapshotHash?: string;
  snapshotEpoch?: number;
  entries: SnapshotEntry[];
  calidusToPool: Record<string, string>;
}

export interface PublicChainState {
  voterId: string;
  kind: "drep" | "pool";
  source: "blockfrost-current";
  active?: boolean;
  amount?: string;
  livePledge?: string;
  declaredPledge?: string;
  retired?: boolean;
  expired?: boolean;
  error?: string;
}

export interface EligibilityCheck {
  name: "signed-evidence" | "eligibility" | "role" | "voting-power" | "public-chain" | "calidus-to-pool";
  status: EligibilityStatus;
  detail: string;
}

export interface VoterEligibilityResult {
  voterToken: string;
  voterId: string;
  role: string;
  calidusId?: string;
  snapshotVotingPower?: string;
  checks: EligibilityCheck[];
}

export interface EligibilityAssessment {
  network: Network;
  admin: string;
  fingerprint: string;
  ballotId: string;
  snapshot?: EligibilitySnapshot;
  voters: VoterEligibilityResult[];
  summary: Record<EligibilityStatus, number> & { voters: number };
}

interface AssessOptions {
  network: Network;
  admin: string;
  fingerprint: string;
  ballotId: string;
  voters: VerifiedVoterForEligibility[];
  snapshot?: EligibilitySnapshot;
  publicChain?: Record<string, PublicChainState>;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function normalizeRole(role: string | undefined): string | undefined {
  if (!role) {
    return undefined;
  }
  const lowered = role.toLowerCase();
  return lowered === "calidus" ? "pool" : lowered;
}

function asPower(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  return undefined;
}

function entryIds(entry: SnapshotEntry): string[] {
  return [entry.voterId, entry.voterToken, entry.key, entry.id].filter((value): value is string => Boolean(value));
}

function entryPower(entry: SnapshotEntry | undefined): string | undefined {
  if (!entry) {
    return undefined;
  }
  return asPower(entry.votingPower) ?? asPower(entry.voting_power) ?? asPower(entry.power);
}

function entryRole(entry: SnapshotEntry | undefined): string | undefined {
  return normalizeRole(entry?.role ?? entry?.group);
}

function normalizeEntry(value: unknown): SnapshotEntry | undefined {
  if (typeof value === "string") {
    return { voterId: value };
  }
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  return record as unknown as SnapshotEntry;
}

function entriesFromUnknown(value: unknown): SnapshotEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(normalizeEntry).filter((entry): entry is SnapshotEntry => Boolean(entry));
}

function entriesFromPowerMap(value: unknown): SnapshotEntry[] {
  const record = asRecord(value);
  if (!record) {
    return [];
  }
  return Object.entries(record).map(([id, power]) => {
    const powerRecord = asRecord(power);
    if (powerRecord) {
      return { voterId: id, ...powerRecord } as SnapshotEntry;
    }
    return { voterId: id, votingPower: asPower(power) };
  });
}

function mergeEntry(base: SnapshotEntry | undefined, next: SnapshotEntry): SnapshotEntry {
  return { ...(base ?? {}), ...next };
}

export function loadSnapshotFromJson(json: unknown, source?: string): EligibilitySnapshot {
  const record = asRecord(json) ?? {};
  const directEntries = [
    ...entriesFromUnknown(record.eligibleKeys),
    ...entriesFromUnknown(record.voters),
    ...entriesFromUnknown(record.eligibleVoters),
    ...entriesFromUnknown(record.entries),
    ...entriesFromPowerMap(record.votingPowers),
  ];
  const byId = new Map<string, SnapshotEntry>();
  for (const entry of directEntries) {
    const ids = entryIds(entry);
    if (ids.length === 0) {
      continue;
    }
    for (const id of ids) {
      byId.set(id, mergeEntry(byId.get(id), entry));
    }
  }

  const calidusToPool: Record<string, string> = {};
  const calidusRecord = asRecord(record.calidusToPool);
  if (calidusRecord) {
    for (const [calidusId, poolId] of Object.entries(calidusRecord)) {
      if (typeof poolId === "string") {
        calidusToPool[calidusId] = poolId;
      }
    }
  }
  for (const entry of byId.values()) {
    if (entry.calidusId && entry.poolId) {
      calidusToPool[entry.calidusId] = entry.poolId;
    }
  }

  return {
    source,
    snapshotHash: typeof record.snapshotHash === "string" ? record.snapshotHash : undefined,
    snapshotEpoch: typeof record.snapshotEpoch === "number" ? record.snapshotEpoch : undefined,
    entries: Array.from(byId.values()),
    calidusToPool,
  };
}

function snapshotIndex(snapshot: EligibilitySnapshot | undefined): Map<string, SnapshotEntry> {
  const index = new Map<string, SnapshotEntry>();
  for (const entry of snapshot?.entries ?? []) {
    for (const id of entryIds(entry)) {
      index.set(id, entry);
    }
  }
  return index;
}

function check(
  name: EligibilityCheck["name"],
  status: EligibilityStatus,
  detail: string,
): EligibilityCheck {
  return { name, status, detail };
}

function publicChainCheck(voter: VerifiedVoterForEligibility, state: PublicChainState | undefined): EligibilityCheck {
  if (!state) {
    return check(
      "public-chain",
      "unchecked",
      "no public Blockfrost sanity state was fetched for this voter",
    );
  }
  if (state.error) {
    return check("public-chain", "warn", `current-chain lookup failed: ${state.error}`);
  }
  if (state.kind === "drep") {
    return check(
      "public-chain",
      "warn",
      `current-chain DRep amount=${state.amount ?? "unknown"} active=${String(state.active)} retired=${String(state.retired)} expired=${String(state.expired)}`,
    );
  }
  return check(
    "public-chain",
    "warn",
    `current-chain pool livePledge=${state.livePledge ?? "unknown"} declaredPledge=${state.declaredPledge ?? "unknown"} active=${String(state.active)}`,
  );
}

function calidusCheck(
  voter: VerifiedVoterForEligibility,
  entry: SnapshotEntry | undefined,
  snapshot: EligibilitySnapshot | undefined,
): EligibilityCheck {
  if (!voter.calidusId) {
    return check("calidus-to-pool", "ok", "not a Calidus vote");
  }
  const expectedPool = snapshot?.calidusToPool[voter.calidusId] ?? entry?.poolId;
  if (!expectedPool) {
    return check(
      "calidus-to-pool",
      "unchecked",
      "Calidus signer was verified, but no L1 Calidus-to-pool registry mapping was provided",
    );
  }
  if (expectedPool !== voter.voterId) {
    return check(
      "calidus-to-pool",
      "fail",
      `Calidus ${voter.calidusId} maps to ${expectedPool}, not voter pool ${voter.voterId}`,
    );
  }
  return check("calidus-to-pool", "ok", `Calidus ${voter.calidusId} maps to pool ${expectedPool}`);
}

function assessVoter(
  voter: VerifiedVoterForEligibility,
  entry: SnapshotEntry | undefined,
  snapshot: EligibilitySnapshot | undefined,
  publicChain?: PublicChainState,
): VoterEligibilityResult {
  const checks: EligibilityCheck[] = [
    check("signed-evidence", "ok", `verified signed voter evidence v${voter.version ?? "?"}`),
  ];

  if (!snapshot) {
    checks.push(check("eligibility", "unchecked", "authority eligibility snapshot was not provided"));
    checks.push(check("voting-power", "unchecked", "authority voting-power snapshot was not provided"));
  } else if (!entry) {
    checks.push(check("eligibility", "fail", "voter was not found in the provided snapshot"));
  } else if (entry.eligible === false) {
    checks.push(check("eligibility", "fail", "snapshot marks voter as ineligible"));
  } else {
    checks.push(check("eligibility", "ok", "voter is present in the authority snapshot"));
  }

  if (snapshot && entry && entry.eligible !== false) {
    const expectedRole = entryRole(entry);
    const actualRole = normalizeRole(voter.role);
    if (!expectedRole) {
      checks.push(check("role", "unchecked", "snapshot entry does not include a role/group"));
    } else if (expectedRole !== actualRole) {
      checks.push(check("role", "fail", `snapshot role ${expectedRole} does not match signed role ${actualRole}`));
    } else {
      checks.push(check("role", "ok", `signed role ${actualRole} matches snapshot`));
    }

    const power = entryPower(entry);
    if (!power) {
      checks.push(check("voting-power", "unchecked", "snapshot entry does not include votingPower"));
    } else {
      checks.push(check("voting-power", "ok", `snapshot votingPower=${power}`));
    }
  }

  if (publicChain) {
    checks.push(publicChainCheck(voter, publicChain));
  }
  checks.push(calidusCheck(voter, entry, snapshot));

  return {
    voterToken: voter.voterToken,
    voterId: voter.voterId,
    role: normalizeRole(voter.role) ?? voter.role,
    calidusId: voter.calidusId,
    snapshotVotingPower: entryPower(entry),
    checks,
  };
}

export function assessEligibility(options: AssessOptions): EligibilityAssessment {
  const index = snapshotIndex(options.snapshot);
  const voters = options.voters.map((voter) =>
    assessVoter(
      voter,
      index.get(voter.voterId) ?? index.get(voter.voterToken),
      options.snapshot,
      options.publicChain?.[voter.voterId],
    ),
  );
  const summary: EligibilityAssessment["summary"] = {
    voters: voters.length,
    ok: 0,
    warn: 0,
    unchecked: 0,
    fail: 0,
  };
  for (const voter of voters) {
    for (const item of voter.checks) {
      summary[item.status] += 1;
    }
  }
  return {
    network: options.network,
    admin: options.admin,
    fingerprint: options.fingerprint,
    ballotId: options.ballotId,
    snapshot: options.snapshot,
    voters,
    summary,
  };
}

function statusLabel(status: EligibilityStatus): string {
  return status.toUpperCase().padEnd(9);
}

function assessmentState(assessment: EligibilityAssessment): string {
  if (assessment.summary.fail > 0) {
    return "FAILED";
  }
  if (assessment.summary.unchecked > 0) {
    return "INCOMPLETE";
  }
  if (assessment.summary.warn > 0) {
    return "PASSED WITH WARNINGS";
  }
  return "PASSED";
}

export function formatEligibilityReport(assessment: EligibilityAssessment): string {
  const sep = "=".repeat(78);
  const lines: string[] = [];
  lines.push(sep);
  lines.push(`Ekklesia eligibility and voting-power audit - ${assessment.network}`);
  lines.push(sep);
  lines.push(`Admin wallet: ${assessment.admin}`);
  lines.push(`Fingerprint:  ${assessment.fingerprint}`);
  lines.push(`Ballot ID:    ${assessment.ballotId}`);
  if (assessment.snapshot) {
    lines.push(`Snapshot:     ${assessment.snapshot.source ?? "provided"}`);
    lines.push(`Snapshot hash:${assessment.snapshot.snapshotHash ? ` ${assessment.snapshot.snapshotHash}` : " not provided"}`);
    lines.push(`Snapshot epoch:${assessment.snapshot.snapshotEpoch ? ` ${assessment.snapshot.snapshotEpoch}` : " not provided"}`);
  } else {
    lines.push("Snapshot:     not provided");
  }
  lines.push("");

  for (const voter of assessment.voters) {
    const calidus = voter.calidusId ? ` calidus=${voter.calidusId}` : "";
    const power = voter.snapshotVotingPower ? ` snapshotVotingPower=${voter.snapshotVotingPower}` : "";
    lines.push(`Voter ${voter.voterToken}`);
    lines.push(`  voterId=${voter.voterId} role=${voter.role}${calidus}${power}`);
    for (const item of voter.checks) {
      lines.push(`  [${statusLabel(item.status)}] ${item.name}: ${item.detail}`);
    }
  }

  lines.push("");
  lines.push(sep);
  lines.push(
    `AUDIT ${assessmentState(assessment)}  (${assessment.summary.ok} ok, ${assessment.summary.warn} warn, ${assessment.summary.unchecked} unchecked, ${assessment.summary.fail} fail)`,
  );
  return lines.join("\n");
}
