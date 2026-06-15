export type Network = "mainnet" | "preprod" | "preview";

export interface BallotQuestion {
  questionId: string;
  question?: string;
  contentHash?: string;
  method: string;
  options?: Array<{ value: number | string; label?: string }>;
  ratingRange?: { min: number; max: number; step?: number };
}

export interface BallotJson {
  specVersion?: string;
  title?: string;
  questions: BallotQuestion[];
  ekklesia?: {
    namespace?: string;
    votingAuthority?: string;
    merkleRoot?: string;
    votingWindow?: { open: string; close: string };
  };
}

export interface BallotDefinitionDatum {
  schemaVersion: number;
  title: string;
  namespace: string;
  authority: string;
  merkleRoot: string;
  ballotCid: string;
  questionCount: number;
  windowOpen: string;
  windowClose: string;
  endEpoch: number;
}

export interface BallotInstanceDatum {
  schemaVersion: number;
  ballotId: string;
  resultsHash: string;
  evidenceCid: string;
  evidenceMerkleRoot: string;
}

export interface ProofPackageEntry {
  name: string;
  contentHashHex: string;
  leafHashHex: string;
  merkleProof: Array<{ siblingHex: string }>;
}

export interface ProofPackage {
  rootHex: string;
  files: ProofPackageEntry[];
}

export interface Witness {
  coseSign1Hex: string;
  coseKeyHex: string;
  key?: string;
  signature?: string;
}

export interface SignedVote {
  questionId: string;
  selection?: unknown[];
  abstain?: boolean;
}

export interface SignedPayload {
  ballotId: string;
  nonce: number;
  votes: SignedVote[];
}

export interface VoteEvidence {
  specVersion?: string;
  responderRole?: string;
  answers?: SignedVote[];
  ekklesia: {
    voterId: string;
    credentialHrp?: string;
    nonce: number;
    signedPayload: SignedPayload;
    witnesses: Witness[];
    calidusDeclaration?: {
      calidusId?: string;
    };
  };
}

export interface HistoryEntry {
  version: number;
  txHash?: string;
  prevTxHash?: string;
  voteHash: string;
  timestamp: number | string;
}

export interface BlockfrostAmount {
  unit: string;
  quantity: string;
}

export interface BlockfrostUtxo {
  tx_hash: string;
  output_index: number;
  address: string;
  amount: BlockfrostAmount[];
  inline_datum?: string | null;
}

export interface BallotPair {
  fingerprint: string;
  policyId: string;
  definitionAssetUnit: string;
  instanceAssetUnit: string;
  definitionUtxo: BlockfrostUtxo;
  instanceUtxo: BlockfrostUtxo;
}

export interface MatchedEvidence {
  proofEntry: ProofPackageEntry;
  evidence: VoteEvidence;
  version: number;
  contentHashHex: string;
  raw: Uint8Array;
  history?: HistoryEntry[];
}

export interface AuditCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface AuditReport {
  network: Network;
  admin: string;
  blockfrostBase: string;
  ipfsGateway: string;
  utxoCount: number;
  ballotPairs: Array<{ fingerprint: string; complete: boolean }>;
  fingerprint: string;
  policyId: string;
  checks: AuditCheck[];
  ballot: BallotDefinitionDatum;
  settlement: BallotInstanceDatum;
  voterCount: number;
  ballotRoot: {
    fullQuestionRoot: string;
    contentHashOnlyRoot: string;
    matchedMode: "full-question" | "content-hash-only";
  };
  resultsBytes: number;
  proofEntries: ProofPackageEntry[];
  evidenceMatches: Array<{ voterToken: string; version?: number; ok?: boolean; detail?: string }>;
  voters: Array<{
    voterToken: string;
    voterId: string;
    role: string;
    credentialHrp?: string;
    calidusId?: string;
    version: number;
  }>;
  signatureResults: Array<{
    voterToken: string;
    credentialHrp: string;
    calidus: boolean;
    valid: boolean;
    credentialMatched: boolean;
    detail?: string;
  }>;
  historyResults: Array<{ voterToken: string; entries?: number; ok?: boolean; detail?: string }>;
  selectedVoter?: {
    voterToken: string;
    voterId: string;
    role: string;
    version: number;
    calidusId?: string;
    voteHash: string;
    leafHash: string;
    merkleProof: Array<{ siblingHex: string }>;
    signatureVerified: boolean;
    historyEntries?: number;
    history: Array<{
      version: number;
      txHash?: string;
      timestamp: number | string;
      voteHash: string;
      status: "COUNTED" | "superseded";
    }>;
    answers: Array<{
      questionId: string;
      title?: string;
      selection?: unknown[];
      abstain?: boolean;
    }>;
  };
  lineage?: {
    fanoutTxHash?: string;
    fanoutInputAddress?: string;
    rebalanceHops: number;
    warnings: string[];
  };
  tallyResults: Array<{ questionId: string; method: string; title?: string; ok: boolean; detail?: string }>;
  summary: {
    totalVoters: number;
    votersByRole: Record<string, number>;
    participation: {
      active: number;
      abstainOnly: number;
      byRole: Record<string, { active: number; abstainOnly: number }>;
    };
    questions: Array<{ questionId: string; method: string; title?: string }>;
  };
}
