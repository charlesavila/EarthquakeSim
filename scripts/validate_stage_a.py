"""Check Stage A data without running a browser or physics engine."""

import json
from decimal import Decimal, ROUND_HALF_UP
from itertools import combinations
from math import hypot, isclose, isfinite
from pathlib import Path


DATA_DIR = Path(__file__).resolve().parents[1] / "game-data"
INCHES_PER_FOOT = 12


def read_data(filename):
    return json.loads((DATA_DIR / filename).read_text(encoding="utf-8"))


def slope_length_in(geometry):
    return hypot(geometry["widthIn"] / 2, geometry["riseIn"])


def part_weight_lbf(part, catalog, host=None):
    weight = part["weight"]
    geometry = part["geometry"]
    density = catalog["weightDensityLbfPerFt3"]
    if "fixedLbf" in weight:
        return weight["fixedLbf"]
    if "hostSurfaceLbfPerFt2" in weight:
        roof = host["geometry"]
        surface_ft2 = 2 * slope_length_in(roof) * roof["depthIn"] / INCHES_PER_FOOT**2
        return surface_ft2 * weight["hostSurfaceLbfPerFt2"]
    if "solidMaterial" in weight:
        volume_in3 = geometry["widthIn"] * geometry["heightIn"] * geometry["depthIn"]
        return volume_in3 / INCHES_PER_FOOT**3 * density[weight["solidMaterial"]]

    framing_in3 = 0
    for group in weight["framing"]:
        actual_thickness, actual_depth = catalog["lumberStock"][group["stock"]]["actualIn"]
        length = slope_length_in(geometry) if group.get("lengthFrom") == "slope" else group["lengthIn"]
        framing_in3 += group["count"] * length * actual_thickness * actual_depth
    plywood_in3 = geometry["widthIn"] * geometry["depthIn"] * weight.get("plywoodThicknessIn", 0)
    return (framing_in3 * density["softwood"] + plywood_in3 * density["plywood"]) / INCHES_PER_FOOT**3


def validate_catalog(catalog, rules):
    expected_weight_and_price = {
        "concrete-foundation": (15600, 900),
        "lumber-floor": (474.53, 460),
        "concrete-floor": (7800, 760),
        "high-strength-floor": (10400, 980),
        "lumber-wall": (89.64, 280),
        "concrete-wall": (4800, 580),
        "brick-masonry-wall": (5120.00, 640),
        "structural-steel-wall": (10453.33, 920),
        "lumber-ceiling": (182.47, 315),
        "high-strength-concrete-ceiling": (10400, 980),
        "lumber-gable-roof": (370.87, 640),
        "glass-window": (45, 130),
        "wood-door": (70, 190),
        "asphalt-roof-finish": (288.44, 245),
    }
    assert rules["units"].items() >= {
        "length": "ft or in", "weight": "lbf", "mass": "slug", "force": "lbf",
        "moment": "lbf·ft", "stress": "psi", "time": "s", "acceleration": "ft/s²",
        "impulse": "lbf·s", "cost": "USD", "score": "points", "magnitude": "dimensionless",
    }.items()
    stock = catalog["lumberStock"]
    assert stock["two-by-four"] == {"nominalIn": [2, 4], "actualIn": [1.5, 3.5]}
    assert stock["two-by-six"] == {"nominalIn": [2, 6], "actualIn": [1.5, 5.5]}
    assert stock["two-by-eight"] == {"nominalIn": [2, 8], "actualIn": [1.5, 7.25]}
    assert catalog["parts"].keys() == expected_weight_and_price.keys()
    for part_id, part in catalog["parts"].items():
        expected_weight, expected_price = expected_weight_and_price[part_id]
        assert part["priceUsdPerPlacement"] == expected_price, part_id
        actual = part_weight_lbf(part, catalog, catalog["parts"]["lumber-gable-roof"])
        assert isclose(actual, expected_weight, abs_tol=0.005), (part_id, actual)
    presets = catalog["connectionPresets"]
    for preset in presets.values():
        assert all(preset[key] > 0 for key in ("axialLbf", "shearLbf", "momentLbfFt"))
        assert preset["frequencyHz"] >= 0 and 0 <= preset["dampingRatio"] <= 1
    for interface in catalog["connectionInterfaces"]:
        materials = {part["material"] for part in catalog["parts"].values() if part["category"] == interface["to"]}
        assert interface["presetForSeatedMaterial"].keys() == materials, interface
        for preset in interface["presetForSeatedMaterial"].values():
            assert preset in presets, preset
            if "referenceOverride" in interface:
                weaker = presets[interface["referenceOverride"]]
                assert all(weaker[key] < presets[preset][key] for key in ("axialLbf", "shearLbf", "momentLbfFt"))
    print(f"Catalog and units passed for {len(expected_weight_and_price)} part/material combinations.")


def point_at(placement, local_point):
    return tuple(origin + offset for origin, offset in zip(placement["originIn"], local_point))


