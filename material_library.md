# Material library

Game rules and materials for Super epic mega ultra house construction natural disaster survival game.

The scene and simulation are two-dimensional.

The score adds points for intact members and eligible finishes, subtracts a points penalty based on the original construction cost, then multiplies the result by earthquake magnitude.

## Game catalog and units

The desktop browser is the first target. The editable house stays in memory between tests. The catalog defines the available part/material combinations, game prices, dimensions, weight inputs, colors, snap points, and connection presets. The rules file holds the tuning values. [Catalog](game-data/catalog.json), [Rules](game-data/rules.json)

Show units on every displayed quantity. Use ft or in for length, ft² for area, lbf for weight and force, lbf/ft³ for weight density, lbf·ft for moment, psi for stress, s for time, ft/s for speed, deg/s for angular speed, ft/s² for acceleration, lbf·s for impulse, Hz for frequency, and USD for cost. Label scores in points, item totals by what is counted, and magnitudes and ratios as dimensionless or as percentages when appropriate. Use a single conversion boundary for the physics engine. Mass in slugs is weight in lbf divided by game gravity of 32.174 ft/s². Screen pixels are rendering coordinates.

| Part | Material | Size | Modeled weight (lbf) | Price (USD per placement) |
| --- | --- | --- | ---: | ---: |
| Foundation | Reinforced concrete | 156 in wide × 12 in high × 96 in deep | 15,600.00 | 900 |
| Floor | Lumber and plywood | 156 in wide × 8 in high × 96 in deep | 474.53 | 460 |
| Floor | Reinforced concrete | 156 in wide × 6 in high × 96 in deep | 7,800.00 | 760 |
| Floor | High-strength reinforced concrete | 156 in wide × 8 in high × 96 in deep | 10,400.00 | 980 |
| Wall | Dimensioned lumber | 3.5 in thick × 96 in high × 96 in deep | 89.64 | 280 |
| Wall | Reinforced concrete | 6 in thick × 96 in high × 96 in deep | 4,800.00 | 580 |
| Wall | Brick masonry | 8 in thick × 96 in high × 96 in deep | 5,120.00 | 640 |
| Wall | Structural steel | 4 in thick × 96 in high × 96 in deep | 10,453.33 | 920 |
| Ceiling | Dimensioned lumber | 156 in wide × 5.5 in high × 96 in deep | 182.47 | 315 |
| Ceiling | High-strength reinforced concrete | 156 in wide × 8 in high × 96 in deep | 10,400.00 | 980 |
| Gable roof | Dimensioned lumber | 144 in between eaves × 48 in rise × 96 in deep | 370.87 | 640 |
| Window | Glass | 36 in wide × 36 in high | 45.00 | 130 |
| Door | Wood | 36 in wide × 80 in high | 70.00 | 190 |
| Roof finish | Asphalt shingles | Both slopes of one roof, about 115.38 ft² on the standard host | 288.44 | 245 |

