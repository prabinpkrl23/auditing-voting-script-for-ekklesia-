import { bech32 } from "bech32";

export interface CredentialHash {
  hrp: string;
  credentialHex: string;
  payloadHex: string;
}

export function keyHashFromVoterId(voterId: string): CredentialHash {
  const decoded = bech32.decode(voterId, 2000);
  const payload = Uint8Array.from(bech32.fromWords(decoded.words));
  if (payload.length < 28) {
    throw new Error(`Decoded credential payload is too short for ${voterId}`);
  }
  const credential = payload.slice(payload.length - 28);
  return {
    hrp: decoded.prefix,
    credentialHex: Buffer.from(credential).toString("hex"),
    payloadHex: Buffer.from(payload).toString("hex"),
  };
}

export function credentialHashFromIdOrHex(value: string): string {
  if (/^[0-9a-fA-F]{56}$/.test(value)) {
    return value.toLowerCase();
  }
  return keyHashFromVoterId(value).credentialHex;
}
