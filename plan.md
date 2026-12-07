# Earthquake house-building game: staged implementation plan

## Goal and requirements

Build the web game described in `spec.md`: construct a house in a two-dimensional grassy scene, place a grey stick figure inside, choose an earthquake difficulty, and press **Start Test**. The editor gives way to an animated simulation. Structural members become redder as their connections become overloaded, joints can break, and the remaining house stays visible behind a results panel with a score, confetti, a house pass/fail result, and the figure's survival result.

The working title from the specification is **Super epic mega ultra house construction natural disaster survival game**.

This document plans the editor, structural behavior, earthquake animation, scoring, presentation, and testing. The material library contains the Stage A rules, reference designs, and validation cases. [Material library](material_library.md)

### Confirmed decisions

- Use an educational structural model with calculated forces and joint failures.
- Convert construction cost into a comparable points penalty before calculating the score.
- Propose explicit, testable house pass/fail and figure-survival rules in this plan.
- Use US customary units and label every displayed quantity, including costs, counts, scores, and dimensionless earthquake magnitudes.

### Requirements source and proposed defaults

At planning time, the requirements were in an unsaved VS Code draft. The saved `spec.md` contains those requirements.

Stage A records the initial game settings in `material_library.md` and `game-data/`. Update the expected test results when tuning the settings.

- Start with a desktop browser and mouse-driven construction, with keyboard access to controls and selected objects.
- Keep the first version in the browser, with the editable house retained in memory between tests. A server is unnecessary for the described game.
- Track construction spending in USD and penalize it in scoring. Use a soft budget rather than inventing a spending ceiling that the specification does not provide.
- Treat walls, foundations, floors, ceilings, and roof assemblies as structural pieces. Windows, doors, and roof finishes are attached finish objects. Each placed object has a stable identity for cost and scoring.
- Represent windows and doors as finishes attached to a wall in the first version. Their openings do not automatically remove structural material. Show this modeling rule in the editor's help.
- Offer concrete and dimensioned lumber where appropriate to the part type; each valid combination has its own weight, connection properties, appearance, and price.

## Technical approach

Use TypeScript with a lightweight Vite web project, ordinary HTML/CSS controls, and Canvas rendering for the scene. Vite provides a TypeScript starter, and Canvas supports the game's animated graphics. Keep buttons, instructions, material information, and results in accessible HTML. See the [Vite guide](https://vite.dev/guide/) and [Canvas documentation](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API).

