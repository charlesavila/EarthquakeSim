# Prompt history

## Request: Prepare an application plan

- Entered by: Charles (from git config user.name).
- Asked: Read spec.md and AGENTS.md, ask for clarification before writing, and create a detailed staged plan in plan.md with testing instructions. Do not build the application.
- Changed: Read the repository instructions and inspected spec.md. Asked for the specification because the file was empty. This history entry records the request; no application or plan content was written.
- Worked: Pending clarification. The requirements and validation cases are unavailable because spec.md is empty.

## Update: Plan file created

- Entered by: Charles (from git config user.name).
- Asked: Reported that plan.md had been created.
- Changed: Pulled the repository, reread AGENTS.md and spec.md, and checked plan.md. Created prompts.md to record both messages as required by AGENTS.md.
- Worked: Confirmed that plan.md exists, but both plan.md and spec.md are empty. Planning remains pending the application requirements. Validation cases cannot be run because spec.md contains none.

## Request: Write the staged plan from the specification

- Entered by: Charles (from git config user.name).
- Asked: Use the requirements already written in spec.md to develop and write plan.md. The original request requires detailed implementation stages and user testing instructions, with clarification before writing and no application implementation.
- Clarified: Charles selected educational structural physics with calculated forces and failures, a balanced points penalty for construction cost, and proposed testable house pass/fail and figure-survival rules.
- Changed: Pulled the repository and reread AGENTS.md and the saved spec.md. Located and read the unsaved VS Code specification draft for this exact workspace. Wrote plan.md with eight implementation stages, stage deliverables and user walkthroughs, completion criteria, a proposed technical approach, customary-unit rules, earthquake settings, score examples, outcome rules, and a validation register. Updated this prompt history. Left spec.md and application source unchanged.
- Worked: The requested plan is written. Documentation checks confirmed stage completeness, consistent score and force/moment arithmetic, and the absence of placeholders and whitespace errors. The specification draft has no prewritten validation cases and there is no application to run yet; application validation cases are explicitly proposed for later implementation. The requirements still need to be saved from the editor into spec.md before implementation.

## Request to build Stage A

- Charles entered the request to read `AGENTS.md`, `spec.md`, and `plan.md`, then build Stage A.
- Pulled the repository, reconciled the saved specification with the plan, and added the part catalog, rule settings, five reference designs, a load-path sketch, and the validation register. Added a Python validation command and linked the walkthrough from the plan.
- All executable Stage A checks passed. The catalog prices and weights, reference geometry and anchoring, finish placement, and scoring matched the expected results. Browser and physics cases remain pending their implementation stages.

## Request to move Stage A documentation

- Charles asked to move everything added to `spec.md` into `material_library.md`.
- Restored the pre-Stage A version of `spec.md`, moved the Stage A text to `material_library.md`, and updated the validation references in `AGENTS.md` and `plan.md`.
- Verified the restored specification against Git history, checked the moved text and local links, and reran all executable Stage A cases successfully.

## Request to build Stage B

- Charles asked to build Stage B from the project plan.
- Added the Vite and TypeScript shell, a responsive canvas construction site, catalog and difficulty controls, and the editing, preparing, simulating, and results states. Added build and test commands and documented the walkthrough. Start Test is disabled until a testable house can be supplied.
- All executable Stage A and Stage B checks passed. Verified the development server and production preview, labeled controls, ground alignment at desktop and narrow widths, high-density rendering, and Chromium page zoom at 125%.

## Request to fix opening the editor from disk

- Charles reported that opening `index.html` in Chrome showed unformatted text and empty editor controls.
- Made the page load a browser-ready editor bundle when opened from disk and linked the stylesheet and favicon by relative path. The normal build regenerates the bundle. Added a regression test and documented direct file opening.
- Reproduced the original failure in the installed Chrome. Verified that the same file renders the scene and runs the part, material, and difficulty controls with networking disabled. The build and all executable Stage A and Stage B checks passed.

## Request to build Stage C

- Charles asked to build Stage C from the project plan.
- Added interactive placement, socket snapping, a house and joint model, selected-object editing, hosted finishes, a supported stick figure, material weights and pricing, and construction checks. Added the reference-house loader and a Start Test review for valid houses. Regenerated the editor bundle for opening `index.html` directly.
- The production build and all executable Stage A through Stage C checks passed. The browser tests built, decorated, and edited a house from the local file, confirmed that unsupported designs stayed blocked, and verified that the review returned to the same editable house.

## Request to connect walls to the foundation

- Charles reported that walls would not connect to the foundation.
- Enabled both wall materials at the foundation’s top sockets, made the slab usable as the ground floor when it directly supports the walls, and updated the placement help and offline editor bundle.
- All executable Stage A through Stage C checks passed. The browser test opened `index.html` from disk, built a house with walls attached directly to the slab, placed the figure inside, and opened the construction review.

## Request for resizable parts and flexible wall placement

