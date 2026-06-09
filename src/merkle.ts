import {
  blake2b256Hex,
  canonicalJson,
  concatBytes,
  hexToBytes,
  normalizeHex,
  utf8Bytes,
} from "./crypto";
import type { BallotQuestion, ProofPackageEntry } from "./types";

const LEAF_PREFIX = Uint8Array.of(0x00);
const NODE_PREFIX = Uint8Array.of(0x01);

export function evidenceLeafHashHex(contentHashHex: string, name: string): string {
  return blake2b256Hex(concatBytes(LEAF_PREFIX, hexToBytes(contentHashHex), utf8Bytes(name)));
}

export function parentHashHex(leftHex: string, rightHex: string): string {
  const left = normalizeHex(leftHex);
  const right = normalizeHex(rightHex);
  const [a, b] = left <= right ? [left, right] : [right, left];
  return blake2b256Hex(concatBytes(NODE_PREFIX, hexToBytes(a), hexToBytes(b)));
}

export function merkleRootFromLeafHashes(leafHashes: string[]): string {
  if (leafHashes.length === 0) {
    throw new Error("Cannot compute a Merkle root with zero leaves");
  }

  let level = leafHashes.map(normalizeHex);
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left;
      if (!left || !right) {
        throw new Error("Invalid Merkle level");
      }
      next.push(parentHashHex(left, right));
    }
    level = next;
  }
  return level[0]!;
}

export function ballotRootFromQuestionContentHashes(
  questions: Array<Pick<BallotQuestion, "questionId" | "contentHash">>,
): string {
  const leaves = questions.map((question) => {
    if (!question.questionId) {
      throw new Error("Question is missing questionId");
    }
    if (!question.contentHash) {
      throw new Error(`Question ${question.questionId} is missing contentHash`);
    }
    return evidenceLeafHashHex(question.contentHash, question.questionId);
  });
  return merkleRootFromLeafHashes(leaves);
}

export function ballotRootFromQuestions(questions: BallotQuestion[]): string {
  const leaves = questions.map((question) =>
    evidenceLeafHashHex(blake2b256Hex(canonicalJson(question)), question.questionId),
  );
  return merkleRootFromLeafHashes(leaves);
}

export function verifyEvidenceProof(entry: ProofPackageEntry, expectedRootHex: string): boolean {
  const expectedLeaf = evidenceLeafHashHex(entry.contentHashHex, entry.name);
  if (normalizeHex(expectedLeaf) !== normalizeHex(entry.leafHashHex)) {
    return false;
  }

  const root = entry.merkleProof.reduce(
    (running, step) => parentHashHex(running, step.siblingHex),
    expectedLeaf,
  );
  return normalizeHex(root) === normalizeHex(expectedRootHex);
}
