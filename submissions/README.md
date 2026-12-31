# Hackathon submissions

This folder records every entry filed for Telegraph Season II Part 2 on Anjoman, under the Anjoman account of the registration wallet `0x8b224783fe5b3c52b7db0cb9b1754f8812b75287`. Miner, adapter and per-Intent entries went through the signed submission API at https://backend.telegraphprotocol.com, each request signed with `personal_sign` by that wallet. Evaluation rows went in one entry per row: 54 through the signed API and 115,983 through the submit page's own endpoint (`/api/hackathon/eval-submissions`, 200 rows per request) while signed in to the same account. The records below are the server's own copies, read back on 2026-12-31 13:09 UTC with the signed `list` action and the account's `/api/hackathon/submissions/me` list. Contact fields and the internal user id are left out.

| Track | Entries | Record |
|---|---|---|
| Miners / Providers (MINER) | 226 | [entries/miner.json](entries/miner.json) |
| Evaluator Adapters (WASM) | 83 | [entries/wasm.json](entries/wasm.json) |
| Evaluation Pool Material, one entry per Intent (EVAL) | 124 for 124 Intents | [entries/eval-batches.json](entries/eval-batches.json) |
| Evaluation Pool Material, one entry per row (EVAL) | 116037 rows across 124 Intents | [entries/eval-rows.csv](entries/eval-rows.csv) |

Eight of the miner entries (registrations 6643, 6969, 6731, 6733, 6970, 6829, 6851 and 7048) are services rebuilt on 31 December 2026 and pointed at their new descriptors with `updateMiner`. Their code, descriptors and update transactions are in https://github.com/zkprobe/sextant-miners.

The node holds 119,973 evaluation rows for the wallet (75,592 quarantine, 40,550 eligible, 3,827 rejected, 4 admitted). [summary.json](summary.json) has the counts of this snapshot.

## What each record holds

Every record has the entry id the server returned, the track, the item, the time the server saved it, the signing wallet and the full answers as saved: project name, repository and access links, how to run it, evidence, public summary, missions and the `details` answers (`pairs` for a miner, `intent`, `version` and `baseline` for an adapter, `inventory` for evaluation material and `mcp` for every entry). The row file lists the entry id, row hash, Intent, time and filing path of each row entry. [entries/eval-row-example.json](entries/eval-row-example.json) shows one row entry in full.

## How to check an entry against the node

- Miner: `curl -s https://devnode.telegraphprotocol.com/api/miners/<itemId>` shows the registration, its owner and its descriptor hash.
- Adapter: `curl -s https://devnode.telegraphprotocol.com/api/wasm/<itemId>` shows the author, the package hash and the node's decision.
- Evaluation row: `curl -s 'https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0x8b224783fe5b3c52b7db0cb9b1754f8812b75287&intent_id=<Intent>&limit=5000'` lists every row hash of the wallet with its state.

## How the entries were sent

[tool/tgsubmit.py](tool/tgsubmit.py) builds each entry from the node and from this repository, signs it and sends it. It follows the official guide, Submit Hackathon Entries by API: https://anjoman.ai/docs/using/hackathon-submission-api. The signed message has the form below. The API refuses a message older than 10 minutes.

```
Telegraph Hackathon S2P2
Action: submit
Track: MINER | WASM | EVAL
Item: <registration id or 0x row hash>
Account: <Anjoman account wallet>
Issued: <UTC time>
```

The signing key never leaves the owner's machine. No signed message or signature is stored here.
