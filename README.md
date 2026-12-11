# Blundermate

**Lose in 1** — a daily chess blunder puzzle game built from real human blunders on Lichess.

## Modes
- **Daily 5**: 5 deterministic daily positions ordered by increasing difficulty with shrinking time limits (`30s → 25s → 20s → 15s → 10s`). Wrong moves cost `-2s`.
- **Time Attack**: Infinite survival mode starting at `45s`. Every solved puzzle adds `+4s` to `+10s` based on its difficulty tier; wrong moves cost `-3s`, skipping costs `-5s`.

## Difficulty Algorithm
`scripts/build_puzzles.py` cleans the puzzle database (608 verified positions from 644 raw positions) and computes a multi-factor Blunder Difficulty score (0–100 / 800–2200 rating) from:
- Choice sparsity (`legalMoves` vs effective `losingMoves` and `losingPieces`)
- Losing move mechanism (`King Walk`, `Removed Defender`, `Self-Block`, `X-Ray Unblock`, `King Shield Lift`, `Blocked Defender`, `Unpinned Mater`)
- Mating piece geometry & distance (Queen, Rook, Bishop, Knight, Pawn, discovered mates)
- Move disguise (whether the blunder gives check, captures, or pushes a distant pawn)
- Board clutter & in-check discount

## Running Locally
```bash
npm install
npm run dev
```
