# telegraph-s2-submit

Local tool that files Telegraph Season II Part 2 work as Anjoman hackathon entries through the signed submission API (`https://backend.telegraphprotocol.com/hackathon/signed/...`). The API reference is https://anjoman.ai/docs/using/hackathon-submission-api (a local copy is in `data/`).

Each request carries a message signed with `personal_sign` by the wallet that registered the item. The key is read from `TELEGRAPH_PRIVATE_KEY`, so every signed command runs through `hq secret run --`. Messages and signatures are never printed or saved.

## Setup

```
python3 -m venv .venv && .venv/bin/pip install eth-account pyyaml
cp config.example.json config.json   # then fill in the contact answers and githubUrl
```

`config.json` and `state/` are git-ignored.

## Use

```
.venv/bin/python tgsubmit.py inventory            # read miners, adapters and eval rows from the node
.venv/bin/python tgsubmit.py plan                 # items per track and a limit check of every body
.venv/bin/python tgsubmit.py preview MINER 6839   # one body, contact fields hidden
hq secret run -- .venv/bin/python tgsubmit.py list
hq secret run -- .venv/bin/python tgsubmit.py submit EVAL --workers 4
hq secret run -- .venv/bin/python tgsubmit.py submit MINER --workers 4
hq secret run -- .venv/bin/python tgsubmit.py submit WASM --workers 4
hq secret run -- .venv/bin/python tgsubmit.py edit MINER          # resend current answers to every MINER entry
hq secret run -- .venv/bin/python tgsubmit.py withdraw EVAL 0x...
.venv/bin/python tgsubmit.py status
```

What goes in:

- MINER: every miner registered from 17 December 2026 that is active on the node. One entry per registration.
- WASM: canonical adapters registered from 17 December 2026, plus the adapters saved in the Part 2 repository. Set `wasmStages` to add pending stages.
- EVAL: one entry per Intent (`evalMode: batch`). The entry names the Intent's first eligible row and its inventory claims every row of the batch, with the node's state counts and the SHA-256 of the sorted row hashes. `evalMode: row` sends one entry per row instead.

Every outcome is appended to `state/sent.jsonl`, so a stopped run resumes. The API allows 30 requests a minute and an EVAL request takes about 70 seconds on the server, so `--workers 4` keeps well under the limit.
