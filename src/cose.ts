import { createPublicKey, verify as verifySignature } from "node:crypto";
import { Decoder, Encoder } from "cbor-x";
import {
  ascii,
  blake2b224Hex,
  blake2b256Hex,
  canonicalJson,
  hexToBytes,
  normalizeHex,
} from "./crypto";
import { credentialHashFromIdOrHex, keyHashFromVoterId } from "./credential";
import type { SignedPayload, Witness } from "./types";

const decoder = new Decoder({ mapsAsObjects: false });
const encoder = new Encoder({ mapsAsObjects: false });
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export interface WitnessVerificationOptions {
  ballotId: string;
  nonce: number;
  voterId: string;
  alternateCredentialId?: string;
  calidusKeyHashHex?: string;
}

export interface WitnessVerificationResult {
  valid: boolean;
  credentialMatched: boolean;
  payloadHashHex: string;
  publicKeyHashHex: string;
}

interface ParsedCoseSign1 {
  protectedBytes: Uint8Array;
  payload: Uint8Array;
  signature: Uint8Array;
}

function requireMap(value: unknown, label: string): Map<unknown, unknown> {
  if (!(value instanceof Map)) {
    throw new Error(`${label} was not decoded as a CBOR map`);
  }
  return value;
}

function requireBytes(value: unknown, label: string): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new Error(`${label} was not decoded as bytes`);
  }
  return value;
}

function parseCoseSign1(coseSign1Hex: string): ParsedCoseSign1 {
  const decoded = decoder.decode(hexToBytes(coseSign1Hex));
  if (!Array.isArray(decoded) || decoded.length !== 4) {
    throw new Error("COSE_Sign1 must decode to a 4-element array");
  }
  return {
    protectedBytes: requireBytes(decoded[0], "COSE protected header"),
    payload: requireBytes(decoded[2], "COSE payload"),
    signature: requireBytes(decoded[3], "COSE signature"),
  };
}

function publicKeyFromCoseKey(coseKeyHex: string): Uint8Array {
  const coseKey = requireMap(decoder.decode(hexToBytes(coseKeyHex)), "COSE_Key");
  const kty = coseKey.get(1);
  const alg = coseKey.get(3);
  const crv = coseKey.get(-1);
  const publicKey = requireBytes(coseKey.get(-2), "COSE_Key public key");
  if (kty !== 1 || alg !== -8 || crv !== 6) {
    throw new Error(`Unsupported COSE_Key parameters kty=${String(kty)} alg=${String(alg)} crv=${String(crv)}`);
  }
  if (publicKey.length !== 32) {
    throw new Error(`Expected 32-byte Ed25519 public key, got ${publicKey.length}`);
  }
  return publicKey;
}

function verifyEd25519(publicKeyRaw: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  const publicKey = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyRaw)]),
    format: "der",
    type: "spki",
  });
  return verifySignature(null, Buffer.from(message), publicKey, Buffer.from(signature));
}

export function verifyWitness(
  witness: Witness,
  signedPayload: SignedPayload,
  options: WitnessVerificationOptions,
): WitnessVerificationResult {
  if (signedPayload.ballotId !== options.ballotId) {
    throw new Error(`Signed payload ballotId ${signedPayload.ballotId} does not match ${options.ballotId}`);
  }
  if (signedPayload.nonce !== options.nonce) {
    throw new Error(`Signed payload nonce ${signedPayload.nonce} does not match ${options.nonce}`);
  }

  const cose = parseCoseSign1(witness.coseSign1Hex);
  const publicKey = publicKeyFromCoseKey(witness.coseKeyHex);
  const sigStructure = encoder.encode([
    "Signature1",
    Buffer.from(cose.protectedBytes),
    Buffer.alloc(0),
    Buffer.from(cose.payload),
  ]);
  const signatureValid = verifyEd25519(publicKey, sigStructure, cose.signature);
  const payloadHashHex = blake2b256Hex(canonicalJson(signedPayload));
  const cosePayloadHex = ascii(cose.payload);
  if (normalizeHex(cosePayloadHex) !== payloadHashHex) {
    throw new Error(`COSE payload ${cosePayloadHex} does not match signed payload hash ${payloadHashHex}`);
  }

  const publicKeyHashHex = blake2b224Hex(publicKey);
  if (witness.key && normalizeHex(witness.key) !== publicKeyHashHex) {
    throw new Error(`Witness key ${witness.key} does not match public key hash ${publicKeyHashHex}`);
  }
  if (witness.signature && normalizeHex(witness.signature) !== Buffer.from(cose.signature).toString("hex")) {
    throw new Error("Witness signature field does not match COSE signature bytes");
  }

  const voterCredentialHex = options.alternateCredentialId
    ? credentialHashFromIdOrHex(options.alternateCredentialId)
    : options.calidusKeyHashHex
      ? credentialHashFromIdOrHex(options.calidusKeyHashHex)
      : keyHashFromVoterId(options.voterId).credentialHex;
  const credentialMatched = normalizeHex(voterCredentialHex) === publicKeyHashHex;
  return {
    valid: signatureValid,
    credentialMatched,
    payloadHashHex,
    publicKeyHashHex,
  };
}
