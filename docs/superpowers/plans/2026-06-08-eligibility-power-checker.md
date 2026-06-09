# Ekklesia Eligibility Power Checker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a supplemental TypeScript command that checks voter eligibility, voting power, and Calidus-to-pool evidence boundaries for the verified Ekklesia ballot.

**Architecture:** Reuse the existing independent verifier to fetch and verify ballot evidence, then run a separate eligibility/power assessment over the verified voters. Snapshot-backed checks are audit-grade; public Blockfrost checks are sanity checks and must not be reported as final snapshot proof.

**Tech Stack:** TypeScript, Node.js `fetch`, existing Blockfrost/IPFS/verifier modules, `tsx --test`.

---

### Task 1: Snapshot parsing and assessment logic

**Files:**
- Create: `src/eligibility.ts`
- Test: `test/eligibility.test.ts`

- [ ] Write failing tests for voter snapshot matching, missing snapshot handling, and Calidus unchecked behavior.
- [ ] Implement `assessEligibility()` with explicit `ok`, `warn`, `unchecked`, and `fail` statuses.
- [ ] Run `npm test`.

### Task 2: Public Blockfrost sanity client methods

**Files:**
- Modify: `src/blockfrost.ts`
- Test: `test/blockfrost.test.ts`

- [ ] Write failing tests for DRep, pool, and metadata endpoint path construction.
- [ ] Add typed client methods for `/governance/dreps/{id}`, `/pools/{id}`, and `/metadata/txs/labels/867`.
- [ ] Run `npm test`.

### Task 3: CLI command and reporter

**Files:**
- Create: `src/eligibility-cli.ts`
- Modify: `package.json`
- Test: `test/eligibility.test.ts`

- [ ] Write failing tests for formatted report output.
- [ ] Add `npm run verify-eligibility`.
- [ ] Implement CLI args: `--admin`, `--blockfrost-key`, `--network`, optional `--snapshot`, optional `--fingerprint`, optional `--ipfs-gateway`.
- [ ] Run `npm test` and `npm run typecheck`.

### Task 4: Documentation

**Files:**
- Modify: `README.md`

- [ ] Document what the checker proves and what remains unchecked without the authority snapshot or Calidus registration source.
- [ ] Include the preprod command example.