- Charles asked for drag arrows to resize foundations, floors, walls, and roofs and to place walls anywhere along a floor.
- Added resize arrows for horizontal spans and for slab thickness, wall height, and roof rise. Added floor-surface joints and updated geometry, connection validation, material weight, pricing, and the offline bundle.
- All executable Stage A through Stage C checks passed. The browser test dragged each requested part to a custom size from the local file, snapped the floor to the resized slab, connected walls between the original sockets, and passed construction review after placing the figure.

## Request for grid-snapped resizing and multi-wall floor supports

- Charles asked for resize arrows and wall placement to snap to the grid, visible snap circles on the foundation and floor, and a floor that can connect to all wall heads underneath it.
- Changed resize handles to snap to world grid lines and added snap circles and grid-aligned wall bearings on both deck types. Added explicit underside joints for supporting walls across a floor’s span, with at least two anchored wall bearings required for a floor on walls.
- All executable Stage A through Stage C checks passed. Browser tests verified visible snap circles, off-grid drags snapping into alignment, and all five wall-to-floor joints in a house opened directly from `index.html`.

## Request to connect walls to ceilings

- Entered by: Charles (from git config user.name).
- Asked: Let ceilings connect to any wall heads beneath them and provide grid-pattern connections for walls placed on top, the same way floors work.
- Changed: Added ceiling underside wall bearings and top-surface grid bearings, configured ceiling-to-wall joints, updated placement guidance, and added focused unit/browser checks and material-library instructions.
- Worked: Stage A validation, all 24 unit tests, production typecheck/build, and the ceiling-specific browser checks passed. The full browser suite has one failure in a separate wall-move case.

## Request to build Stage D

- Entered by: Charles (from git config user.name).
- Asked: Build Stage D from the project plan.
- Changed: Added a Planck.js physics adapter with a customary-to-SI conversion boundary, gravity settling and joint reaction/utilization reporting, catalog-driven weld presets, solver and drift guards, and focused mechanical tests. Connected Start Test to the gravity run, documented the physics model and conversion rules, added report assertions to a browser test, and regenerated the standalone editor bundle.
- Worked: Stage A validation passed, all 30 unit tests passed, and the production typecheck/build passed. The gravity-report browser scenario and the ceiling cases passed. The full browser suite has one known pre-existing wall-move failure: Start Test remains disabled after the test moves a wall with ArrowRight.

## Request to build Stage E

- Entered by: Charles (from git config user.name).
- Asked: Build Stage E from the project plan.
- Changed: Added a seeded, magnitude-scaled earthquake waveform and drove the kinematic ground from its fixed-step velocity. Added sustained connection failure, persistent member identities, stress tinting and broken-joint markers, fixed-step animation with hidden-tab pause, in-game shaking guidance, browser and mechanical tests, and Stage E validation notes. Regenerated the standalone editor bundle.
- Worked: Stage A validation and all 34 unit tests passed. The production build passed; earthquake progress, weak-joint breakage, visibility pause, and the magnitude checks passed. The full browser suite has 11 of 12 tests passing; the remaining failure is the previously observed wall-move case where Start Test stays disabled after ArrowRight.

## Request: Make magnitude scaling logarithmic

- Entered by: Charles (from git config user.name).
- Asked: Make the magnitude scale logarithmic like in real life and make magnitude 9 destroy just about any design. Selected tenfold wave amplitude per whole magnitude step, retaining the magnitude 4 baseline of 1.6 ft/s².
- Changed: Replaced the fixed acceleration table with a configured tenfold-per-step scale for magnitudes 4 through 9, yielding 160,000 ft/s² at magnitude 9. Updated waveform tests, reference-design expectations, Stage A rule validation, the plan and material-library guidance, and regenerated the standalone editor.
- Worked: Stage A validation and all 34 unit tests passed. The standard reference remains anchored at magnitude 4 and loses its ground anchor at magnitude 9; the weak reference also fails at magnitude 9, with deterministic replay. The production typecheck/build passed. The full browser suite passed 11 of 12 cases, including the magnitude 9 earthquake case; the remaining failure is the previously observed, unrelated wall-move test where Start Test stays disabled after ArrowRight.

## Request: Fix the earthquake ground and background motion

- Entered by: Charles (from git config user.name).
- Asked: Keep the foundation fixed to the ground during shaking; move the translucent grid backing with the grid; move the forest background at half the ground displacement for parallax.
- Changed: Made ground-anchor joints permanent and switch their foundations to kinematic bodies moving in lockstep with the ground. During shaking, joints exceeding 12 in of drift fail instead of stopping the simulation. Translated the grid backing and its lines together and added a repeating half-displacement parallax shift for the forest. Added focused physics and scene tests and updated Stage E validation guidance.
- Worked: Stage A validation and all 37 unit tests passed; typecheck, production build, and standalone bundle generation passed. The magnitude 9 browser scenario passed. The full browser suite passed 11 of 12 cases; the remaining failure is the previously known, unrelated wall-move test where Start Test stays disabled after ArrowRight.

