# Battle model calibration

The Salvo Sim draws every shot against a kill probability. Per-weapon values are game
assumptions, tuned until class-level outcomes matched public 2023–26 combat reporting.
`tests/sim.test.ts` guards these bands; if you retune the model, update both.

## Benchmarks used

| Pattern | Real-world reference (defender-reported, tends to run high) |
|---|---|
| Russia → Ukraine | 13–14 May 2026: 12 of 18 Iskander-M, 0 of 3 Kinzhal, ~87% of drones stopped. June 2026 ballistic average ~40% |
| Ukraine → Russia | Russia claims near-total kills; Ukrainian sources suggest 10–12% of drones hit. Spiderweb: none stopped |
| Iran → Gulf / US bases | UAE ~92% of ballistic missiles, ~93% of drones. Al Udeid: 18 of 19 |
| US–Israel → Iran | Israel lost no jets; the US lost one F-15E and 24 MQ-9s; 70+ Iranian SAM batteries destroyed |
| Baseline raid / saturation | Israel, June 2025 (full magazines) and Ukraine 2025–26 (thin magazines) |

## Model results (100 trials, city, preset shield)

| Pattern | Ballistic stopped (full / thin) | Drones stopped (full / thin) |
|---|---|---|
| Raid | 85% / 48% | 96% / 89% |
| Russia → Ukraine | 64% / 35% | 86% / 68% |
| Ukraine → Russia | 48% / 30% | 83% / 75% |
| Iran → Gulf | 65% / 29% | 96% / 89% |
| US–Israel → Iran | 54% / 27% | 74% / 64% |

Airbase, Iran pattern: ballistic stopped rises from 37% (BMD 0.5×) to 79% (BMD 2×).

## Assumed, not sourced

Per-weapon kill probabilities; strike reliability and penetration; CEPs for Rudram, Agni-P,
LRLACM and Sheshnaag-150; jamming multipliers; damage odds for leakers (jets, runway, city sites);
CAP kill odds; the radars-dark miss rate; TIGHT decoy filtering; EW-surge effects.
