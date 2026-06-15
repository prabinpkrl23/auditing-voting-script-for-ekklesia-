import { BlockfrostClient, findBallotPairs, traceInstanceLineage } from "./blockfrost";
import { blake2b256Hex, canonicalJson, normalizeHex } from "./crypto";
import { verifyWitness } from "./cose";
import { decodeBallotDefinitionDatum, decodeBallotInstanceDatum } from "./datum";
import { verifyHistoryChain } from "./history";
import { IpfsClient } from "./ipfs";
import {
  ballotRootFromQuestionContentHashes,
  ballotRootFromQuestions,
  verifyEvidenceProof,
} from "./merkle";
import { recomputeQuestionTallies } from "./tally";
import type {
  AuditCheck,
  AuditReport,
  BallotJson,
  HistoryEntry,
  MatchedEvidence,
  Network,
  ProofPackage,
  ProofPackageEntry,
  VoteEvidence,
} from "./types";

export interface VerifyOptions {
  network: Network;
  admin: string;
  blockfrostKey: string;
  ipfsGateway?: string;
  fingerprint?: string;
  voter?: string;
  maxVoteVersion?: number;
  skipLineage?: boolean;
  skipHistory?: boolean;
  skipSignatures?: boolean;
}

export const DEFAULT_MAX_VOTE_VERSION = 50;

function pushCheck(checks: AuditCheck[], name: string, ok: boolean, detail?: string): void {
  checks.push({ name, ok, detail });
}