Use Planck.js as the initial candidate for rigid-body motion and collision handling. Add our own material catalog, connection-strength calculations, damage rules, and scoring. Its joint API exposes reaction force and torque, which can drive connection-demand calculations. See the [Planck joint API](https://piqnt.dev/planck.js/docs/api/classes/Joint.html).

The structural abstraction is rigid members joined by calibrated connections. It models connection loading and failure rather than detailed deformation within lumber or concrete. Stage D must demonstrate that the chosen connection model is stable and produces reasonable reactions before we depend on it for gameplay. Planck documents flexibility in chains of welded bodies, so solver drift and joint configuration must be checked explicitly. See its [weld-joint guidance](https://piqnt.dev/planck.js/docs/joint/weld-joint.html).

Keep these responsibilities separate:

| Area | Responsibility |
| --- | --- |
| Catalog and units | Material/part definitions, dimensions, weights, capacities, prices, formatting, and conversions. |
| House model | Placed objects, joints, finish attachments, figure placement, and the original editable design. |
| Editor | Placement previews, snapping, selection, movement, deletion, and construction checks. |
| Simulation | Physics adapter, earthquake input, connection demands, breakage, collisions, and survival events. |
| Rendering | Scene drawing, object appearance, stress colors, camera movement, and confetti. |
| Results | House evaluation, figure outcome, score calculation, and score explanation. |
| Validation | Known mechanical fixtures, repeatable game scenes, arithmetic checks, and browser walkthroughs. |

Store game dimensions and catalog values in customary units. Use a single conversion boundary for the engine's native units, including force, mass, moment, density, and collision impulse. Never use screen pixels as physical distances. This follows the engine's [unit and scaling guidance](https://piqnt.dev/planck.js/docs/api-conventions/units.html).

Use Vitest for meaningful calculation and simulation checks and Playwright for complete browser workflows. Their roles are documented in the [Vitest guide](https://vitest.dev/guide/) and [Playwright introduction](https://playwright.dev/docs/intro).

## Stage A: Establish the game rules and reference cases

### What will be done

- Record the confirmed decisions and validation cases in `material_library.md` alongside the existing project specification.
- Define standard part sizes, attachment points, permitted material combinations, and prices. Use actual dimensions for structural calculations and label any nominal lumber sizes clearly.
- Specify weights in lbf, dimensions in ft or in, connection forces in lbf, moments in lbf·ft, stress in psi, time in s, acceleration in ft/s², and costs in USD. Distinguish weight from mass in the calculation layer.
- Define how a placed assembly maps to physics bodies and scoring identities. Internal subdivisions must not create extra score or extra construction charges.
- Create reference designs: a stable anchored house, a house with weak connections, an unsupported arrangement, a decorated house, and a house with a deliberately vulnerable roof above the figure.
- Adopt the proposed earthquake, scoring, and outcome rules below as the initial tuning settings. Keep those settings in data rather than scattering constants throughout the app.

### How we will test it

We will review the part catalog and sketch the reference houses together. For each design, we should be able to explain what carries the load, where it connects to the ground, what it costs, and what a broken connection would change. We will hand-calculate the scoring example and check that every quantity has a label.

**Complete when:** the saved specification, catalog definitions, game rules, and reference cases agree. Any remaining tuning choices have explicit initial values.

The Stage A walkthrough and validation command are in the material library. [Stage A validation](material_library.md#validation-cases)

## Stage B: Create the web shell and scene

### What will be done

- Set up the development server, TypeScript checks, production build, and basic test commands. Pin compatible dependency versions when installing them during implementation.
- Draw the blue sky, grassy field, level ground, and a construction area with a world-to-screen coordinate transform.
- Add the editor shell: part categories, material selector, selected-object details, house cost, magnitude selector, instructions, and **Start Test**.
- Introduce explicit application states: editing, preparing, simulating, and results. Only controls relevant to the current state are active.
- Handle browser resizing and display scaling without changing physical dimensions or object positions.

### How we will test it

Double-click `index.html` in the repository root to open the editor directly. For development with Node.js 24 LTS, run `npm ci` and `npm run dev`, then open the local address printed by Vite. Check that the sky, grass, and level ground appear and that the construction grid meets the ground when you resize or zoom the browser.

Select **Wall** and switch from **Dimensioned lumber** to **Reinforced concrete**. The selected price should change from 280 USD to 580 USD per placement, and the house cost should read 0 USD on the empty site. Use the keyboard to select a category and change the earthquake difficulty from magnitude 4 to magnitude 9 (both dimensionless). **Start Test** is disabled until a later stage can supply a testable house.

Run `npm test` for the viewport and state checks. Install Chromium for Playwright with `npx playwright install chromium`, then run `npm run test:browser` to build the app, check types, and test both the production preview and direct file opening. `npm run build` produces `dist/` and regenerates `standalone/editor.js`. Commit the regenerated script with changes to the editor code so opening `index.html` uses the current version.

**Complete when:** the page loads without console errors, the scene and controls remain usable after resizing, and the production build succeeds.

## Stage C: Build the construction editor and cost model

### What will be done

- Add menus for foundations, walls, floors, ceilings, roofs, windows, doors, and other defined finish objects.
- Support selecting a part and material, previewing placement, and snapping foundations to the ground and members to compatible attachment points. Start with a grid spacing of 1 ft and show the current scale.
- Make valid connections explicit. Crossing lines are not connected unless an actual compatible joint is created; provide a visible connection indicator.
- Add selection, movement, permitted rotation, deletion, and cancellation of placement. Update affected joints and attached finishes when their host moves or is deleted.
- Reject overlapping duplicate parts, underground placement, incompatible attachments, and finishes outside their host's bounds.
- Place the grey stick figure on a supported floor inside the house. Allow it to be repositioned while editing.
- Calculate house cost from the placed objects. Show the selected part's cost basis, such as USD per piece or USD per ft, and the total in USD.
- Validate the design before testing: an anchored foundation, connected structural pieces, a supported figure inside the shelter, and finite valid geometry are required. Explain any problem beside **Start Test** and highlight the relevant object.

### How we will test it

Open `index.html` and place a foundation on the ground line. Add a floor on the foundation, a wall at each end of the floor, a ceiling across both wall heads, and a roof on the ceiling. Click near the bottom center of wide parts and near the base of each wall. The green dots should show 9 joints when the house is complete. With the catalog's lumber options above the concrete foundation, the house should cost 2,875 USD.

Add a window, a door, and a roof finish. The total should be 3,440 USD. Select a placed wall and change its material to reinforced concrete. The wall should weigh 4,800 lbf and the total should increase by 300 USD. Move that wall off its socket and back. Verify that its finishes follow it, Start Test identifies the disconnected wall, and reconnecting the wall restores eligibility. Delete a finish to verify that its charge is removed once.

Choose **Place figure** and click inside the house to snap its feet to the floor. An empty site, a disconnected roof, a crossing draft, or a missing or unsupported figure blocks **Start Test**. Use **Construction help** to load any reference house and compare its cost and eligibility with the material library. For an eligible design, **Start Test** opens a construction review and **Edit House** returns to the design. Simulation is implemented in the subsequent stages.

**Complete when:** we can construct and edit the reference houses, costs match the catalog, and invalid designs cannot start a scored test.

## Stage D: Prove gravity, connections, and structural calculations

### What will be done

- Convert the house model into physical bodies, supported foundations, and explicit member-end connections. Keep the original editable model separate from simulation state.
- Derive member weight from the catalog's actual dimensions and weight data. Attach finish weight to the appropriate host.
- Define connection stiffness, damping, axial capacity, shear capacity, and moment capacity. Use clearly identified educational material/connection presets; document their sources and any game tuning.
- Read joint reaction forces and moments after physics steps. Resolve forces into the connected member's local axial and shear directions.
- Calculate connection utilization as the maximum of axial demand/capacity, shear demand/capacity, and moment demand/capacity. For this initial model, a ratio of 1.0 (dimensionless) means the prescribed capacity has been reached.
- Use a fixed physics time step, initially 1/120 s, independent of rendering. Check whether smaller steps or more solver iterations are needed for stiff or heavily connected designs. See the engine's [simulation guidance](https://piqnt.dev/planck.js/docs/world/simulation.html).
- Settle structures under gravity before earthquake input begins. A structure that collapses during settling receives a structural failure result with the explanation that it could not support its own weight.
- During gravity settling, check for non-finite values, excessive joint drift, and invalid physics state. A numerical error ends the run with an error message and preserves the editable design; it must not produce a valid score.

### How we will test it

Use mechanical fixtures whose expected loads are independent of the implementation:

- Support a total weight of 100 lbf with shaking disabled. The summed vertical support reaction should equal 100 lbf within a relative error of 5% after settling.
- Apply a vertical end load of 100 lbf to a horizontal cantilever of length 10 ft, with member self-weight disabled for this fixture. The support shear should be 100 lbf and the support moment should be 1,000 lbf·ft, each within a relative error of 5% after settling.
- Exercise the failure evaluator with a shear capacity of 100 lbf and other demand components absent. A demand of 90 lbf must stay below capacity; a demand of 110 lbf must exceed capacity.
- Run the stable reference house under gravity with no shaking. It should settle without growing motion or detached joints. Compare looser and stiffer connection presets to confirm their intended behavior.

**Complete when:** force, moment, conversion, and stability checks pass. If the engine cannot meet these checks at the intended scene size, resolve the connection model here before proceeding to earthquake gameplay.

## Stage E: Add earthquake motion, joint failure, and stress animation

### What will be done

- Add whole-number magnitude settings from magnitude 4 through magnitude 9, each labeled as dimensionless.
- Scale target wave amplitude tenfold per whole magnitude step from a magnitude 4 baseline. This is an intentionally aggressive game rule, not a prediction of local ground acceleration.
- Generate repeatable horizontal ground motion from a fixed seed and a smooth waveform envelope. Store displacement, velocity, and acceleration consistently so the visible moving ground matches the physical input.
- Drive a kinematic ground body and its permanently anchored foundation; the ground anchor does not break under earthquake loading. Avoid applying a second copy of earthquake loading through additional inertial forces.
- Use the proposed game-difficulty table below. Shaking lasts 12 s, followed by a settling period of 5 s. Keep waveform shape and duration fixed when comparing difficulty levels.
- Hide the construction menu during simulation. Keep the sky as a visual reference, move the translucent grid backing with its grid lines and ground, and move the forest background at half the ground displacement to create parallax.
- Color each member according to its most highly utilized connection. Show a legend labeled `Connection utilization (%)`, and retain an obvious appearance for broken connections.
- Keep the foundation permanently attached to the ground and move it with the kinematic ground body. Break other joints when utilization remains at or above 1.0 (dimensionless) continuously for 0.05 s, or immediately if joint drift exceeds 12 in; reset overload exposure when demand falls below capacity. Track exposure in simulated time, independent of display frame rate. Remove failed joints after the physics step, then let detached pieces fall and collide.
- Record failure events against original placed-object identities. A member with several broken joints is still counted as a failed member only once.

| Magnitude (dimensionless) | Target peak ground acceleration (ft/s²) |
| --- | --- |
| 4 | 1.6 |
| 5 | 16 |
| 6 | 160 |
| 7 | 1,600 |
| 8 | 16,000 |
| 9 | 160,000 |

These are proposed game settings, not a physical conversion from earthquake magnitude to site acceleration. Actual local shaking also depends on distance and ground conditions, as explained by [USGS](https://www.usgs.gov/programs/earthquake-hazards/earthquake-magnitude-energy-release-and-shaking-intensity). Label the selector `Earthquake difficulty (magnitude)` and explain that its shaking settings are simplified for the game.

### How we will test it

Run the same stable house at magnitudes 4 and 9 (dimensionless) with the same seed. Confirm the target amplitude increases tenfold per whole magnitude step, measured input acceleration matches its configured target within a relative error of 1%, the standard house remains intact at magnitude 4, and its foundation stays anchored at magnitude 9 while breakable structural joints fail. Verify that weak connections also break under magnitude 9 input.

Run deliberately weak and standard-connection fixtures under identical magnitude 9 input. Check the logged demand against the capacity, watch overloaded connections become red and break, and confirm that falling pieces collide instead of disappearing. Compare scene frames during shaking to verify the grid backing moves with the grid and the forest shifts by half the ground displacement while the sky remains fixed.

Repeat the run with different rendering rates. Physics outcomes and final scores should remain unchanged in the same browser and build. Pause simulation time when the tab is hidden instead of performing a large catch-up step on return.

**Complete when:** all difficulty settings work, stress colors follow calculated demands, broken joints alter the structure, and replay is repeatable.

## Stage F: Evaluate the house, figure, and score

### What will be done

- Give the grey stick figure separate head, torso, arm, leg, and foot bodies connected by limited revolute joints, with ordinary supporting foot contact.
- Record harmful impact and crushing events while the simulation runs. Keep survival separate from whether the house passes.
- Evaluate the final house using the proposed rules below and show the specific reasons for a failed result.
- Calculate the score from intact members, eligible finishes, construction cost, and selected magnitude. Preserve the original house cost after pieces break.
- Show a results panel over the final scene. Use green text for a house pass and red text for a house failure, with explicit text labels as well as color. Show the figure's survival separately.
- Include the score breakdown, intact and failed member counts, finish count, cost in USD, and magnitude with its dimensionless label.
- Add **Edit House** and **Test Again**. Editing restores the original design; testing again creates a fresh simulation without duplicated bodies, old damage, or accumulated score.

### Proposed house and survival rules

The house passes when all of these are true at the end of the run:

- At least 70% of the original structural members remain intact and connected to an anchored foundation through surviving joints.
- A floor still supports the figure, and an overhead structural shelter remains above its position with a load path to the foundation. A loose decorative roof does not satisfy this condition.
- The primary supported structure has remained settled for the final 2 s, using a speed threshold of 0.1 ft/s and an angular-speed threshold of 5 deg/s.

The articulated figure survives when it has not received a fatal game impact or crushing event and has remained within the playable scene. Proposed initial game rules are a head/torso impact impulse of at least 20 lbf·s with closing speed of at least 3 ft/s, or sustained opposing crushing contacts for at least 0.5 s. Ordinary supporting floor contact does not count. Report whether the figure survived and, if not, the cause. These are gameplay thresholds to calibrate against the reference scenes.

Check geometric shelter coverage as well as connectivity: a beam can stay attached but rotate out of the protective position. A failed house can still leave the figure alive, and a standing house can fail to protect its occupant.

### Proposed scoring rule

Convert each term into points, then apply the selected magnitude as a dimensionless difficulty multiplier:

`score = (member points + finish points - cost penalty points) × magnitude`

- Award 10 points per intact structural member. An original member with a failed required end connection is failed; internal physics fragments cannot earn points.
- Award 5 points per eligible attached finish remaining on an intact host. Prevent overlapping duplicate finishes from earning additional points. A structural roof and its separate roof finish have separate identities; the same object cannot earn both awards.
- Subtract 1 point per 100 USD of original construction cost.
- Round the final score to the nearest whole point and label it in points. Allow negative scores and show how they arose.

Example: 10 intact structural members, 4 eligible finishes, a house cost of 2,000 USD, and magnitude 6 (dimensionless) produce 100 member points, 20 finish points, and a cost penalty of 20 points. The final score is **600 points**. Raising only the cost to 3,000 USD lowers the score to **540 points**. Losing 2 structural members from the original example, while the eligible finish count remains unchanged, lowers the score to **480 points**.

### How we will test it

Run a stable sheltered figure, a roof-collapse fixture with a figure below it, and a partly collapsed house with the figure clear of falling pieces. Verify the separate house and survival outcomes and their explanations. Exercise the survival thresholds directly with controlled contact events on either side of each boundary.

Check the scoring examples by hand against the results screen. Verify that breaking several joints on a member does not deduct it repeatedly. Test a costly design with a negative score. Use **Edit House**, make a repair, and test again; verify that the editor is restored and the new result comes from a fresh run.

**Complete when:** outcome rules match the fixtures, scoring matches independent arithmetic, and the full build-test-results-edit loop works.

### Implementation status

Stage F is implemented. The final report evaluates anchored/intact members, floor support, shelter coverage, and the final earthquake settling window; it displays independent house and figure outcomes, the full points calculation, and specific house failure reasons. **Test Again** builds a fresh physics simulation from the unchanged editor design.

For a browser walkthrough, load **Stable anchored**, keep magnitude 4 (dimensionless), and start the test. Expect a house pass, 6 of 6 intact structural members, no eligible finishes, and 125 points. Select **Test Again** and verify the same result; choose **Edit House** to return to the original 2,875 USD design. [Results implementation](src/results.ts)

## Stage G: Finish the presentation and everyday interactions

### What will be done

- Refine the clean menu, material previews, selected-object styling, snap indicators, grey stick figure, and readable sky/grass scene.
- Make stress colors clear against each material and pair them with the utilization legend and selected-object text.
- Add confetti to the score reveal without hiding the surviving structure or score. Respect reduced-motion preferences for confetti and extra camera effects while preserving the underlying simulation.
- Add concise placement guidance, clear keyboard focus, keyboard movement/deletion of selected objects, and a text list of placed objects.
- Check narrower browser windows, display scaling, and long material names. Avoid clipped prices, unlabeled values, or controls that cover the construction area.
- Prevent repeated **Start Test** clicks from creating overlapping runs. Make simulation errors recoverable through the intact editor design.

### How we will test it

Build a house using the on-screen instructions without developer assistance. Use keyboard controls to select and edit a piece, then run a test and read the results. Repeat with reduced motion enabled and at a narrower window size. Confirm that the menu hides during the test, confetti appears with the result, and the final structure remains visible.

**Complete when:** the normal game loop is understandable, controls remain usable, and both visual feedback and text communicate the outcome.

### Implementation status

Stage G is implemented. The editor includes keyboard guidance and shortcuts, focus styling, a text object list, resilient narrow-window layouts, a skip link to the workspace, an immediate overlap guard for test runs, and reduced-motion handling that suppresses pass confetti while preserving the result and final structure.

## Stage H: Run the full validation set and prepare handoff

### What will be done

- Run all approved specification cases, calculation checks, browser workflows, TypeScript checks, and the production build.
- Smoke-test the production preview in Chrome, Edge, and Firefox on the available desktop test environment.
- Profile an initial reference scene containing 100 structural members and 50 finish objects at magnitude 9 (dimensionless). Target at least 30 rendered frames/s on the agreed test computer while preserving the fixed physics step. Record the computer/browser used and the measured result.
- If performance misses the target, reduce unnecessary rendering and contact work first. Introduce a worker only if profiling shows it is needed; preserve deterministic simulation and input handling.
- Document setup, running locally, controls, material assumptions, scoring, validation commands, and the observed scene-size limits.
- Prepare the static production build for review. Select a hosting destination only if deployment is requested later.

### Implementation status

Stage H handoff documentation is in `README.md`. The Stage A catalog, reference-design, and scoring validation passed on 2026-12-07. Full automated and browser validation, cross-browser smoke tests, and the documented performance measurement remain pending because Node.js/npm and desktop browsers were unavailable in the handoff environment. Stage H is not complete until those checks are run on the agreed test computer.

### How we will test it

Use a clean checkout, install the locked dependencies, and follow the setup instructions. Run the automated checks and open the production preview. Complete a fresh build-test-results-edit cycle with both a passing and failing reference house.

**Complete when:** the validation register passes, the production build runs, known limits are documented, and the repository instructions reproduce the tested application.

## Validation register

The material library contains the current validation cases, including the Stage A checks. Rerun every executable case after each change. Cases that depend on unfinished stages remain pending with their prerequisites. [Validation cases](material_library.md#validation-cases)

| Case | Test and expected result | First available |
| --- | --- | --- |
| Units and conversions | Every visible quantity has a unit or quantity label. Conversion round trips preserve length, weight/mass, force, moment, density, and impulse within a relative error of 0.1%. | Stage B, expanded in Stage D |
| Placement | A foundation snaps to the ground; valid endpoints connect; crossings without joints remain unconnected; invalid overlap and underground placement are rejected. | Stage C |
| Catalog and cost | Changing materials updates weight/properties and cost consistently. Placement adds the correct charge; deleting an object removes its charge exactly once. | Stage C |
| Start validation | Empty scenes, missing or unsupported figures, invalid geometry, and unanchored structural pieces cannot begin a scored test; the stable reference house can. | Stage C |
| Gravity equilibrium | The 100 lbf fixture develops a summed vertical support reaction of 100 lbf within a relative error of 5%. | Stage D |
| Force and moment | The 100 lbf end load at a span of 10 ft produces support shear of 100 lbf and moment of 1,000 lbf·ft, each within a relative error of 5%. | Stage D |
| Failure threshold | A shear demand of 90 lbf against capacity of 100 lbf remains intact; demands of 100 lbf and 110 lbf fail after the prescribed continuous exposure duration. Shorter overloads and timer resets are checked separately. | Stage D evaluator; Stage E integration |
| Gravity stability | A stable anchored reference house settles without spontaneous growing motion; the unsupported structural fixture fails under its own weight with a clear reason. | Stage D |
| Earthquake input | Each allowed magnitude uses the configured waveform. Target amplitude is tenfold per magnitude step, measured peak acceleration matches the target within a relative error of 1%, and input is applied only once. | Stage E |
| Damage and animation | Utilization drives the legend and red stress tint. The stable foundation remains anchored at magnitude 9 (dimensionless), breakable structural joints fail, fragments collide, and the stable reference remains intact at magnitude 4 (dimensionless). | Stage E |
| Repeatability | Repeating the same house, seed, and difficulty in the same browser/build produces the same break events and score. Rendering-rate changes and hidden-tab pauses do not change the outcome. | Stage E |
| House result | Stable, connected shelter passes. Insufficient intact structure, lost shelter, or continuing structural motion fails with a specific explanation. Test immediately below, at, and above the percentage/speed boundaries. | Stage F |
| Figure result | Verify independent limb movement, safe protected floor support, configured fatal impact/crushing boundaries, and a final report with survival or death and the cause. House and figure outcomes are independent. | Stage F |
| Scoring | The examples produce 600 points, 540 points, and 480 points. Failed joints/fragments do not double-count members; finishes need eligible hosts; original cost persists after collapse. | Stage F |
| Full game loop | The menu hides during simulation. The final structure, score, colored house result, figure outcome, and confetti appear. Edit and retry restore clean state. | Stage F, polished in Stage G |
| Presentation and performance | Keyboard access, reduced motion, resizing, production preview, browser smoke tests, and the documented performance scene meet their stage criteria. | Stage G and Stage H |

Numerical tests compare against hand-derived loads and explicit game rules, not just stored output from the implementation. Browser tests verify visible behavior and the underlying result data where appropriate. A change to game tuning must also update its documented expectations.

## Working process for each implementation stage

- Pull before starting and read the current `spec.md` and `AGENTS.md`.
- Implement the stage in reviewable increments and preserve unrelated user work.
- Run applicable checks and rerun all executable validation cases in `material_library.md` after each change. Explain pending cases and numerical failures explicitly.
- Provide a local walkthrough using the stage's test instructions, including what we expect to observe and how to tell whether it passed.
- Add the prompt-history entry to the contributor's file (`Prompts-CA.md`, `Prompts-LS.md`, or `Prompts-DB.md`) using the name from `git config user.name`, including the request, changes, validation, and outcome.
- Commit and push each change that passes validation. Report the current stage, passed checks, and any unresolved issues before starting dependent work.
