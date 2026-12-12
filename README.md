# Cardsmith Dice

A dice and card roguelite. Each turn you roll 3 dice, play cards to change their faces, then set each die to Attack or Guard. Win 6 fights to win a run, with a forge after fight 3 and before the boss.

## Run it

```
npm install
npm run dev
```

Then open the address it prints.

## Play online

Every push to main builds the game and publishes it to GitHub Pages at https://d-koder.github.io/trial_project/. Pages has to be turned on once: Settings > Pages > Source: GitHub Actions. To play on your phone, run `npm run dev -- --host` and open the network address on a phone on the same Wi-Fi.

## Other commands

- `npm test`: runs the rules tests.
- `npm run build`: type-checks and builds the game into `dist/`.
- `npm run preview`: serves the built game.

## Where things live

- `src/data.ts`: every number in the game (cards, enemies, prices, skins, limits). Tune here.
- `src/engine.ts`: the rules, with no screen code. Random rolls come in as a function, so tests can replay a run.
- `src/engine.test.ts`: tests for the rules.
- `src/main.ts`: the screens and taps.
- `src/style.css`: the look.
