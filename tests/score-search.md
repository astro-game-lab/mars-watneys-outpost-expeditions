# Medal-threshold search (rules r1)

Generated from `node tests/score-search.mjs <mission> 150` for each mission: a hill-climb over the bot's winning build order on Normal (add a building, drop or swap one, reinforce a habitat, hold back a while), keeping every variant that still wins. The best plan and the bot's are then replayed on Hard and Martian. Ratings are raw ÷ V; a bare win is 1.00.

Thresholds: gold = 1 + (best − 1) ÷ 1.3, silver = 1 + (gold − 1) ÷ 1.3. G, S and B are the medals those runs earn; *lost* means the plan didn't win on that tier.

| Mission | Wins found | Lowest win | Bot | Best | Silver | Gold | Wins ≥ Gold | Bot H / M | Best H / M |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| first-night | 137 | 1.67 | 1.74 | 1.74 | 1.44 | 1.57 | 100 % | 1.68 G / 1.59 G | 1.68 G / 1.59 G |
| ice-line | 135 | 1.58 | 1.76 | 1.79 | 1.47 | 1.61 | 99 % | 1.72 G / 1.66 G | 1.75 G / 1.64 G |
| thin-air | 142 | 1.34 | 1.83 | 2.42 | 1.84 | 2.10 | 82 % | 1.72 B / 1.64 B | 2.04 S / 1.87 S |
| dust-season | 147 | 1.92 | 2.61 | 2.69 | 2.00 | 2.30 | 96 % | 2.55 G / 2.47 G | 2.63 G / 2.55 G |
| long-night | 137 | 1.37 | 1.42 | 1.96 | 1.57 | 1.74 | 79 % | 1.22 B / 1.09 B | 1.84 G / 1.71 S |
| flare-watch | 148 | 1.22 | 1.53 | 2.00 | 1.59 | 1.77 | 68 % | 1.39 B / 1.19 B | 2.04 G / 2.04 G |
| crew-rotation | 148 | 1.35 | 2.84 | 3.21 | 2.30 | 2.70 | 91 % | 2.86 G / 2.45 S | 3.17 G / 3.12 G |
| the-outpost | 136 | 1.45 | 2.78 | 3.97 | 2.75 | 3.28 | 66 % | 2.82 S / 2.72 B | 3.51 G / 3.62 G |
| field-trip | 117 | 2.01 | 2.44 | 2.45 | 1.86 | 2.11 | 99 % | 2.44 G / 2.41 G | 2.45 G / 2.42 G |
| ice-run | 124 | 1.51 | 1.69 | 1.69 | 1.41 | 1.53 | 98 % | 1.66 G / 1.42 S | 1.61 G / 1.41 B |
| outpost-two | 127 | 1.02 | 1.17 | 1.67 | 1.40 | 1.52 | 54 % | 1.10 B / 0.81 B | 1.54 G / 1.12 B |
| supply-line | 94 | 1.38 | 1.41 | 1.51 | 1.30 | 1.39 | 98 % | 1.34 S / 1.15 B | *lost* / 1.36 S |
| pad | 99 | 1.56 | 2.00 | 2.00 | 1.59 | 1.77 | 99 % | 1.91 G / 1.73 S | 1.91 G / 1.73 S |
| fill-it-up | 137 | 1.52 | 1.80 | 1.95 | 1.56 | 1.73 | 97 % | 1.74 G / 1.64 S | 1.95 G / 1.95 G |
| first-hop | 131 | 1.73 | 1.73 | 1.90 | 1.53 | 1.69 | 100 % | 1.63 S / 1.46 B | 1.80 G / 1.63 S |
| going-home | 109 | 1.27 | 1.42 | 1.59 | 1.35 | 1.45 | 59 % | 1.43 S / 1.45 S | 1.56 G / 1.56 G |
| sample-return | 108 | 2.72 | 2.83 | 3.33 | 2.38 | 2.79 | 98 % | 2.85 G / 2.84 G | 3.34 G / 3.22 G |
| mars-base | 134 | 1.09 | 1.78 | 2.77 | 2.05 | 2.36 | 33 % | 1.74 B / 1.66 B | 2.69 G / 2.51 G |

The search only changes the build order, never a rover's route or a ship's timing, and every variant starts from the bot's sound plan, so its weakest wins are far better than a beginner's. It shows what the scoring allows, not how hard a mission is for people.

## Gold on every tier

Gold is then lowered, where needed, to the best run found on Hard and on Martian, so a run that earns Gold has been found on every difficulty. Best runs come from the Normal search (its best plan and the bot's, replayed), from searches on Martian (Thin Air, Long Night, Supply Line, Pad, First Hop, Ice Run, Outpost Two: `node tests/score-search.mjs <mission> 250 7 martian`) and on Hard (Supply Line, seeds 7, 11 and 13: `... 150 <seed> hard`). Pad is the only mission whose Gold was lowered, from 1.77 to 1.73.

| Mission | Gold | Best on Normal | Best on Hard | Best on Martian |
| --- | ---: | ---: | ---: | ---: |
| first-night | 1.57 | 1.74 | 1.68 | 1.59 |
| ice-line | 1.61 | 1.79 | 1.75 | 1.66 |
| thin-air | 2.10 | 2.42 | 2.42 | 2.36 |
| dust-season | 2.30 | 2.69 | 2.63 | 2.55 |
| long-night | 1.74 | 1.96 | 2.31 | 2.32 |
| flare-watch | 1.77 | 2.00 | 2.04 | 2.04 |
| crew-rotation | 2.70 | 3.21 | 3.17 | 3.12 |
| the-outpost | 3.28 | 3.97 | 3.51 | 3.62 |
| field-trip | 2.11 | 2.45 | 2.45 | 2.42 |
| ice-run | 1.53 | 1.69 | 1.66 | 1.63 |
| outpost-two | 1.52 | 1.67 | 1.54 | 1.58 |
| supply-line | 1.39 | 1.51 | 1.52 | 1.50 |
| pad | 1.73 | 2.00 | 1.91 | 1.73 |
| fill-it-up | 1.73 | 1.95 | 1.95 | 1.95 |
| first-hop | 1.69 | 1.90 | 1.85 | 1.81 |
| going-home | 1.45 | 1.59 | 1.56 | 1.56 |
| sample-return | 2.79 | 3.33 | 3.34 | 3.22 |
| mars-base | 2.36 | 2.77 | 2.69 | 2.51 |