def validate_joints(design, parts, interfaces, ground_y_in):
    members = design["members"]
    occupied_seats = set()
    occupied_supports = set()
    dependents = {member: set() for member in ["ground", *members]}
    for joint in design["joints"]:
        seat = tuple(joint["seat"])
        support = tuple(joint["support"])
        seated, seat_socket = seat
        seated_point = point_at(members[seated], parts[seated]["seats"][seat_socket])
        supporting = support[0]
        if support == ("ground",):
            supporting_category = "ground"
            assert seated_point[1] == ground_y_in, joint
        else:
            supporting_category = parts[supporting]["category"]
            supporting_point = point_at(members[supporting], parts[supporting]["supports"][support[1]])
            assert seated_point == supporting_point, joint
            assert support not in occupied_supports, joint
            occupied_supports.add(support)
        interface = interfaces[supporting_category, parts[seated]["category"]]
        assert parts[seated]["material"] in interface["presetForSeatedMaterial"], joint
        if "preset" in joint:
            assert joint["preset"] == interface["referenceOverride"], joint
        assert seat not in occupied_seats, joint
        occupied_seats.add(seat)
        dependents[supporting].add(seated)

    reachable = {"ground"}
    pending = ["ground"]
    while pending:
        for member in dependents[pending.pop()] - reachable:
            reachable.add(member)
            pending.append(member)
    all_seated = all((member, socket) in occupied_seats for member, part in parts.items() for socket in part["seats"])
    return len(reachable) - 1, all_seated


def validate_finishes(design, parts, catalog):
    prices = []
    weights = []
    wall_footprints = {}
    finished_roofs = set()
    for finish_id, finish in design["finishes"].items():
        part = catalog["parts"][finish["part"]]
        host_id = finish["host"]
        host = parts[host_id]
        assert part["hostCategory"] == host["category"], finish_id
        if host["category"] == "wall":
            u, y = finish["wallFaceOriginIn"]
            right = u + part["geometry"]["widthIn"]
            top = y + part["geometry"]["heightIn"]
            assert 0 <= u < right <= host["geometry"]["depthIn"], finish_id
            assert 0 <= y < top <= host["geometry"]["heightIn"], finish_id
            wall_footprints.setdefault(host_id, []).append((u, y, right, top))
        else:
            assert host_id not in finished_roofs, finish_id
            finished_roofs.add(host_id)
        prices.append(part["priceUsdPerPlacement"])
        weights.append(part_weight_lbf(part, catalog, host))
    for footprints in wall_footprints.values():
        for first, second in combinations(footprints, 2):
            assert max(first[0], second[0]) >= min(first[2], second[2]) or max(first[1], second[1]) >= min(first[3], second[3])
    return sum(prices), sum(weights)


def validate_reference(name, design, catalog, rules, interfaces):
    members = design["members"]
    parts = {member: catalog["parts"][placement["part"]] for member, placement in members.items()}
    editor = rules["editor"]
    for member, placement in members.items():
        x, y = placement["originIn"]
        assert isfinite(x) and isfinite(y) and y >= editor["groundYIn"], (name, member)
    assert members.keys().isdisjoint(design["finishes"]), name
    earthquake = rules["earthquake"]
    assert earthquake["minimumMagnitude"] <= design["magnitude"] <= earthquake["maximumMagnitude"], name
    anchored, all_seated = validate_joints(design, parts, interfaces, editor["groundYIn"])
    finish_cost, finish_weight = validate_finishes(design, parts, catalog)

    figure = design["figure"]
    floor_id = figure["floor"]
    floor = parts[floor_id]
    assert floor["category"] == "floor", name
    foot_x, foot_y = figure["feetIn"]
    left_x, floor_y = point_at(members[floor_id], floor["supports"]["left-top"])
    right_x, _ = point_at(members[floor_id], floor["supports"]["right-top"])
    half_width = rules["figure"]["collisionWidthIn"] / 2
    assert left_x <= foot_x - half_width and foot_x + half_width <= right_x and foot_y == floor_y, name
    figure_top = foot_y + rules["figure"]["heightIn"]
    wall_positions = {
        point_at(members[member], part["seats"]["base"])
        for member, part in parts.items() if part["category"] == "wall"
        and point_at(members[member], part["supports"]["head"])[1] >= figure_top
    }
    assert {(left_x, foot_y), (right_x, foot_y)} <= wall_positions, name
    assert any(
        part["category"] in ("ceiling", "roof") and y >= figure_top
        and x <= foot_x - half_width and foot_x + half_width <= x + part["geometry"]["widthIn"]
        for member, part in parts.items() for x, y in [members[member]["originIn"]]
    ), name

    cost = finish_cost + sum(part["priceUsdPerPlacement"] for part in parts.values())
    weight = finish_weight + sum(part_weight_lbf(part, catalog) for part in parts.values())
    actual = {
        "memberCount": len(members), "finishCount": len(design["finishes"]),
        "anchoredMemberCount": anchored, "costUsd": cost, "assemblyWeightLbf": round(weight, 2),
        "canStart": bool(members) and anchored == len(members) and all_seated,
    }
    assert actual == design["expected"], (name, actual, design["expected"])
    print(f"{name} has {len(members)} members, {anchored} anchored members, {len(design['finishes'])} finishes, "
          f"a cost of {cost:,} USD, and {weight:,.2f} lbf of assembly weight. "
          f"It {'can' if actual['canStart'] else 'cannot'} start.")


