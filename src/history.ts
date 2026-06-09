import { normalizeHex } from "./crypto";
import type { HistoryEntry } from "./types";

export interface HistoryVerificationOptions {
  committedVoteHash: string;
  windowOpen: string;
  windowClose: string;
}

export interface HistoryVerificationResult {
  ok: boolean;
  errors: string[];
}

function timestampMillis(timestamp: number | string): number {
  if (typeof timestamp === "number") {
    return timestamp;
  }
  const parsed = Date.parse(timestamp);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid timestamp: ${timestamp}`);
  }
  return parsed;
}

export function verifyHistoryChain(
  history: HistoryEntry[],
  options: HistoryVerificationOptions,
): HistoryVerificationResult {
  const errors: string[] = [];
  const open = Date.parse(options.windowOpen);
  const close = Date.parse(options.windowClose);

  history.forEach((entry, index) => {
    const expectedVersion = index + 1;
    const label = `entry ${expectedVersion}`;
    if (entry.version !== expectedVersion) {
      errors.push(`${label} version should be ${expectedVersion}`);
    }
    if (index === 0) {
      if (entry.prevTxHash) {
        errors.push(`${label} prevTxHash should be absent`);
      }
    } else {
      const previous = history[index - 1];
      if (entry.prevTxHash !== previous?.txHash) {
        errors.push(`${label} prevTxHash does not match previous txHash`);
      }
    }
    const timestamp = timestampMillis(entry.timestamp);
    if (timestamp < open || timestamp > close) {
      errors.push(`${label} timestamp is outside voting window`);
    }
  });

  const last = history.at(-1);
  if (!last) {
    errors.push("history is empty");
  } else if (normalizeHex(last.voteHash) !== normalizeHex(options.committedVoteHash)) {
    errors.push("last history voteHash does not match committed vote hash");
  }

  return { ok: errors.length === 0, errors };
}