function isHexWithBytes(value: string, bytes: number): boolean {
  return new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`).test(value);
}

export function resolveExpectedSignedPayloadBallotId(
  settlementBallotId: string,
  matchedEvidence: Array<{ evidence: { ekklesia: { signedPayload: { ballotId: string } } } }>,
): string {
  const signedBallotIds = new Set(
    matchedEvidence.map((matched) => matched.evidence.ekklesia.signedPayload.ballotId),
  );
  if (signedBallotIds.size === 0) {
    throw new Error("No matched vote evidence available to resolve signed payload ballot id");
  }
  if (signedBallotIds.size > 1) {
    throw new Error(`Inconsistent signed payload ballot ids: ${Array.from(signedBallotIds).join(", ")}`);
  }

  const signedBallotId = Array.from(signedBallotIds)[0]!;
  if (settlementBallotId === signedBallotId) {
    return settlementBallotId;
  }

  if (isHexWithBytes(settlementBallotId, 28) && isHexWithBytes(signedBallotId, 12)) {
    return signedBallotId;
  }

  return settlementBallotId;
}

async function findMatchedEvidence(
  ipfs: IpfsClient,
  evidenceCid: string,
  entry: ProofPackageEntry,
  maxVoteVersion: number,
): Promise<MatchedEvidence> {
  const errors: string[] = [];
  for (let version = 1; version <= maxVoteVersion; version += 1) {
    const path = `vote-${entry.name}-v${version}.json`;
    try {
      const { raw, json } = await ipfs.fetchJson<VoteEvidence>(evidenceCid, path);
      const hash = blake2b256Hex(canonicalJson(json));
      if (normalizeHex(hash) === normalizeHex(entry.contentHashHex)) {
        return {
          proofEntry: entry,
          evidence: json,
          version,
          contentHashHex: hash,
          raw,
        };
      }
      errors.push(`${path} hash ${hash} did not match committed hash`);
    } catch (error) {
      errors.push(`${path}: ${(error as Error).message}`);
    }
  }
  throw new Error(`No matching vote evidence for ${entry.name}: ${errors.join("; ")}`);
}

async function fetchHistory(
  ipfs: IpfsClient,
  evidenceCid: string,
  tokenName: string,
  voterId: string,
): Promise<HistoryEntry[]> {
  const candidates = [`history/${voterId}.json`, `history/${tokenName}.json`];
  const errors: string[] = [];
  for (const path of candidates) {
    try {
      return (await ipfs.fetchJson<HistoryEntry[]>(evidenceCid, path)).json;
    } catch (error) {
      errors.push(`${path}: ${(error as Error).message}`);
    }
  }
  throw new Error(`Unable to fetch history for ${voterId}: ${errors.join("; ")}`);
}

function normalizePublishedQuestionTallies(resultsJson: unknown): unknown {
  if (
    typeof resultsJson === "object" &&
    resultsJson !== null &&
    "questionTallies" in resultsJson &&
    Array.isArray((resultsJson as { questionTallies?: unknown }).questionTallies)
  ) {
    return (resultsJson as { questionTallies: unknown }).questionTallies;
  }
  throw new Error("results.json is missing questionTallies[]");
}

function publishedQuestionTallies(resultsJson: unknown): unknown[] {
  const tallies = normalizePublishedQuestionTallies(resultsJson);
  if (!Array.isArray(tallies)) {
    throw new Error("results.json questionTallies is not an array");
  }
  return tallies;
}

function resultNumber(resultsJson: unknown, key: "totalVoters"): number | undefined {
  if (typeof resultsJson !== "object" || resultsJson === null) {
    return undefined;
  }
  const value = (resultsJson as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

function resultRecord(resultsJson: unknown, key: "votersByRole"): Record<string, number> | undefined {
  if (typeof resultsJson !== "object" || resultsJson === null) {
    return undefined;
  }
  const value = (resultsJson as Record<string, unknown>)[key];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const out: Record<string, number> = {};
  for (const [role, count] of Object.entries(value)) {
    if (typeof count === "number") {
      out[role] = count;
    }
  }
  return out;
}

function isAbstainSelection(selection: unknown[] | undefined): boolean {
  if (!selection || selection.length === 0) {
    return true;
  }
  return selection.every((item) => {
    if (item === "abstain") {
      return true;
    }
    return typeof item === "object" && item !== null && (item as { abstain?: unknown }).abstain === true;
  });
}

function hasActiveSelection(votes: Array<{ selection?: unknown[]; abstain?: boolean }>): boolean {
  return votes.some((vote) => vote.abstain !== true && !isAbstainSelection(vote.selection));
}

function countByRole(voters: Array<{ role: string }>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const voter of voters) {
    counts[voter.role] = (counts[voter.role] ?? 0) + 1;
  }
  return counts;
}

function voterMatches(matched: MatchedEvidence, selector: string): boolean {
  return (
    matched.proofEntry.name === selector ||
    matched.evidence.ekklesia.voterId === selector ||
    matched.evidence.ekklesia.calidusDeclaration?.calidusId === selector
  );
}

function participationSummary(voters: Array<{ role: string; votes: Array<{ selection?: unknown[]; abstain?: boolean }> }>) {
  const byRole: Record<string, { active: number; abstainOnly: number }> = {};
  let active = 0;
  let abstainOnly = 0;
  for (const voter of voters) {
    byRole[voter.role] ??= { active: 0, abstainOnly: 0 };
    const roleBucket = byRole[voter.role]!;
    if (hasActiveSelection(voter.votes)) {
      active += 1;
      roleBucket.active += 1;
    } else {
      abstainOnly += 1;
      roleBucket.abstainOnly += 1;
    }
  }
  return { active, abstainOnly, byRole };
}

export async function verifyEkklesiaBallot(options: VerifyOptions): Promise<AuditReport> {
  const checks: AuditCheck[] = [];
  const blockfrost = new BlockfrostClient(options.network, options.blockfrostKey);
  const ipfs = new IpfsClient(options.ipfsGateway);
  const maxVoteVersion = options.maxVoteVersion ?? DEFAULT_MAX_VOTE_VERSION;

  const utxos = await blockfrost.addressUtxos(options.admin);
  const pairs = findBallotPairs(utxos);
  const pair = options.fingerprint
    ? pairs.find((candidate) => candidate.fingerprint === options.fingerprint)
    : pairs[0];
  if (!pair) {
    throw new Error(`find (600)/(601) ballot pair failed: pairs found: ${pairs.length}`);
  }

  if (!pair.definitionUtxo.inline_datum || !pair.instanceUtxo.inline_datum) {
    throw new Error("Ballot pair UTxOs must both carry inline datums");
  }
  const ballotDatum = decodeBallotDefinitionDatum(pair.definitionUtxo.inline_datum);
  const settlementDatum = decodeBallotInstanceDatum(pair.instanceUtxo.inline_datum);
  if (ballotDatum.authority !== options.admin) {
    throw new Error(`authority ${ballotDatum.authority} does not match admin ${options.admin}`);
  }

  const ballotResponse = await ipfs.fetchJson<BallotJson>(ballotDatum.ballotCid);
  pushCheck(
    checks,
    "question count matches datum",
    ballotResponse.json.questions.length === ballotDatum.questionCount,
    `${ballotResponse.json.questions.length} vs ${ballotDatum.questionCount}`,
  );
  const fullQuestionRoot = ballotRootFromQuestions(ballotResponse.json.questions);
  const contentHashRoot = ballotRootFromQuestionContentHashes(ballotResponse.json.questions);
  const matchedMode = fullQuestionRoot === ballotDatum.merkleRoot ? "full-question" : "content-hash-only";
  pushCheck(
    checks,
    "ballot Merkle root matches (600)",
    fullQuestionRoot === ballotDatum.merkleRoot || contentHashRoot === ballotDatum.merkleRoot,
    `full=${fullQuestionRoot}; contentHashOnly=${contentHashRoot}`,
  );

  const resultsResponse = await ipfs.fetchJson<unknown>(settlementDatum.evidenceCid, "results.json");
  pushCheck(
    checks,
    "results.json hash matches (601)",
    blake2b256Hex(resultsResponse.raw) === settlementDatum.resultsHash,
  );

  const proofPackage = (await ipfs.fetchJson<ProofPackage>(settlementDatum.evidenceCid, "proof-package.json")).json;
  pushCheck(
    checks,
    "proof package root matches (601)",
    normalizeHex(proofPackage.rootHex) === normalizeHex(settlementDatum.evidenceMerkleRoot),
  );

  for (const entry of proofPackage.files) {
    pushCheck(
      checks,
      `Merkle proof for ${entry.name}`,
      verifyEvidenceProof(entry, settlementDatum.evidenceMerkleRoot),
    );
  }

  const matchedEvidence: MatchedEvidence[] = [];
  for (const entry of proofPackage.files) {
    try {
      const matched = await findMatchedEvidence(ipfs, settlementDatum.evidenceCid, entry, maxVoteVersion);
      matchedEvidence.push(matched);
      pushCheck(
        checks,
        `vote evidence hash for ${entry.name}`,
        normalizeHex(matched.contentHashHex) === normalizeHex(entry.contentHashHex),
        `v${matched.version}`,
      );
    } catch (error) {
      pushCheck(checks, `vote evidence hash for ${entry.name}`, false, (error as Error).message);
    }
  }

  const signatureResults: AuditReport["signatureResults"] = [];
  if (!options.skipSignatures) {
    let expectedSignedPayloadBallotId: string | undefined;
    try {
      expectedSignedPayloadBallotId = resolveExpectedSignedPayloadBallotId(
        settlementDatum.ballotId,
        matchedEvidence,
      );
      pushCheck(
        checks,
        "signed payload ballot id scope",
        true,
        expectedSignedPayloadBallotId === settlementDatum.ballotId
          ? undefined
          : `using signedPayload.ballotId ${expectedSignedPayloadBallotId}; (601).ballotId is fingerprint ${settlementDatum.ballotId}`,
      );
    } catch (error) {
      pushCheck(checks, "signed payload ballot id scope", false, (error as Error).message);
    }

    if (expectedSignedPayloadBallotId) {
      for (const matched of matchedEvidence) {
        const evidence = matched.evidence;
        const alternateCredentialId = evidence.ekklesia.calidusDeclaration?.calidusId;
        for (const witness of evidence.ekklesia.witnesses) {
          try {
            const verified = verifyWitness(witness, evidence.ekklesia.signedPayload, {
              ballotId: expectedSignedPayloadBallotId,
              nonce: matched.version,
              voterId: evidence.ekklesia.voterId,
              alternateCredentialId,
            });
            const ok = verified.valid && verified.credentialMatched;
            signatureResults.push({
              voterToken: matched.proofEntry.name,
              credentialHrp: evidence.ekklesia.credentialHrp ?? "unknown",
              calidus: Boolean(alternateCredentialId),
              valid: verified.valid,
              credentialMatched: verified.credentialMatched,
              detail: ok ? undefined : `valid=${verified.valid} credentialMatched=${verified.credentialMatched}`,
            });
            pushCheck(
              checks,
              `COSE signature for ${matched.proofEntry.name}`,
              ok,
              `valid=${verified.valid} credentialMatched=${verified.credentialMatched}`,
            );
          } catch (error) {
            const detail = (error as Error).message;
            signatureResults.push({
              voterToken: matched.proofEntry.name,
              credentialHrp: evidence.ekklesia.credentialHrp ?? "unknown",
              calidus: Boolean(alternateCredentialId),
              valid: false,
              credentialMatched: false,
              detail,
            });
            pushCheck(checks, `COSE signature for ${matched.proofEntry.name}`, false, detail);
          }
        }
      }
    }
  }

  const historyResults: AuditReport["historyResults"] = [];
  if (!options.skipHistory) {
    for (const matched of matchedEvidence) {
      try {
        const history = await fetchHistory(
          ipfs,
          settlementDatum.evidenceCid,
          matched.proofEntry.name,
          matched.evidence.ekklesia.voterId,
        );
        matched.history = history;
        const result = verifyHistoryChain(history, {
          committedVoteHash: matched.proofEntry.contentHashHex,
          windowOpen: ballotDatum.windowOpen,
          windowClose: ballotDatum.windowClose,
        });
        const detail = result.errors.join("; ");
        historyResults.push({
          voterToken: matched.proofEntry.name,
          entries: history.length,
          ok: result.ok,
          detail: result.ok ? undefined : detail,
        });
        pushCheck(checks, `history chain for ${matched.proofEntry.name}`, result.ok, detail);
      } catch (error) {
        const detail = (error as Error).message;
        historyResults.push({ voterToken: matched.proofEntry.name, ok: false, detail });
        pushCheck(checks, `history chain for ${matched.proofEntry.name}`, false, detail);
      }
    }
  }

  const voters = matchedEvidence.map((matched) => ({
    role: matched.evidence.ekklesia.credentialHrp ?? "unknown",
    votes: matched.evidence.ekklesia.signedPayload.votes,
  }));
  const tallyResults: AuditReport["tallyResults"] = [];
  try {
    const recomputed = recomputeQuestionTallies(ballotResponse.json.questions, voters);
    const publishedTallies = publishedQuestionTallies(resultsResponse.json);
    for (const tally of recomputed) {
      const published = publishedTallies.find((item) => {
        return (
          typeof item === "object" &&
          item !== null &&
          (item as { questionId?: unknown }).questionId === tally.questionId
        );
      });
      const ok = JSON.stringify(tally) === JSON.stringify(published);
      const detail = ok ? undefined : "published tally mismatch";
      tallyResults.push({
        questionId: tally.questionId,
        method: tally.method,
        title: ballotResponse.json.questions.find((question) => question.questionId === tally.questionId)?.question,
        ok,
        detail,
      });
      pushCheck(checks, `question tally ${tally.questionId}`, ok, detail ?? tally.method);
    }
  } catch (error) {
    const detail = (error as Error).message;
    for (const question of ballotResponse.json.questions) {
      tallyResults.push({
        questionId: question.questionId,
        method: question.method,
        title: question.question,
        ok: false,
        detail,
      });
      pushCheck(checks, `question tally ${question.questionId}`, false, detail);
    }
  }

  let lineage: AuditReport["lineage"];
  if (!options.skipLineage) {
    try {
      lineage = await traceInstanceLineage(blockfrost, pair);
      pushCheck(
        checks,
        "(601) lineage reaches Hydra fanout",
        Boolean(lineage.fanoutTxHash),
        lineage.warnings.join("; "),
      );
    } catch (error) {
      const detail = (error as Error).message;
      lineage = { rebalanceHops: 0, warnings: [detail] };
      pushCheck(checks, "(601) lineage reaches Hydra fanout", false, detail);
    }
  }

  const votersByRole = resultRecord(resultsResponse.json, "votersByRole") ?? countByRole(voters);
  const totalVoters = resultNumber(resultsResponse.json, "totalVoters") ?? matchedEvidence.length;
  let selectedVoter: AuditReport["selectedVoter"];
  if (options.voter) {
    const selected = matchedEvidence.find((matched) => voterMatches(matched, options.voter!));
    if (!selected) {
      throw new Error(`Selected voter ${options.voter} was not found in verified evidence`);
    }
    selectedVoter = {
      voterToken: selected.proofEntry.name,
      voterId: selected.evidence.ekklesia.voterId,
      role:
        selected.evidence.ekklesia.credentialHrp ??
        selected.evidence.responderRole ??
        "unknown",
      version: selected.version,
      calidusId: selected.evidence.ekklesia.calidusDeclaration?.calidusId,
      voteHash: selected.proofEntry.contentHashHex,
      leafHash: selected.proofEntry.leafHashHex,
      merkleProof: selected.proofEntry.merkleProof,
      signatureVerified: signatureResults.some(
        (signature) =>
          signature.voterToken === selected.proofEntry.name &&
          signature.valid &&
          signature.credentialMatched,
      ),
      historyEntries: historyResults.find((history) => history.voterToken === selected.proofEntry.name)?.entries,
      history: (selected.history ?? []).map((entry, index, entries) => ({
        version: entry.version,
        txHash: entry.txHash,
        timestamp: entry.timestamp,
        voteHash: entry.voteHash,
        status: index === entries.length - 1 ? "COUNTED" : "superseded",
      })),
      answers: selected.evidence.ekklesia.signedPayload.votes.map((vote) => ({
        questionId: vote.questionId,
        title: ballotResponse.json.questions.find((question) => question.questionId === vote.questionId)?.question,
        selection: vote.selection,
        abstain: vote.abstain,
      })),
    };
  }

  return {
    network: options.network,
    admin: options.admin,
    blockfrostBase: blockfrost.baseUrl,
    ipfsGateway: ipfs.gatewayBase,
    utxoCount: utxos.length,
    ballotPairs: pairs.map((candidate) => ({ fingerprint: candidate.fingerprint, complete: true })),
    fingerprint: pair.fingerprint,
    policyId: pair.policyId,
    checks,
    ballot: ballotDatum,
    settlement: settlementDatum,
    voterCount: matchedEvidence.length,
    ballotRoot: {
      fullQuestionRoot,
      contentHashOnlyRoot: contentHashRoot,
      matchedMode,
    },
    resultsBytes: resultsResponse.raw.length,
    proofEntries: proofPackage.files,
    evidenceMatches: proofPackage.files.map((entry) => {
      const matched = matchedEvidence.find((candidate) => candidate.proofEntry.name === entry.name);
      if (matched) {
        return {
          voterToken: matched.proofEntry.name,
          version: matched.version,
        };
      }
      return {
        voterToken: entry.name,
        ok: false,
        detail:
          checks.find((check) => check.name === `vote evidence hash for ${entry.name}`)?.detail ??
          "No matching vote evidence",
      };
    }),
    voters: matchedEvidence.map((matched) => ({
      voterToken: matched.proofEntry.name,
      voterId: matched.evidence.ekklesia.voterId,
      role:
        matched.evidence.ekklesia.credentialHrp ??
        matched.evidence.responderRole ??
        "unknown",
      credentialHrp: matched.evidence.ekklesia.credentialHrp,
      calidusId: matched.evidence.ekklesia.calidusDeclaration?.calidusId,
      version: matched.version,
    })),
    signatureResults,
    historyResults,
    selectedVoter,
    lineage,
    tallyResults,
    summary: {
      totalVoters,
      votersByRole,
      participation: participationSummary(voters),
      questions: ballotResponse.json.questions.map((question) => ({
        questionId: question.questionId,
        method: question.method,
        title: question.question,
      })),
    },
  };
}
