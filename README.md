# EarthquakeSim

EarthquakeSim is a browser game about designing a small house and seeing how it responds to an earthquake. Build a 2D structure from foundations, floors, walls, ceilings, roofs, and finishes; place a stick figure inside; choose an earthquake magnitude (dimensionless); then run the simulation. Connections show stress, overloaded joints can break, and the results report house performance, figure survival, and a score based on intact members, finishes, cost, and earthquake magnitude.

## Who it’s for

The game is for students, teachers, and curious builders who want a hands-on introduction to structural ideas such as load paths, supports, material choices, and connection failure. It is an educational simulation, not a structural engineering or building-code design tool. Its rigid assemblies and calibrated joint strengths simplify real material behavior.

## How to use it

1. Start in the editor and choose a part category, such as **Foundation**, **Wall**, **Floor**, or **Roof**.
2. Choose a material and click in the scene to place the part. Parts snap to the construction grid. Connect members through compatible bearing points and build a supported, anchored structure.
3. Add finishes such as windows and doors to supported walls. These are cosmetic scoring objects; their openings do not remove structural material.
![alt text](image-1.png)
4. Select the figure tool and click inside a room to place the stick figure on a supported floor. A scored test requires an anchored house and a properly sheltered figure.
![alt text](image.png)
5. Choose an earthquake magnitude from 4 to 9 (dimensionless), then select **Start Test**.
6. Watch the house shake and inspect the stress colors and connection utilization. At the end, review the house result, figure survival, intact member count, construction cost (USD), and score (points).
7. Choose **Test Again** to test the original design again, or **Edit House** to return to the editor.

Use the on-screen keyboard guidance to select, move, and delete placed objects. The object list and selected-object details provide text descriptions of the design.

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

## Model and scoring

The game models structural assemblies as rigid bodies connected by joints with material-specific capacities. It tracks joint demand, damage, and breakage, rather than detailed deformation within lumber or concrete. Windows and doors are hosted finishes and do not remove wall material. The score awards intact members and eligible finishes, deducts a cost-based penalty, then multiplies by earthquake magnitude. Catalog values, connection assumptions, reference designs, and score examples are documented in [material_library.md](material_library.md); project goals and staged implementation are in [spec.md](spec.md) and [plan.md](plan.md).

Quantities use US customary units: dimensions in ft or in, structural weight in lbf, cost in USD, score in points, and earthquake magnitude as dimensionless.

## Validation

```sh
python3 scripts/validate_stage_a.py
npm test
npm run test:browser
```

The browser suite uses Playwright with Chromium. `npm run test:browser` performs the typecheck and production build before browser tests.

Github link

https://github.com/charlesavila/EarthquakeSim