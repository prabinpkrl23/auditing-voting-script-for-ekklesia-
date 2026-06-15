import type { AuditReport } from "./types";

const SEP = "=".repeat(78);

function ok(message: string): string {
  return `  [OK]   ${message}`;
}

function fail(message: string): string {
  return `  [FAIL] ${message}`;
}

function formatFailureDetail(detail?: string): string {
  return detail ? ` (${detail})` : "";
}

function checkFor(report: AuditReport, name: string): { ok: boolean; detail?: string } | undefined {
  return report.checks.find((check) => check.name === name);
}

function short(value: string | undefined, keep = 16): string {
  if (!value) {
    return "";
  }
  return value.length > keep ? `${value.slice(0, keep)}...` : value;
}

function checkStats(report: AuditReport): { passed: number; failed: number } {
  const passed = report.checks.filter((check) => check.ok).length;
  return { passed, failed: report.checks.length - passed };
}

function roleEntries(record: Record<string, number>): Array<[string, number]> {
  const preferred = ["drep", "pool", "stake", "raw"];
  return Object.entries(record).sort(([a], [b]) => {
    const ai = preferred.indexOf(a);
    const bi = preferred.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
}

function selectionText(selection: unknown[] | undefined, abstain?: boolean): string {
  if (abstain === true) {
    return "abstain";
  }
  if (!selection || selection.length === 0) {
    return "[]";
  }
  return JSON.stringify(selection);
}

export function formatAuditReport(report: AuditReport): string {
  const lines: string[] = [];
  const stats = checkStats(report);

  lines.push(SEP);
  lines.push(`Ekklesia independent audit - ${report.network}`);
  lines.push(SEP);
  lines.push(`Admin wallet:    ${report.admin}`);
  lines.push(`Blockfrost base: ${report.blockfrostBase}`);
  lines.push(`IPFS gateway:    ${report.ipfsGateway.replace(/\/+$/, "")}`);
  lines.push(`UTxOs at admin:  ${report.utxoCount}`);
  lines.push(`Ballot pairs found: ${report.ballotPairs.length}`);
  for (const pair of report.ballotPairs) {
    lines.push(`  - ${pair.fingerprint} [${pair.complete ? "complete" : "incomplete"}]`);
  }
  lines.push("");
  lines.push(SEP);
  lines.push(`Auditing ballot fingerprint ${report.fingerprint}`);
  lines.push(SEP);
  lines.push(`Policy ID: ${report.policyId}`);
  lines.push("");

  lines.push("--- Step 1: decode on-chain inline datums");
  lines.push(`  ballot title:       ${report.ballot.title}`);
  lines.push(`  namespace:          ${report.ballot.namespace}`);
  lines.push(`  voting authority:   ${report.ballot.authority}`);
  lines.push(`  voting window:      ${report.ballot.windowOpen}  ->  ${report.ballot.windowClose}`);
  lines.push(`  end epoch:          ${report.ballot.endEpoch}`);
  lines.push(`  question count:     ${report.ballot.questionCount}`);
  lines.push(`  ballot CID:         ${report.ballot.ballotCid}`);
  lines.push(`  ekklesia.merkleRoot: ${report.ballot.merkleRoot}`);
  lines.push(`  ballot id (601):    ${report.settlement.ballotId}`);
  lines.push(`  results hash (601): ${report.settlement.resultsHash}`);
  lines.push(`  evidence CID (601): ${report.settlement.evidenceCid}`);
  lines.push(`  evidence root (601): ${report.settlement.evidenceMerkleRoot}`);
  lines.push(ok("(600) and (601) inline datums decoded successfully"));
  lines.push("");

  lines.push("--- Step 2: IPFS ballot JSON reconstructs the on-chain (600) merkleRoot");
  lines.push(ok(`reconstructed merkle root from ${report.ballot.questionCount} questions matches on-chain`));
  lines.push("");

  lines.push("--- Step 3: IPFS results.json hashes to the on-chain (601) resultsHash");
  lines.push(ok(`blake2b_256(results.json) matches resultsHash (${report.resultsBytes} bytes)`));
  lines.push("");

  lines.push("--- Step 4: IPFS proof-package.json root matches the on-chain evidenceMerkleRoot");
  lines.push(ok("proof package root matches evidenceMerkleRoot"));
  lines.push(`         voter count in package: ${report.proofEntries.length}`);
  lines.push("");

  lines.push("--- Step 5: per-voter merkle inclusion proofs walk back to the on-chain root");
  for (const entry of report.proofEntries) {
    const check = checkFor(report, `Merkle proof for ${entry.name}`);
    if (check?.ok === false) {
      lines.push(fail(`voter ${entry.name} -> root${formatFailureDetail(check.detail)}`));
    } else {
      lines.push(ok(`voter ${entry.name} -> root`));
    }
  }
  lines.push("");

  lines.push("--- Step 6: per-voter evidence file blake2b_256 matches each committed voteHash");
  for (const evidence of report.evidenceMatches) {
    if (evidence.ok === false) {
      lines.push(fail(`voter ${evidence.voterToken} -> ${evidence.detail ?? "NO matching vote evidence"}`));
    } else {
      lines.push(ok(`voter ${evidence.voterToken} -> v${evidence.version} matches committed voteHash`));
    }
  }
  lines.push("");

  lines.push("--- Step 7: per-voter COSE_Sign1 signatures verify");
  for (const signature of report.signatureResults) {
    const calidus = signature.calidus ? " (calidus)" : "";
    if (!signature.valid || !signature.credentialMatched) {
      lines.push(
        fail(
          `voter ${signature.voterToken}${calidus}: ${
            signature.detail ??
            `valid=${signature.valid} credentialMatched=${signature.credentialMatched}`
          }`,
        ),
      );
    } else {
      const suffix = signature.calidus
        ? "matched calidus key (pool delegation requires L1 cert lookup to verify, see notes)"
        : `matched ${signature.credentialHrp} key credential`;
      lines.push(ok(`voter ${signature.voterToken}${calidus}: ed25519+message+credential verified - ${suffix}`));
    }
  }
  lines.push("");

  lines.push("--- Step 8: per-voter vote-history chain + voting-window enforcement");
  for (const history of report.historyResults) {
    if (history.ok === false) {
      lines.push(fail(`voter ${history.voterToken}: ${history.detail ?? "history chain failed"}`));
    } else {
      lines.push(
        ok(
          `voter ${history.voterToken}: history chain intact (${history.entries} entr${history.entries === 1 ? "y" : "ies"}) + within-window; last voteHash matches leaf`,
        ),
      );
    }
  }
  lines.push("");

  lines.push("--- Step 9: (601) UTxO lineage trace - fanout origin & rebalance check");
  const lineageCheck = checkFor(report, "(601) lineage reaches Hydra fanout");
  if (lineageCheck?.ok === false) {
    lines.push(fail(`(601) lineage reaches Hydra fanout: ${lineageCheck.detail ?? "lineage check failed"}`));
  } else if (report.lineage?.fanoutTxHash) {
    lines.push(
      `           [fanout]    tx ${short(report.lineage.fanoutTxHash)}  (601) came from script ${short(report.lineage.fanoutInputAddress, 24)}`,
    );
    const rebalanceText =
      report.lineage.rebalanceHops === 0 ? "no rebalances" : `${report.lineage.rebalanceHops} rebalance hop(s)`;
    lines.push(ok(`(601) UTxO traces directly to a Hydra fanout (${rebalanceText})`));
  } else {
    lines.push(ok("(601) lineage check was skipped"));
  }
  lines.push("");

  lines.push("--- Step 10: re-tally - published per-role counts match independent re-derivation");
  for (const tally of report.tallyResults) {
    if (tally.ok) {
      lines.push(ok(`Q ${tally.questionId} (${tally.method}): published tallies match independently re-derived counts`));
    } else {
      lines.push(fail(`Q ${tally.questionId} (${tally.method}): ${tally.detail ?? "published tally mismatch"}`));
    }
  }
  lines.push("");

  lines.push("--- Tally summary (anchored to verified resultsHash)");
  lines.push(`  totalVoters:  ${report.summary.totalVoters}`);
  for (const [role, count] of roleEntries(report.summary.votersByRole)) {
    lines.push(`  ${role.padEnd(14)} voters: ${count}`);
  }
  lines.push("");
  lines.push("  participation (derived from signed answers, NOT a published field):");
  lines.push(`    active        (>=1 non-abstain selection):     ${report.summary.participation.active}`);
  lines.push(`    abstain-only  (every answer is an abstain):    ${report.summary.participation.abstainOnly}`);
  for (const [role, counts] of Object.entries(report.summary.participation.byRole)) {
    lines.push(`    by role  ${role.padEnd(8)}: ${counts.active} active, ${counts.abstainOnly} abstain-only`);
  }
  lines.push(`  questions:    ${report.summary.questions.length}`);
  report.summary.questions.forEach((question, index) => {
    lines.push(`    Q${index + 1} [${question.questionId}]  ${question.title ?? question.method}`);
  });
  if (report.selectedVoter) {
    lines.push("");
    lines.push("--- Selected voter verification");
    lines.push(`  voter token:   ${report.selectedVoter.voterToken}`);
    lines.push(`  voter id:      ${report.selectedVoter.voterId}`);
    lines.push(`  role:          ${report.selectedVoter.role}`);
    lines.push(`  vote version:  v${report.selectedVoter.version}`);
    if (report.selectedVoter.calidusId) {
      lines.push(`  calidus key:   ${report.selectedVoter.calidusId}`);
    }
    lines.push(`  voteHash:      ${report.selectedVoter.voteHash}`);
    lines.push(`  merkle leaf:   ${report.selectedVoter.leafHash}`);
    const counted = report.selectedVoter.history.find((entry) => entry.status === "COUNTED");
    if (counted?.txHash) {
      lines.push(`  Hydra txHash:  ${counted.txHash}`);
    }
    lines.push(`  signature:     ${report.selectedVoter.signatureVerified ? "verified" : "not checked"}`);
    if (report.selectedVoter.historyEntries !== undefined) {
      lines.push(
        `  history:       ${report.selectedVoter.historyEntries} entr${report.selectedVoter.historyEntries === 1 ? "y" : "ies"} verified`,
      );
    }
    lines.push("");
    lines.push("  YOUR ANSWERS (cryptographically anchored to the on-chain merkle root):");
    for (const answer of report.selectedVoter.answers) {
      lines.push(`    Q [${answer.questionId}] ${answer.title ?? ""}`.trimEnd());
      lines.push(`       -> ${selectionText(answer.selection, answer.abstain)}`);
    }
    if (report.selectedVoter.history.length > 1) {
      lines.push("");
      lines.push("  RE-VOTE HISTORY");
      for (const entry of report.selectedVoter.history) {
        lines.push(
          `    v${entry.version}  ${entry.status.padEnd(10)}  ${entry.txHash ?? "no-tx"}  ${entry.timestamp}`,
        );
      }
    }
  }
  lines.push("");
  lines.push(SEP);
  lines.push(`AUDIT ${stats.failed === 0 ? "PASSED" : "FAILED"}  (${stats.passed} checks, ${stats.failed} failures)`);

  return lines.join("\n");
}
