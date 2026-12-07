# EarthquakeSim

A browser based 2D house construction and earthquake simulation game. Project rules, structural assumptions, reference houses, and scoring are documented in [spec.md](spec.md), [plan.md](plan.md), and [material_library.md](material_library.md).

## Run locally

Requirements: Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. For a production build and preview:

```sh
npm run build
npm run preview
```

To open the standalone editor directly, open `index.html` in a desktop browser.

## Controls

Use the editor categories and material selector to place parts, click a placed part to select it, and use the on-screen keyboard guidance to move or delete the selection. Choose an earthquake magnitude (dimensionless) and select **Start Test**. Results show house status, figure survival, intact member count, construction cost (USD), and score (points). **Test Again** repeats the test from the original design; **Edit House** returns to editing.

## Model and scoring

The simulation uses rigid assemblies connected by calibrated joints. It evaluates connection demand and failure; it does not model detailed material deformation. Window and door objects are finishes hosted by walls and do not remove structural material. Costs are in USD, structural weights in lbf, lengths in ft or in, forces in lbf, moments in lbf·ft, and earthquake magnitude is dimensionless. The results score awards intact members and eligible finishes, deducts a cost-based penalty, then multiplies by magnitude. See the material library for exact settings and validation fixtures.

## Validation

```sh
python3 scripts/validate_stage_a.py
npm test
npm run test:browser
```

The browser suite uses Playwright with Chromium. `npm run test:browser` performs the typecheck and production build before browser tests.

## Validation status and known limits

On 2026-12-07, the Stage A catalog, reference-design, and scoring validation passed. The current handoff environment did not have Node.js/npm on PATH, so unit tests, browser tests, production build, cross-browser smoke tests, and the 100-member/50-finish performance measurement could not be run here. No measured performance limit is claimed; establish it on a named desktop/browser before relying on large scenes.
