import assert from "node:assert/strict";
import { test } from "node:test";
import { loadJsonSource } from "../src/json-source";

test("reports a clear error for a missing local JSON source", async () => {
  await assert.rejects(
    () => loadJsonSource("./definitely-missing-snapshot.json"),
    /Snapshot\/map file not found: \.\/definitely-missing-snapshot\.json/,
  );
});