Use 35 lbf/ft³ for softwood, 36 lbf/ft³ for plywood, and 150 lbf/ft³ for reinforced concrete. Concrete uses the full assembly volume. Lumber uses stock cross-section times length and count, plus plywood volume where present. Nominal 2 in × 4 in uses actual 1.5 in × 3.5 in, nominal 2 in × 6 in uses actual 1.5 in × 5.5 in, and nominal 2 in × 8 in uses actual 1.5 in × 7.25 in. These actual dimensions follow the dressed dry sizes. [NIST softwood lumber standard](https://www.nist.gov/system/files/documents/2024/12/11/PS%2020-25%20Final.pdf#page=15)

For example, the lumber wall has 7 studs at 93 in and 2 plates at 96 in. Its solid volume is `(7 × 93 in + 2 × 96 in) × 1.5 in × 3.5 in`, about 2.561 ft³. At 35 lbf/ft³ it weighs 89.64 lbf. The gable uses 14 rafters at about 86.53 in and 7 ties at 144 in. Shingles use 2.5 lbf/ft² over the two sloped faces. These weights, prices, and connection presets are educational game settings. Spending is tracked as a score penalty with no hard cap.

### Placement, joints, and identities

- Build in a side view with `x` horizontal and `y` up. The level ground is at `y = 0 in`. Start with a 12 in grid and let valid sockets snap to their exact coordinates when a connection falls between grid lines. The initial playable bounds are `x = −12 ft` through `36 ft` and `y = −8 ft` through `36 ft`. Catalog depth is a weight and finish-sizing input for the two-dimensional model.
- Ground serves the foundation's bottom-center anchor at its horizontal position. Floors, ceilings, and roofs connect along their underside to every level wall head within their span. They need at least two anchored wall bearings when supported by walls. Floors can also use both foundation sockets, and roofs can use both ceiling sockets. Foundation, floor, and ceiling tops support wall bases at each grid position. When walls sit on the anchored foundation, the slab can support the figure as the ground floor. Each bearing point accepts one joint. A visible crossing creates a connection only when compatible bearing points are explicitly joined.
- A placed structural assembly has one stable ID, one rigid body with as many colliders as its shape requires, and one price. The gable has both slopes and its tie in one body. Its lumber pieces and any later physics fragments inherit the original identity for tracking. The ground is static during Stage D gravity settling and will be kinematic when earthquake input is added; it has no score or price. The figure uses its own collision body and has no construction charge or score award.
- Finishes have individual placement IDs and prices. Their weight rides on the host body and their identity stays attached to it. Windows and doors mount within the wall face using distance along its depth and height above its base. The editor presents them as visible wall overlays. They count as finishes and leave the framing intact. A roof finish covers both slopes and one such finish fits per roof. Reject overlapping wall finishes on the same host.
- Require finite geometry, a load path to a ground anchor for each assembly, and a figure on a floor inside the house before a scored run. A wall owns its base joint. Ceilings, floors, and roofs own the joints along their underside. A failed required connection counts once against its original assembly. An intact member can lose anchored status when its supporting path fails.
- For each compatible interface, use the catalog preset for the seated material. The two weak presets are overrides for diagnostic reference designs. The weak wall-base shear capacity accommodates the ragdoll's gravity-settling contacts while staying below the standard connection capacity. Project each reaction force into the seated member's local axial and shear axes and use absolute force and moment demands. Utilization is the largest of axial demand divided by capacity, shear demand divided by capacity, and moment demand divided by capacity. Reaching a ratio of 1.0 (dimensionless) continuously for 0.05 s breaks the joint. Reset exposure below capacity. Use the maximum utilization of a member's incident joints for stress color and label the legend `Connection utilization (%)`.

#### Gravity physics and unit conversion

The physics adapter uses Planck.js 1.4.2 in SI units. Keep catalog and editor values in customary units; convert inches to metres, lbf to newtons, lbf·ft to N·m, and weight to mass at the adapter boundary. Mass is weight divided by 32.174 ft/s² to get slugs, then converted to kilograms. See [Planck.js unit conventions](https://piqnt.dev/planck.js/docs/api-conventions/units.html).

Use one dynamic body and a convex side-view collider per structural assembly. Derive its density from catalog weight and side-view area; add each finish's weight to its host body. Connect the foundation and members with weld joints at their explicit bearing coordinates. The catalog's connection frequencies and damping ratios configure the joints; axial, shear, and moment capacities remain educational game settings, not certified design values.

Run gravity at a fixed 1/120 s step with 16 velocity iterations and 8 position iterations for the initial 3 s settling period. Treat non-finite state or joint-anchor drift above 12 in as a physics error. Report gravity support reaction and maximum connection utilization before earthquake input is added. These solver settings and the joint-drift limit are simulation guards, not material properties.

The editor accepts detached draft assemblies above ground when their outlines fit the grid and clear other assemblies. Use the bottom center of wide parts and the base of walls as placement handles. The gable reserves its triangular outline. Walls can turn between 0° and 90° around their base. Upright walls can connect and horizontal walls remain draft parts. Doors sit at the base of their wall face. The figure fits between connected walls under a supported ceiling, roof, or upper floor.

Click a placed assembly and drag its resize arrows. Side arrows snap the moving bearing to a vertical grid line and keep the opposite bearing fixed. The top arrow snaps the slab top, upright wall head, or roof peak to a horizontal grid line. A rotated wall's head snaps horizontally. The 1 ft grid is measured in world coordinates, so walls on a floor with an off-grid top can still line up at the same head elevation. Arrow keys on a focused handle move it to the next line.

Hollow circles mark grid positions along foundation tops, both faces of floors, and roof undersides. Wall bases snap horizontally to those positions and vertically to the actual top face. Green circles mark connected joints. Interior connections record their distance along the bearing face and stay attached while that point remains on the face. Foundation thickness changes carry the supported assembly vertically. When resizing moves a bearing away from its mate, the editor flags the disconnected part until the bearings align. The editor recomputes weight from the resized material quantities. Each assembly’s price scales with its modeled weight, and roof shingles scale with the actual roof area.

### Earthquake input

Use a fixed time step of 1/120 s, a 3 s gravity settling period, 12 s of horizontal shaking, and 5 s of settling after shaking. Collapse during initial settling yields a self-weight failure. Numerical errors stop the test and preserve the editable house. Keep the physics step independent of rendering. Use a fixed seed of 270 (seed ID) for the waveform phases and repeat the same waveform shape at every difficulty. Start with displacement components of 0.8 Hz, 1.6 Hz, and 2.4 Hz and relative amplitudes of 1, 0.35, and 0.15 (dimensionless). Multiply the sum by a sine envelope raised to the power of 4 (dimensionless) over one half-cycle. Scale the displacement, velocity, and acceleration consistently to reach the configured peak. Use one input through the kinematic ground body. Default to magnitude 4 (dimensionless).

The ground remains static during gravity settling. Its foundation anchor is permanent and cannot break; for shaking, switch the ground to kinematic and drive it with the fixed-step velocity derived from the seeded displacement waveform so the foundation stays fixed to the moving ground. Do not add a second inertial-force input. Normalize the sampled waveform to the table's peak ground acceleration. The fixed-step solver continues for the 5 s post-shaking settling period with ground velocity at zero.

During shaking, the translucent grid backing translates with the grid lines and ground. Move the forest hills and trees horizontally at half the ground displacement for parallax, repeating the background as needed to keep it visible; keep the sky as the distant stationary reference.

At each physics step, calculate connection utilization from the reactions. Except for the permanent ground anchor, a connection at or above 100% utilization for 0.05 s continuously breaks after that step; a below-capacity step resets its exposure. During shaking, a non-ground joint that drifts more than 12 in also breaks immediately rather than stopping the earthquake simulation. Remove only the failed weld joint, retain all dynamic bodies so detached pieces can collide and fall, and preserve the original member ID on each failure. Count a member once even if multiple connections fail. Tint each member toward red according to its highest connected utilization and mark a broken connection with a red cross. Show the `Connection utilization (%)` legend during the simulation and retain the final damaged structure for review. The editor is hidden while the earthquake is running.

For this game, increase the target peak motion amplitude tenfold per whole magnitude step, starting at magnitude 4 (dimensionless) with 1.6 ft/s². This gives 16 ft/s² at magnitude 5, 160 ft/s² at magnitude 6, 1,600 ft/s² at magnitude 7, 16,000 ft/s² at magnitude 8, and 160,000 ft/s² at magnitude 9. This intentionally aggressive game mapping reflects a logarithmic amplitude scale, but is not a prediction of real local ground acceleration; actual shaking depends on distance and site conditions.

| Earthquake difficulty (magnitude, dimensionless) | Target peak ground acceleration (ft/s²) |
| ---: | ---: |
| 4 | 1.6 |
| 5 | 16 |
| 6 | 160 |
| 7 | 1,600 |
| 8 | 16,000 |
| 9 | 160,000 |

[USGS magnitude and shaking intensity](https://www.usgs.gov/programs/earthquake-hazards/earthquake-magnitude-energy-release-and-shaking-intensity)

### House and figure outcomes

The house passes if all of the following hold at the end of the run.

- At least 70% of the original structural assemblies are intact and still connected to an anchored foundation through surviving joints.
- An intact anchored floor supports the figure, and an intact anchored ceiling or structural roof geometrically covers the figure from above. Check coverage using the shelter's final position and orientation.
- The intact, anchored structure stays at or below 0.1 ft/s of speed and 5 deg/s of angular speed throughout the final 2 s. Report the reasons for failure if any requirement is missed.

The figure is a grey articulated ragdoll with a 66 in height, an 18 in collision width, a 36 in tall head/torso region measured down from its top, and a weight of 150 lbf. Its head, torso, arms, legs, and feet are separate physics bodies joined by limited revolute joints, so each limb can move during the simulation. The segment weights sum to the configured figure weight; foot contacts transfer its weight to the supporting floor. The figure survives if it stays within the playable scene and avoids both fatal events. A head/torso impact is fatal at an impulse of at least 20 lbf·s and closing speed of at least 3 ft/s on the same impact. Opposing crushing contacts on the figure are fatal if they persist for at least 0.5 s. Ordinary foot support is safe. Report house and figure outcomes independently, including an explicit survived/died result and a cause for death.

### Score

Award 10 points per intact structural assembly and 5 points per eligible finish still on an intact host. Use the original house cost for a penalty of 1 point per 100 USD. Keep fractions through the calculation, multiply the net points by the selected dimensionless magnitude, and round to the nearest whole point with exact halves away from zero. Allow negative scores. Each original assembly and eligible finish earns its award once. Show the member count, failed count, finish count, original cost, magnitude, and score breakdown.

| Intact members (count) | Eligible finishes (count) | Original cost (USD) | Magnitude (dimensionless) | Expected score (points) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 4 | 2,000 | 6 | 600 |
| 10 | 4 | 3,000 | 6 | 540 |
| 8 | 4 | 2,000 | 6 | 480 |
| 0 | 0 | 137.50 | 4 | −6 |

The first row earns 100 member points and 20 finish points, deducts 20 points, and multiplies the resulting 100 points by magnitude 6 (dimensionless) to get 600 points.

## Reference designs

This side-view sketch shows the standard load path. The two wall support lines sit 144 in apart. The roof eaves sit at 121.5 in above ground with a ceiling and 116 in above ground without it. The grey figure's feet sit at `x = 72 in` and `y = 20 in` in the anchored designs. The data lists each object's origin, joints, and figure placement. [Reference data](game-data/reference-designs.json)

```text
                   /\      roof
                  /__\     eaves above the walls
                  ====     ceiling, omitted in the vulnerable design
                  |  |
              wall|  |wall
                  |o |     figure on floor
                  ====     floor
                  ####     foundation
    ground --------+--------
                   ground anchor
```

| Design | Members (count) | Finishes (count) | Anchored members (count) | Cost (USD) | Assembly weight (lbf) | Start eligible |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Stable anchored | 6 | 0 | 6 | 2,875 | 16,807.17 | Yes |
| Weak connections | 6 | 0 | 6 | 2,875 | 16,807.17 | Yes |
| Unsupported | 6 | 0 | 0 | 2,875 | 16,807.17 | No |
| Decorated | 6 | 3 | 6 | 3,440 | 17,210.61 | Yes |
| Vulnerable roof | 5 | 0 | 5 | 2,560 | 16,624.69 | Yes |

- **Stable anchored.** The roof loads the ceiling, the ceiling loads both walls, and the floor carries the walls and figure to the grounded foundation. Breaking an eave joint fails the roof assembly and leaves the ceiling as possible shelter. The standard-connection design should remain intact at magnitude 4 (dimensionless); at magnitude 9 (dimensionless), the ground anchor remains fixed while overloaded structural connections fail.
- **Weak connections.** The same house uses two weak wall bases. Each base supplies its wall's required connection to the floor. Losing both bases cuts the upper assembly off from its foundation even if roof and ceiling joints survive. The weak-base design should fail under the same magnitude 9 input as the standard house.
- **Unsupported.** The standard house sits 24 in above the ground with its ground joint absent. The editor blocks **Start Test**. A diagnostic gravity run should show the unsupported frame fall and report its missing anchor, even if it lands upright.
- **Decorated.** A window and door load separate walls, and the shingle layer loads the gable. Intact hosts make all three finishes eligible. A roof failure makes both the structural roof and its hosted shingle finish lose their awards. The finishes add 565 USD and about 403.44 lbf. Round the combined weight for display.
- **Vulnerable roof.** The roof rests directly on both wall heads through weak eave joints. The floor still holds the figure under the roof. Losing both eaves frees the roof and removes the only overhead shelter. Tune and verify that the moving roof reaches the figure with fatal contact at magnitude 9 (dimensionless).

## Validation cases

After every change, run the currently executable cases. From the repository root run `python scripts/validate_stage_a.py` for the Stage A cases. For a manual walkthrough, compare the catalog's lumber dimensions and wall weight to the hand calculation, trace each load path in the reference sketch and data, add each design's part prices, and check the four rows in the score table. Cases that require a later stage remain pending until that prerequisite is implemented.

Run `npm test` and `npm run test:browser` for Stage B. The browser command checks types, builds the production app, and runs the Chromium tests. Follow the plan for setup and the manual resize and zoom walkthrough. [Stage B walkthrough](plan.md#stage-b-create-the-web-shell-and-scene)

The same commands cover Stage C. The editor tests build and edit a reference-sized house by opening `index.html` directly and verify the invalid reference case through the production preview. [Stage C walkthrough](plan.md#stage-c-build-the-construction-editor-and-cost-model)

| Case | Method and expected result | First available |
| --- | --- | --- |
| Catalog definitions and units | Review offered materials, sizes, snap points, units, and presets. Recompute the listed assembly weights using the actual stock dimensions. | Stage A |
| Reference geometry and load paths | Check exact socket alignment, permitted interfaces, fixture overrides, anchoring, finish hosts, figure support, total weight, and price. Only the unsupported reference is ineligible to start. | Stage A |
| Game-rule settings and score arithmetic | Check the stored tuning values, the score examples above, and the fixture counts and cost inputs. | Stage A |
| Display units and conversions | Every displayed quantity has a unit or count label. Length, weight/mass, force, moment, density, and impulse round trips have at most 0.1% relative error. | Stage B labels, Stage D conversions |
| Scene and editor shell | The production preview and `index.html` opened from disk load the styled editor without page or console errors. The grid meets the level ground across viewport sizes and display scales. Catalog and difficulty controls update the selected values. The run flow moves through editing, preparing, simulating, and results when a test runner is supplied. | Stage B |
| Placement | Foundation snaps to ground. Compatible endpoints join. Crossings without joints stay unconnected. Reject overlap and underground placement. | Stage C |
| Resizing and wall bearings | Release resize arrows between grid lines and verify the house snaps to the grid. Check the visible snap positions and connect a floor, ceiling, and roof to five wall heads in separate designs. Place walls on the ceiling's grid positions. Verify material cost and figure placement on the resulting houses. | Stage C |
| Catalog and cost in the editor | Material changes update weight, properties, and cost. Placement and deletion add and remove each charge once. | Stage C |
| Start validation | Block an empty house, missing or unsupported figure, invalid geometry, and unanchored structure. The stable reference can start. | Stage C |
| Gravity equilibrium | Support 100 lbf without shaking. Summed vertical support reaction is within 5% of 100 lbf after settling. | Stage D |
| Force and moment | Apply a 100 lbf end load to a 10 ft horizontal cantilever with self-weight disabled. Shear is within 5% of 100 lbf and moment is within 5% of 1,000 lbf·ft. | Stage D |
| Failure threshold | With 100 lbf shear capacity and other demands zero, 90 lbf stays intact. Both 100 lbf and 110 lbf fail after 0.05 s of continuous exposure. Check shorter exposure and timer reset. | Stage D evaluator, Stage E simulation |
| Gravity stability | The stable anchored house settles without growing motion or detached joints. The unsupported diagnostic loses its initial elevation under its own weight and reports the missing ground support. | Stage D |
| Earthquake input | For each magnitude, measured ground acceleration is within 1% of its target. Verify the foundation remains fixed to the moving ground, the translucent grid backing and grid lines move together, and the forest parallax is half the ground displacement. | Stage E |
| Joint failure | A connection at 90% capacity remains intact. Connections at 100% and 110% fail after 0.05 s of uninterrupted overload; a below-capacity step resets the exposure. The foundation stays fixed to the moving ground even above anchor capacity. During shaking, non-ground joints beyond 12 in drift fail instead of stopping the run. Broken welds leave visible red crosses, detached pieces remain physical, and failures retain their original member IDs. | Stage E |
| Stress and animation | Member tint follows its highest connection utilization, and the visible `Connection utilization (%)` legend remains available through results. The foundation remains anchored while overloaded structural joints fail at magnitude 9 (dimensionless); the stable reference remains intact at magnitude 4 (dimensionless). | Stage E |
| Repeatability and visibility | Repeating a house, seed, and magnitude reproduces its break events and final physics state. Fixed-step results do not depend on rendering cadence, and hidden-tab time does not advance or trigger catch-up steps after return. | Stage E |
| House result | The stable reference passes at magnitude 4 (dimensionless). Insufficient intact/anchored structure, unsupported figure, uncovered figure, and motion above either final-window limit fail with specific reasons. | Stage F |
| Figure result | Verify the figure has independent moving limbs, protected floor support is safe, fatal impacts and sustained opposing crushing are detected at their documented thresholds, and the final report names survival or death and the cause. | Stage F |
| Scoring during gameplay | All four documented examples match the results screen, including the negative score and half-away-from-zero rounding. Broken members count once; finishes require intact hosts; original cost persists after damage. | Stage F |
| Full game loop | Menu hides during shaking. Final structure, score breakdown, colored house result, independent figure outcome, and pass confetti are visible. Edit restores the original design; Test Again reproduces the same result without old physics damage. | Stage F |
| Presentation and performance | Check keyboard access, reduced motion, resize and zoom, production preview in Chrome, Edge, and Firefox, and at least 30 rendered frames/s for 100 structural members and 50 finishes at magnitude 9 (dimensionless) on the test computer. | Stage G and Stage H |
