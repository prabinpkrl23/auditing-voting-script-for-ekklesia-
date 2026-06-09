import { blake2b } from "@noble/hashes/blake2b";

export function canonicalJson(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) {
    throw new Error("Cannot canonicalize undefined as JSON");
  }
  return json;
}

export function utf8Bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

export function ascii(value: Uint8Array): string {
  return new TextDecoder("ascii", { fatal: true }).decode(value);
}

export function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.toLowerCase();
  if (!/^[0-9a-f]*$/.test(normalized) || normalized.length % 2 !== 0) {
    throw new Error(`Invalid hex string: ${hex}`);
  }
  return Uint8Array.from(Buffer.from(normalized, "hex"));
}

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesFrom(value: string | Uint8Array): Uint8Array {
  return typeof value === "string" ? utf8Bytes(value) : value;
}

export function blake2b256(value: string | Uint8Array): Uint8Array {
  return blake2b(bytesFrom(value), { dkLen: 32 });
}

export function blake2b256Hex(value: string | Uint8Array): string {
  return bytesToHex(blake2b256(value));
}

export function blake2b224Hex(value: string | Uint8Array): string {
  return bytesToHex(blake2b(bytesFrom(value), { dkLen: 28 }));
}

export function normalizeHex(hex: string): string {
  return hex.toLowerCase();
}