def validate_fixture_variants(designs):
    stable = designs["stable-anchored"]
    weak = designs["weak-connections"]
    assert stable["members"] == weak["members"] and stable["figure"] == weak["figure"]
    assert stable["magnitude"] == weak["magnitude"] == 9
    weak_joints = [joint for joint in weak["joints"] if joint.get("preset") == "weak-wall-base"]
    assert {tuple(joint["seat"]) for joint in weak_joints} == {("left-wall", "base"), ("right-wall", "base")}
    decorated = designs["decorated"]
    assert decorated["members"] == stable["members"] and decorated["joints"] == stable["joints"]
    assert {item["part"] for item in decorated["finishes"].values()} == {
        "wood-door", "glass-window", "asphalt-roof-finish",
    }
    vulnerable = designs["vulnerable-roof"]
    assert vulnerable["members"].keys() == stable["members"].keys() - {"ceiling"}
    roof_joints = [joint for joint in vulnerable["joints"] if joint["seat"][0] == "roof"]
    assert {tuple(joint["support"]) for joint in roof_joints} == {("left-wall", "head"), ("right-wall", "head")}
    assert all(joint["preset"] == "weak-roof-tie" for joint in roof_joints)


def validate_rules_and_scores(rules, examples):
    earthquake = rules["earthquake"]
    assert earthquake["minimumMagnitude"] == earthquake["referenceMagnitude"] == earthquake["defaultMagnitude"] == 4
    assert earthquake["maximumMagnitude"] == 9
    assert earthquake["referencePeakGroundAccelerationFtPerS2"] == 1.6
    assert earthquake["amplitudeMultiplierPerMagnitude"] == 10
    for magnitude in range(earthquake["minimumMagnitude"], earthquake["maximumMagnitude"] + 1):
        target = earthquake["referencePeakGroundAccelerationFtPerS2"] * (
            earthquake["amplitudeMultiplierPerMagnitude"] ** (magnitude - earthquake["referenceMagnitude"])
        )
        assert target == 1.6 * 10 ** (magnitude - 4)
    assert earthquake["defaultMagnitude"] == 4 and earthquake["shakingS"] == 12 and earthquake["postShakeSettlingS"] == 5
    assert earthquake["seed"] == 270 and earthquake["waveform"]["envelopeSinePower"] == 4
    components = earthquake["waveform"]["components"]
    assert [(item["frequencyHz"], item["relativeDisplacementAmplitude"]) for item in components] == [
        (0.8, 1), (1.6, 0.35), (2.4, 0.15),
    ]
    assert rules["physics"]["stepsPerSecond"] == 120
    assert rules["physics"]["gravityFtPerS2"] == 32.174 and rules["physics"]["initialSettlingS"] == 3
    assert rules["physics"]["connectionFailure"] == {"utilizationRatio": 1, "continuousOverloadS": 0.05}
    assert rules["houseOutcome"] == {
        "minIntactAnchoredRatio": 0.7, "finalSettledWindowS": 2,
        "maxSettledSpeedFtPerS": 0.1, "maxSettledAngularSpeedDegPerS": 5,
    }
    figure = rules["figure"]
    assert figure["fatalHeadTorsoImpulseLbfS"] == 20 and figure["minFatalClosingSpeedFtPerS"] == 3
    assert figure["fatalContinuousCrushS"] == 0.5
    scoring = rules["scoring"]
    scores = []
    for example in examples:
        member_points = example["intactMembers"] * scoring["pointsPerIntactMember"]
        finish_points = example["eligibleFinishes"] * scoring["pointsPerEligibleFinish"]
        penalty_points = Decimal(str(example["originalCostUsd"])) / scoring["costUsdPerPenaltyPoint"]
        raw_score = (member_points + finish_points - penalty_points) * example["magnitude"]
        score = raw_score.to_integral_value(rounding=ROUND_HALF_UP)
        assert score == example["expectedPoints"], (example, score)
        scores.append(f"{score} points")
    print(f"Rules and score examples passed ({', '.join(scores)}).")


def main():
    catalog = read_data("catalog.json")
    rules = read_data("rules.json")
    fixtures = read_data("reference-designs.json")
    validate_catalog(catalog, rules)
    interfaces = {(item["from"], item["to"]): item for item in catalog["connectionInterfaces"]}
    for name, design in fixtures["designs"].items():
        try:
            validate_reference(name, design, catalog, rules, interfaces)
        except (AssertionError, KeyError) as error:
            raise AssertionError(f"Invalid reference design {name}: {error}") from error
    validate_fixture_variants(fixtures["designs"])
    validate_rules_and_scores(rules, fixtures["scoringExamples"])
    print("All Stage A cases passed.")


if __name__ == "__main__":
    main()
