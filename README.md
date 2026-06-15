# Ekklesia Independent Audit

Independent TypeScript verifier for Ekklesia Hydra-backed ballot evidence.

This verifier does not import or call Ekklesia's `audit_ballot.py`. It follows
the Ekklesia data model directly and cross-checks the on-chain ballot anchors,
IPFS evidence, voter proofs, signatures, vote history, and recomputed tallies.

## What It Checks

- Finds the CIP-68 `(600)` ballot-definition token and `(601)` ballot-instance token at the admin wallet.
- Decodes the on-chain inline datums.
- Fetches ballot and evidence artifacts from IPFS.
- Recomputes the ballot Merkle root.
- Verifies `results.json` against the on-chain `resultsHash`.
- Verifies `proof-package.json` against the on-chain evidence Merkle root.
- Verifies every voter Merkle inclusion proof.
- Verifies every committed vote evidence hash.
- Verifies COSE_Sign1 Ed25519 signatures and voter credential/key matches.
- Verifies vote-history chains and voting-window enforcement.
- Confirms the `(601)` UTxO lineage reaches Hydra fanout.
- Independently recomputes binary and likert tallies.
- Optionally checks eligibility, voting power, and Calidus-to-pool mapping when an authority snapshot is provided.

## Requirements

- Node.js 20 or newer.
- A Blockfrost project key for the target Cardano network.
- The Ekklesia admin wallet address for the ballot.
- Optional: authority snapshot JSON for eligibility/voting-power checks.
- Optional: Calidus-to-pool map JSON if it is not embedded in the snapshot.

Install dependencies:

```bash
npm install
```

Verify the local code:

```bash
npm test
npm run typecheck
```

## Run Full Ballot Audit

Use the same command shape for `preprod`, `preview`, or `mainnet`.

```bash
npm run verify -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>'
```

If the admin wallet has multiple ballot pairs, select one explicitly:

```bash
npm run verify -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>' \
  --fingerprint '<ballot-fingerprint-hex>'
```

The command prints a step-by-step audit trace and ends with `AUDIT PASSED` only
when all enabled cryptographic, history, lineage, and tally checks pass.

## Verify One Voter

Use `--voter` to print a focused selected-voter section after the full ballot
audit. The selector may be the voter token from the proof package, a bech32
voter id, or a Calidus id.

```bash
npm run verify -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>' \
  --voter '<voter-token-or-id>'
```

To write a portable JSON receipt:

```bash
npm run verify -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>' \
  --voter '<voter-token-or-id>' \
  --voter-receipt '<receipt-output.json>'
```

The selected-voter section includes the voter token/id, role, version, Calidus
key when present, committed vote hash, Merkle leaf, Hydra transaction hash,
signature status, history status, signed answers, and re-vote history when
present.

## Run Eligibility And Voting-Power Check

The eligibility checker runs the full ballot audit first, then compares the
verified voter list against an authority snapshot.

```bash
npm run verify-eligibility -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>' \
  --snapshot '<authority-snapshot.json>'
```

If Calidus-to-pool mappings are delivered separately:

```bash
npm run verify-eligibility -- \
  --network <preprod|preview|mainnet> \
  --admin '<ekklesia-admin-address>' \
  --blockfrost-key '<blockfrost-project-key>' \
  --snapshot '<authority-snapshot.json>' \
  --calidus-map '<calidus-to-pool.json>'
```

Supported snapshot fields are intentionally flexible. The snapshot may use
`eligibleKeys`, `voters`, `eligibleVoters`, `entries`, or `votingPowers`.
Entries may include:

- `voterId`
- `voterToken`
- `role` or `group`
- `votingPower`, `voting_power`, or `power`
- `poolId`
- `calidusId`
- `eligible`

For Calidus checks, include either `calidusToPool` in the snapshot:

```json
{
  "calidusToPool": {
    "calidus1...": "pool1..."
  }
}
```

or pass the same mapping through `--calidus-map`.

A structural mock snapshot is provided at
`examples/mock-authority-snapshot.json`. It is only a parser/checker fixture for
the expected authority-snapshot shape. It is not evidence for any real ballot.
Final eligibility and voting-power conclusions require the real authority
snapshot for the audited ballot.

## Useful Options

- `--ipfs-gateway <url>`: override the default `https://ipfs.io/ipfs` gateway.
- `--fingerprint <hex>`: select a ballot when the admin wallet has multiple ballot pairs.
- `--voter <voter-token-or-id>`: print selected-voter verification details.
- `--voter-receipt <path>`: write a selected-voter JSON receipt.
- `--max-vote-version <n>`: change the re-vote probe limit; default is `50`.
- `--skip-lineage`: development only; disables Hydra fanout lineage verification.
- `--skip-history`: development only; disables vote-history verification.
- `--skip-signatures`: development only; disables COSE signature verification.
- `--skip-public-chain`: eligibility command only; disables current Blockfrost DRep/pool sanity lookups.

An audit run with skipped checks should not be treated as a complete audit.

## Output Interpretation

`AUDIT PASSED` means the enabled cryptographic evidence, history, lineage, and
tally checks passed for the supplied ballot anchors.

`AUDIT INCOMPLETE` in the eligibility command means the cryptographic audit may
have passed, but eligibility, voting power, or Calidus mapping could not be
fully checked because the required authority source was not provided.

Current Blockfrost DRep/pool lookups are reported as sanity context only. They
are not a replacement for the historical authority snapshot used for the ballot.

## Generated Files

Real authority snapshots, Calidus maps, receipts, downloaded result/proof/vote
files, and history exports are ignored by `.gitignore` to avoid accidentally
committing sensitive or generated audit artifacts. The mock fixture under
`examples/` is intentionally tracked for tests.
