# Token Radar — pre-token protocols ranked by implied value

Build the best token launch radar: read a sealed snapshot of every protocol DefiLlama
tracks, work out which ones still record no token and are not a wrapped or staked product
of one that trades, rank them by what their launch would be worth, and hand in a web
dashboard that shows the board, a detail view for each protocol and the steps to farm it.

## How it works

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`, scores every
rankable pre-token protocol with the radar-2 model in `lib/model.ts`, and writes:

- `board.json` — the ranked board (198 rows: the 40-protocol watchlist plus 158 early
  pre-token protocols below the floor), each with an implied value and a 7-step farm plan
- `data.js` — the same board for the dashboard, so page, board and dossier always agree
- `dashboard/` — a static page (no network) with the board, filters, sorting and a
  detail view per protocol
- `screenshots/` — the board, a protocol detail view and a filtered view
- `dossier.json` — built with the vendored `vendor/makefun-board.ts`

## The model (radar-2)

Implied value is derived from the snapshot's own figures only — no protocol name is
ever special-cased:

```
peerMultiple(category) = median(mcap_usd / tvl_usd) over live-token protocols
                         of the same category (>= 3 peers, else the global median)
implied = round( tvl_usd × peerMultiple
               × (1 + clamp(change_7d, -60, 120) / 100 × 0.5)
               × (1 + 0.03 × min(chains − 1, 7))
               × (0.7 + 0.3 × min(age_days, 1095) / 1095) )
```

The peer multiple is the market talking: what the market pays per TVL dollar for this
kind of protocol. Growth is the seven-day TVL change, breadth is how many chains the
protocol runs on, and maturity is how long it has run with no token on record.

A protocol "records no token" in the snapshot — that is the record, not proof it has
none. Wrapped, staked and bridged products of tokens that already trade are left out,
because their launch already happened.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Then open `out/dashboard/index.html` in a browser. The dashboard is fully static: it
reads `data.js` written beside it and makes no network request.

## License

MIT — see `LICENSE`.
