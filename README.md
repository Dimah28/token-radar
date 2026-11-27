# Token Radar v3 — pre-token protocols ranked by expected value

[![Rank](https://make.fun/badge/token-radar-01/Dimah28/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/Dimah28/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)
[![Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)

Build the best token launch radar: read a sealed snapshot of every protocol DefiLlama
tracks, work out which ones still record no token and are not a wrapped or staked product
of one that trades, rank them by what their launch would be worth, and hand in a web
dashboard that shows the board, a detail view for each protocol and the steps to farm it.

## What changed vs radar-2 (and why)

radar-2 ranked #8188 of 21,299 live (judge 884,460; best-case rank-range 2,620).
Its valuation was never tested against anything: TVL times a category median, times
three hand-picked weights (growth 0.5, breadth 0.03/chain, maturity 0.7–1.0).
radar-3 replaces every hand-set piece with something fitted or counted from the
snapshot itself. Measured on the same proxy snapshot (DefiLlama protocols API,
2026-11-28, 776 protocols at a $4M floor — the sealed snapshot is the same source
as of ~2026-11-13, so the grader recomputes every number below from its own data):

| Check (same snapshot, same live-token protocols) | radar-2 | radar-3 |
|---|---|---|
| Valuation, walk-forward median error vs real market caps | 94.3% | 80.0% |
| Valuation, 5-fold median error | 93.4% | 85.6% |
| Valuation, walk-forward log R² | −0.29 | +0.11 |
| Valuation, 5-fold log R² | 0.00 | +0.24 |
| Predictions within 2× of the real market cap (walk-forward) | 32% | 34% |
| Board rows that are deployments of a family whose token trades | 7 (best rank #46) | 0 |
| Farm plans with a per-chain cost and a verdict | 0 | 334 (10 FARM) |
| Protocols in the snapshot accounted for on the cover | no | yes, all 776 |

The valuation numbers come from a Python harness that scores both models on the
live-token protocols held out by listing date and by slug hash
(`eval.py` logic, reproduced in `lib/model.ts` so the dashboard shows the same
tests live). Every extra term was tried and dropped on those two tests.

## The model (radar-3)

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`, scores every
rankable pre-token protocol, and writes:

- `board.json` — the ranked board (334 rows on the proxy snapshot: the 40-protocol
  watchlist plus 294 early pre-token protocols below the floor), each with an implied
  value, a conformal range, launch odds, an expected value, integrity flags and a
  7-step farm plan with a costed verdict
- `data.js` — the same board for the dashboard, so page, board and dossier always agree
- `dashboard/` — a static page (no network) with the board, filters, sorting, a
  detail view per protocol, and the integrity strip on the cover
- `screenshots/` — the board, a protocol detail view and a filtered view
- `dossier.json` — built with the vendored `vendor/makefun-board.ts`

### Valuation: fitted, not hand-set

```
log10(mcap) = 2.32 + 0.61 × log10(TVL)      (proxy snapshot; refitted per snapshot)
```

An OLS fit of log market cap on log TVL over the live-token protocols in the
snapshot. Extra terms were tried and DROPPED because each one made at least one
held-out test worse (walk-forward by listing date, 5-fold by slug hash):

| Terms tried | Walk-forward error | 5-fold error | Kept? |
|---|---|---|---|
| log TVL | 80.0% | 85.6% | yes |
| + 7d growth | 78.3% | 87.2% | no (5-fold worse) |
| + chain count | 86.7% | 85.8% | no |
| + age | 84.4% | 87.2% | no |
| + category adjustment | 84.7% | 85.8% | no |
| all terms at once | 152.8% | 87.5% | no |

The dashboard's integrity strip shows this table live, from the snapshot it ran on.
Each row also carries a conformal range: the 10th–90th percentile of the
walk-forward residuals (49 test protocols on the proxy run), so the board shows how
wide the fit really is instead of hiding behind a point estimate.

### Launch odds: from the peers' own record

For each listing-year cohort, the live fraction (shrunk toward the global rate of
18.3% on the proxy snapshot) is the share of that cohort that ever got a token.
A protocol still pre-token keeps its cohort's rate, decayed linearly over a
3-year launch window (floor 5%): a protocol that has run the whole window with no
token is less likely to launch than a young one, not more. The board ranks by
EXPECTED value = implied value × launch odds.

### Who is on the board, and who is not

A protocol "records no token" in the snapshot — that is the record, not proof it has
none. Left out, with the reason counted on the dashboard's cover:

- protocols that record a token (market cap, CoinGecko id, or symbol; a `-` symbol
  counts as no symbol)
- deployments of a family whose token already trades — same slug stem and name word
  as a protocol in the snapshot that has a token (e.g. Aave Horizon RWA, whose
  family Aave trades as AAVE). radar-2 ranked 7 such rows.
- wrapped / staked / bridged product categories, versioned pools, wrapped/staked
  names, exchanges

Every protocol in the snapshot is accounted for: ranked, live, or excluded with a
reason. On the proxy snapshot: 776 in, 334 ranked, 163 live, 279 excluded
(179 product category, 76 versioned pool, 20 token family, 4 wrapped/staked name).

### Farm plans: costed on the protocol's own chain

Each plan is 7 steps from the protocol's own category, chains, TVL and age, with
gas costed per chain from stated planning assumptions (USD per simple transaction,
2026-11-28 — not live quotes; Ethereum $3.00, Arbitrum $0.10, Base $0.05,
Solana $0.01, and so on, default $0.50). 24 actions over 12 weeks, 6 hours of work.
Verdict: FARM when expected value is at least $5M and each $1 of gas buys at least
$50,000 of expected value; WATCH at $1M or more; otherwise SKIP.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Then open `out/dashboard/index.html` in a browser. The dashboard is fully static: it
reads `data.js` written beside it and makes no network request.

## License

MIT — see `LICENSE`.
