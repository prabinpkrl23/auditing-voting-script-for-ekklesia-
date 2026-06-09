import { Decoder, Tag } from "cbor-x";
import { bytesToHex } from "./crypto";
import type { BallotDefinitionDatum, BallotInstanceDatum } from "./types";

const decoder = new Decoder({ mapsAsObjects: false });

function decodeText(value: unknown, field: string): string {
  if (!(value instanceof Uint8Array)) {
    throw new Error(`${field} must be bytes`);
  }
  return new TextDecoder().decode(value);
}

function decodeHex(value: unknown, field: string): string {
  if (!(value instanceof Uint8Array)) {
    throw new Error(`${field} must be bytes`);
  }
  return bytesToHex(value);
}

function decodeTextOrHex(value: unknown, field: string): string {
  if (!(value instanceof Uint8Array)) {
    throw new Error(`${field} must be bytes`);
  }
  const isPrintableAscii = value.every((byte) => byte >= 0x20 && byte <= 0x7e);
  return isPrintableAscii ? new TextDecoder("ascii").decode(value) : bytesToHex(value);
}

function decodeInt(value: unknown, field: string): number {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "bigint") {
    return Number(value);
  }
  throw new Error(`${field} must be an integer`);
}

function unwrapConstr0(datumHex: string): [unknown[], number] {
  const decoded = decoder.decode(Buffer.from(datumHex, "hex"));
  if (!(decoded instanceof Tag) || decoded.tag !== 121) {
    throw new Error("Datum is not Plutus Constr 0 / CBOR tag 121");
  }
  if (!Array.isArray(decoded.value) || decoded.value.length !== 2) {
    throw new Error("Constr 0 datum must contain [fields, schemaVersion]");
  }
  const [fields, schemaVersion] = decoded.value;
  if (!Array.isArray(fields)) {
    throw new Error("Constr 0 fields must be an array");
  }
  return [fields, decodeInt(schemaVersion, "schemaVersion")];
}

export function decodeBallotDefinitionDatum(datumHex: string): BallotDefinitionDatum {
  const [fields, schemaVersion] = unwrapConstr0(datumHex);
  if (fields.length !== 9) {
    throw new Error(`(600) datum expected 9 fields, got ${fields.length}`);
  }
  return {
    schemaVersion,
    title: decodeText(fields[0], "title"),
    namespace: decodeText(fields[1], "namespace"),
    authority: decodeText(fields[2], "authority"),
    merkleRoot: decodeHex(fields[3], "merkleRoot"),
    ballotCid: decodeText(fields[4], "ballotCid"),
    questionCount: decodeInt(fields[5], "questionCount"),
    windowOpen: decodeText(fields[6], "windowOpen"),
    windowClose: decodeText(fields[7], "windowClose"),
    endEpoch: decodeInt(fields[8], "endEpoch"),
  };
}

export function decodeBallotInstanceDatum(datumHex: string): BallotInstanceDatum {
  const [fields, schemaVersion] = unwrapConstr0(datumHex);
  if (fields.length !== 4) {
    throw new Error(`(601) datum expected 4 fields, got ${fields.length}`);
  }
  return {
    schemaVersion,
    ballotId: decodeTextOrHex(fields[0], "ballotId"),
    resultsHash: decodeHex(fields[1], "resultsHash"),
    evidenceCid: decodeText(fields[2], "evidenceCid"),
    evidenceMerkleRoot: decodeHex(fields[3], "evidenceMerkleRoot"),
  };
}