## Request: Make the stick figure ragdoll

- Entered by: Charles (from git config user.name).
- Asked: Make the stick figure ragdoll so its limbs move independently and report whether it died.
- Changed: Added separate head, torso, arm, leg, and foot physics bodies with revolute joints; rendered their live poses; tracked fatal head/torso impacts, sustained opposing crushing, and leaving the playable scene; and added survival status and cause to the final gravity-failure and earthquake reports. Included the figure's weight in physics and adjusted the weak wall-base shear preset so its reference remains testable through the earthquake. Added focused physics and browser assertions and updated Stage F guidance.
- Worked: Stage A validation, all 39 unit tests, and the production typecheck/build passed. The ragdoll browser scenario and magnitude 9 report passed. The full browser suite passed 11 of 12 cases; its only failure is the previously known, unrelated wall-move case where Start Test remains disabled after ArrowRight.

## Request to build Stage F

- Entered by: Charles (from git config user.name).
- Asked: Build Stage F from the project plan.
- Changed: Added final house pass/fail evaluation for anchored structure, figure support, overhead shelter, and motion in the final settling window. Added the documented score calculation and detailed results, outcome styling and confetti, and Test Again from the unchanged editable design. Added focused unit and browser coverage, updated the Stage F walkthrough and validation cases, and regenerated the standalone editor bundle.
- Worked: All 43 unit tests, typecheck, production and standalone builds, Stage A validation, and the Stage F browser scenario passed, including the 125-point stable-house result and deterministic retry. The full browser suite passed 12 of 13 cases; its only failure is the previously known wall-move case where Start Test remains disabled after ArrowRight.

## Request to build Stage G

- Entered by: Charles (from git config user.name).
- Asked: Build Stage G from the project plan.
- Changed: Added a skip link and keyboard shortcut guidance, run/status live regions, immediate Start Test/Test Again overlap guards, reduced-motion confetti handling, narrow-window and long-label layout refinements, and wall keyboard nudging that reconnects to foundation and floor bearing surfaces. Added a focused Stage G narrow/reduced-motion browser case and recorded the implementation status in plan.md.
- Worked: The Stage A material-library validation passed, all 43 unit tests passed, typecheck and production/standalone builds passed, and the complete Playwright suite passed 14 of 14 browser tests.

## Request to build Stage H

- Entered by: Charles (from git config user.name).
- Asked: Build Stage H quickly.
- Changed: Added a README with local setup, controls, model/scoring assumptions, validation commands, and explicit validation/performance limitations. Updated the Stage H status in the plan.
- Worked: `python3 scripts/validate_stage_a.py` passed. Unit tests, production/browser tests, cross-browser checks, and performance profiling could not run because Node.js/npm and desktop browsers were unavailable. The required `git pull` also could not update `.git/FETCH_HEAD` in the sandbox.

## Request to add a stronger floor type

- Entered by: dalb-ai (from git config user.name).
- Asked: Add a new floor type that is stronger, quickly.
- Changed: Added a high-strength reinforced-concrete floor option with an 8 in slab, 10,400 lbf modeled weight, 980 USD placement price, and dedicated bearing preset with 50% higher axial, shear, and moment capacities than the existing concrete bearing. Added the catalog display name and material-library row and expanded Stage A catalog validation.
- Worked: Stage A validation passed for all 13 part/material combinations, reference houses, and scoring examples. `npm test` could not start because npm is unavailable in this environment.

## Request to write an app README

- Entered by: dalb-ai (from git config user.name).
- Asked: Write a README explaining what the app does, who it is for, and how to use it.
- Changed: Rewrote `README.md` with a concise app overview, intended audience and educational limits, step-by-step editor and simulation instructions, local setup, model/scoring summary, and validation commands.
- Worked: Pending required Stage A validation.

## Request to add more wall types

- Entered by: Ebbenezer (from git config user.name).
- Asked: Add more wall types to the editor quickly.
- Changed: Added Brick masonry and Structural steel wall choices to the catalog and wall-material selector, with modeled weights, USD prices, colors, and foundation/floor/ceiling connection presets. Updated the material-library table and the wall browser assertion.
- Worked: `python scripts/validate_stage_a.py` passed for all Stage A catalog, reference, and score cases. Node.js/npm were not available on `PATH`, so unit tests, the production build, and standalone bundle regeneration could not be run.

## Request to add a stronger ceiling type

- Entered by: Ebbenezer (from git config user.name).
- Asked: Add a new ceiling type that is stronger.
- Changed: Added a High-strength reinforced concrete ceiling with an 8 in slab, 10,400 lbf modeled weight, 980 USD placement price, and the existing high-strength bearing preset for stronger wall-to-ceiling connections. Updated the material-library table and browser catalog assertion.
- Worked: `python scripts/validate_stage_a.py` passed for all Stage A catalog, reference, and score cases. Node.js/npm were not available on `PATH`, so unit tests, the production build, and standalone bundle regeneration could not be run.
