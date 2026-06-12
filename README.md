# Ekklesia Independent Audit

Independent TypeScript verifier for Ekklesia Hydra-backed ballots.

This project does not import or call `audit_ballot.py`. It uses the Ekklesia
technical data model directly:

- Cardano L1 admin UTxOs from Blockfrost
- CIP-68 `(600)` / `(601)` token prefixes
- Plutus inline datum decoding
- IPFS ballot and evidence artifacts
- BLAKE2b-256 Merkle roots and file hashes
- COSE_Sign1 Ed25519 witness verification
- vote-history chain and voting-window checks
- independent binary / likert tally recomputation

## Install

```bash
npm install
```

## Run Unit Tests

```bash
npm test
npm run typecheck
```

## Run Live Preprod Audit

```bash
npm run verify -- \
  --network preprod \
  --admin addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6 \
  --blockfrost-key '<preprod blockfrost project id>'
```

The CLI prints a sequenced audit trace: inline datums, ballot Merkle root,
results hash, proof package root, per-voter Merkle proofs, evidence hashes,
COSE signatures, history/window checks, lineage, re-tally, and tally summary.

Optional flags:

- `--fingerprint <hex>` selects one ballot if the admin wallet holds multiple pairs.
- `--voter <voter-token-or-id>` verifies the full ballot and prints a selected-voter receipt section.
- `--voter-receipt <path>` writes a portable JSON receipt for the selected voter.
- `--ipfs-gateway <url>` overrides `https://ipfs.io/ipfs`.
- `--max-vote-version <n>` changes the re-vote probe limit; default is `10`.
- `--skip-lineage`, `--skip-history`, `--skip-signatures` are for development only.

An audit with skipped checks should not be treated as complete.

## Verify One Voter

Use `--voter` to run the full ballot audit and print a focused selected-voter
section. The voter selector may be the 58-character voter token name from the
proof package, a bech32 voter id, or a Calidus id.

```bash
npm run verify -- \
  --network preprod \
  --admin addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6 \
  --blockfrost-key '<preprod blockfrost project id>' \
  --voter 0618f368d03d480a070a616653f7a8f55a6ceb46262c393b59b5e65774
```

The selected-voter section includes:

- voter token and voter id
- role
- vote version
- Calidus key, when present
- committed vote hash and Merkle leaf hash
- Hydra transaction hash for the counted vote
- signature and history status
- signed answers
- re-vote history, when multiple versions exist

To write a portable JSON receipt:

```bash
npm run verify -- \
  --network preprod \
  --admin addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6 \
  --blockfrost-key '<preprod blockfrost project id>' \
  --voter 0618f368d03d480a070a616653f7a8f55a6ceb46262c393b59b5e65774 \
  --voter-receipt my-vote-receipt.json
```

The receipt contains ballot anchors, the selected voter's token/id, vote hash,
Merkle proof, signed answers, vote history, and a short verification recipe.

Comparison with the Ekklesia `audit_ballot.py --voter` output found no material
audit inconsistency for the checked selected voter. Both scripts agreed on the
selected voter, voter id, Calidus key, vote hash, Hydra transaction, answers,
Merkle inclusion, evidence hash, COSE signature, and vote-history/window checks.
The main output difference is scope: the Ekklesia script narrows per-voter steps
to the selected voter and skips re-tally in `--voter` mode, while this verifier
still checks the full ballot and re-tally before printing the selected-voter
section.

## Run Eligibility / Voting-Power Check

The supplemental checker runs the normal ballot audit first, then assesses the
verified voter list against an authority snapshot when one is provided.

```bash
npm run verify-eligibility -- \
  --network preprod \
  --admin addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6 \
  --blockfrost-key '<preprod blockfrost project id>' \
  --snapshot ./snapshot.json
```

The snapshot may be a local JSON file or an HTTP(S) URL. Supported snapshot
shapes are intentionally flexible: `eligibleKeys`, `voters`, `eligibleVoters`,
`entries`, and `votingPowers` are accepted. Entries may include `voterId`,
`voterToken`, `role`/`group`, `votingPower`, `poolId`, `calidusId`, and
`eligible`.

For Calidus checks, include either `calidusToPool` in the snapshot:

```json
{
  "calidusToPool": {
    "calidus1...": "pool1..."
  }
}
```

or provide a separate map:

```bash
npm run verify-eligibility -- \
  --network preprod \
  --admin addr_test1vzff97n0qskmzg7vpp889f9pq5urk8ujtgltket83ptxulgrp2lj6 \
  --blockfrost-key '<preprod blockfrost project id>' \
  --snapshot ./snapshot.json \
  --calidus-map ./calidus-to-pool.json
```

Without a snapshot, the script reports eligibility and voting power as
`UNCHECKED`. Without a Calidus registry mapping, Calidus-to-pool is also
`UNCHECKED`; the COSE signer check from the ballot audit only proves that the
Calidus key signed the vote, not that the key was registered to the pool on L1.

By default the checker also fetches current Blockfrost DRep/pool data for
sanity context. These current-chain lookups are reported as `WARN` because they
are not a historical snapshot at the ballot epoch. Use `--skip-public-chain` to
disable those lookups.
