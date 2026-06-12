import type { AuditReport } from "./types";

export interface VoterReceipt {
  network: string;
  ballot: {
    fingerprint: string;
    ballotId: string;
    title: string;
    authority: string;
  };
  onChainAnchors: {
    evidenceMerkleRoot: string;
    resultsHash: string;
    fanoutTxHash?: string;
    fanoutInputAddress?: string;
  };
  voter: {
    tokenName: string;
    voterId: string;
    role: string;
    calidusId?: string;
  };
  vote: {
    version: number;
    voteHash: string;
    leafHash: string;
    merkleProof: Array<{ siblingHex: string }>;
    signedPayloadVotes: Array<{
      questionId: string;
      title?: string;
      selection?: unknown[];
      abstain?: boolean;
    }>;
    history: Array<{
      version: number;
      txHash?: string;
      timestamp: number | string;
      voteHash: string;
      status: "COUNTED" | "superseded";
    }>;
  };
  verificationRecipe: string;
}

export function buildVoterReceipt(report: AuditReport): VoterReceipt {
  if (!report.selectedVoter) {
    throw new Error("Cannot build voter receipt without --voter selection");
  }

  return {
    network: report.network,
    ballot: {
      fingerprint: report.fingerprint,
      ballotId: report.settlement.ballotId,
      title: report.ballot.title,
      authority: report.ballot.authority,
    },
    onChainAnchors: {
      evidenceMerkleRoot: report.settlement.evidenceMerkleRoot,
      resultsHash: report.settlement.resultsHash,
      fanoutTxHash: report.lineage?.fanoutTxHash,
      fanoutInputAddress: report.lineage?.fanoutInputAddress,
    },
    voter: {
      tokenName: report.selectedVoter.voterToken,
      voterId: report.selectedVoter.voterId,
      role: report.selectedVoter.role,
      calidusId: report.selectedVoter.calidusId,
    },
    vote: {
      version: report.selectedVoter.version,
      voteHash: report.selectedVoter.voteHash,
      leafHash: report.selectedVoter.leafHash,
      merkleProof: report.selectedVoter.merkleProof,
      signedPayloadVotes: report.selectedVoter.answers,
      history: report.selectedVoter.history,
    },
    verificationRecipe:
      "Hash the selected vote evidence, compare it with voteHash, Recompute the Merkle path using leafHash and siblingHex values, and compare the resulting root with the on-chain evidenceMerkleRoot from the (601) datum.",
  };
}
