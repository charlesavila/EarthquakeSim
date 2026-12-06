import rules from '../game-data/rules.json';
import references from '../game-data/reference-designs.json';
import { categories, connectionPreset, costLabel, isMemberPart, materialName, partDimensions, partPriceUsd, parts, partsFor, partWeightLbf } from './catalog';
import type { Category, PartId } from './catalog';
import { drawHouse, drawSimulation } from './editor-drawing';
import type { Ghost } from './editor-drawing';
import { bearingFace, changeMemberMaterial, containsPoint, emptyHouse, FIGURE_ID, finishIssue, finishOutline, gridIn, houseCost,
  incompatibleContact, jointPoint, localToWorld, memberGeometry, memberIssue, outline, putMember, removeObject,
  reshapeMember, validateHouse, worldToLocal } from './house';
import type { House, Issue, Member, Point, Rotation } from './house';
import { figureAt, finishAt, memberAt, objectAt, placementHandle } from './placement';
import { earthquakeMagnitudes, EarthquakeSimulation } from './earthquake';
import { createHousePhysics, memberVerticesIn, settlePhysicsUnderGravity } from './physics';
import { evaluateHouseOutcome } from './results';
import { resizeHandles, resizeWithKey, resizeWithSnap } from './resize';
import type { ResizeEdge } from './resize';
import { createRunFlow } from './run-flow';
import type { Phase } from './run-flow';
import { gridFt, groundFt, mountScene } from './scene';
import { createViewport, INCHES_PER_FOOT } from './viewport';

const workspace = document.getElementById('workspace')!;
const editor = document.getElementById('editor')!;
const editorTitle = document.getElementById('editor-title')!;
const categoryList = document.getElementById('part-categories')!;
const material = document.querySelector<HTMLSelectElement>('#material')!;
const materialField = document.getElementById('material-field')!;
const partSwatch = document.getElementById('part-swatch')!;
const partName = document.getElementById('part-name')!;
const partSize = document.getElementById('part-dimensions')!;
const partWeight = document.getElementById('part-weight')!;
const partPrice = document.getElementById('part-price')!;
const partPosition = document.getElementById('part-position')!;
const magnitude = document.querySelector<HTMLSelectElement>('#magnitude')!;
const startTest = document.querySelector<HTMLButtonElement>('#start-test')!;
const testHelp = document.getElementById('test-help')!;
const runPanel = document.getElementById('run-panel')!;
const runTitle = document.getElementById('run-title')!;
const runSummary = document.getElementById('run-summary')!;
const houseResult = document.getElementById('house-result')!;
const resultConfetti = document.getElementById('result-confetti')!;
const editHouse = document.querySelector<HTMLButtonElement>('#edit-house')!;
const testAgain = document.querySelector<HTMLButtonElement>('#test-again')!;
const canvas = document.querySelector<HTMLCanvasElement>('#site-canvas')!;
const tools = document.querySelector<HTMLElement>('.scene-tools')!;
const selectButton = document.querySelector<HTMLButtonElement>('#select-tool')!;
const moveButton = document.querySelector<HTMLButtonElement>('#move-tool')!;
const rotateButton = document.querySelector<HTMLButtonElement>('#rotate-tool')!;
const deleteButton = document.querySelector<HTMLButtonElement>('#delete-tool')!;
const figureButton = document.querySelector<HTMLButtonElement>('#figure-tool')!;
const placementHelp = document.getElementById('placement-help')!;
const stressLegend = document.getElementById('stress-legend')!;
const objectCount = document.getElementById('object-count')!;
const objectList = document.getElementById('object-list')!;
const cost = document.getElementById('house-cost')!;
const referenceSelect = document.querySelector<HTMLSelectElement>('#reference-house')!;
const resizeGroup = document.getElementById('resize-handles')!;
const resizeButtons = [...resizeGroup.querySelectorAll<HTMLButtonElement>('button')];

type Tool = 'build' | 'select' | 'move' | 'figure';
type Preview = { next?: House; issue?: Issue; ghost?: Ghost };
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const categoryButtons = new Map<Category, HTMLButtonElement>();
let house = emptyHouse();
let issue = validateHouse(house);
let category: Category = categories[0].id;
let tool: Tool = 'build';
let phase: Phase = 'editing';
let selection: string | undefined;
let pointer: Point | undefined;
let preview: Preview | undefined;
let message: Issue | undefined;
let buildRotation: Rotation = 0;
let nextNumber = 1;
let simulationHouse: House | undefined;
let activePhysics: ReturnType<typeof createHousePhysics> | undefined;
let groundOffsetIn = 0;
let testRunInProgress = false;
let resizeDrag: { id: string; edge: ResizeEdge; pointerId: number; start: Point; member: Member;
  draft: Member; result?: ReturnType<typeof reshapeMember> } | undefined;

function currentPart() {
  return material.value as PartId;
}

function selectedMember() {
  return selection ? house.members[selection] : undefined;
}

function describePosition([x, y]: Point) {
  return `X ${number.format(x)} in · Y ${number.format(y)} in`;
}

function resetResultPanel() {
  houseResult.hidden = true;
  houseResult.textContent = '';
  delete houseResult.dataset.outcome;
  resultConfetti.hidden = true;
  resultConfetti.replaceChildren();
}

function showHouseEvaluation(evaluation: ReturnType<typeof evaluateHouseOutcome>, design: House) {
  houseResult.hidden = false;
  houseResult.dataset.outcome = evaluation.passed ? 'pass' : 'fail';
  houseResult.textContent = evaluation.passed ? 'House passed.' : 'House failed.';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  resultConfetti.hidden = !evaluation.passed || reduceMotion;
  if (evaluation.passed && !reduceMotion) {
    const colors = ['#e7b647', '#dc5d4b', '#41845a', '#5785bc', '#b96ca2'];
    resultConfetti.replaceChildren(...Array.from({ length: 32 }, (_, index) => {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${(index * 37) % 101}%`;
      piece.style.backgroundColor = colors[index % colors.length];
      piece.style.animationDelay = `${(index % 8) * 0.07}s`;
      return piece;
    }));
  } else {
    resultConfetti.replaceChildren();
  }

  const score = evaluation.score;
  const details = [
    `Intact structural members: ${evaluation.intactMemberIds.length} of ${Object.keys(design.members).length} members.`,
    `Failed structural members: ${evaluation.failedMemberIds.length} of ${Object.keys(design.members).length} members.`,
    `Eligible finishes: ${evaluation.eligibleFinishIds.length} of ${Object.keys(design.finishes).length} finishes.`,
    `Original construction cost: ${costLabel(houseCost(design))}.`,
    `Score: ${score.score} points.`,
    `Score breakdown: ${number.format(score.memberPoints)} member points + ${number.format(score.finishPoints)} finish points`
      + ` - ${number.format(score.costPenaltyPoints)} cost penalty points = ${number.format(score.netPoints)} net points;`
      + ` multiplied by magnitude ${number.format(score.magnitude)} (${rules.units.magnitude}) gives`
      + ` ${number.format(score.unroundedScore)} points, rounded to ${score.score} points.`,
    ...(evaluation.settlement ? [
      `Final ${rules.houseOutcome.finalSettledWindowS} s settling window: maximum speed`
        + ` ${number.format(evaluation.settlement.maximumSpeedFtPerS)} ft/s; maximum angular speed`
        + ` ${number.format(evaluation.settlement.maximumAngularSpeedDegPerS)} deg/s.`,
    ] : []),
    ...evaluation.failureReasons.map((reason) => `House failure reason: ${reason}`),
  ];
  return details;
}

function updateOptions(selectedCategory: Category, preferred?: PartId) {
  category = selectedCategory;
  material.replaceChildren(...partsFor(category).map(([id, part]) => new Option(materialName(part), id)));
  if (preferred) material.value = preferred;
}

function showPart(member = selectedMember()) {
  const finish = selection ? house.finishes[selection] : undefined;
  const showFigure = selection === FIGURE_ID || tool === 'figure';
  materialField.hidden = showFigure;
  if (showFigure) {
    partSwatch.style.setProperty('--part-color', '#6b7470');
    partSwatch.dataset.part = 'figure';
    partName.textContent = 'Stick figure';
    partSize.textContent = `${rules.figure.heightIn} in tall`;
    partWeight.textContent = `${rules.figure.weightLbf} lbf`;
    partPrice.textContent = '0 USD';
    partPosition.hidden = !house.figure || selection !== FIGURE_ID;
    if (!partPosition.hidden) partPosition.textContent = describePosition(house.figure!.feetIn);
    return;
  }
  const id = member?.part ?? finish?.part ?? currentPart();
  const part = parts[id];
  partSwatch.style.setProperty('--part-color', part.color);
  partSwatch.dataset.part = part.category;
  partName.textContent = part.name;
  const geometry = member ? memberGeometry(member) : part.geometry;
  const quantity = finish?.part === 'asphalt-roof-finish' ? memberGeometry(house.members[finish.host]) : geometry;
  partSize.textContent = partDimensions({ geometry });
  partWeight.textContent = `${number.format(partWeightLbf(id, quantity))} lbf`;
  partPrice.textContent = `${costLabel(partPriceUsd(id, quantity))} per placement`;
  partPosition.hidden = !member && !finish;
  if (member) partPosition.textContent = `${describePosition(member.originIn)}${part.category === 'wall' ? ` · ${member.rotationDeg ?? 0}°` : ''}`;
  if (finish) partPosition.textContent = `Host ${parts[house.members[finish.host].part].name.toLowerCase()}`;
}

function refreshObjectList() {
  const focused = (document.activeElement as HTMLElement | null)?.dataset.object;
  let restoreFocus: HTMLButtonElement | undefined;
  const buttons: HTMLButtonElement[] = [];
  const add = (id: string, label: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.object = id;
    button.toggleAttribute('data-problem', issue?.objectId === id);
    button.setAttribute('aria-pressed', String(id === selection));
    button.addEventListener('click', () => selectObject(id));
    if (id === focused) restoreFocus = button;
    buttons.push(button);
  };
  for (const [id, member] of Object.entries(house.members)) add(id, `${parts[member.part].name} · ${describePosition(member.originIn)}`);
  for (const [id, finish] of Object.entries(house.finishes)) add(id, `${parts[finish.part].name} · ${describePosition(finishOutline(house, finish)[0])}`);
  if (house.figure) add(FIGURE_ID, `Stick figure · ${describePosition(house.figure.feetIn)}`);
  objectCount.textContent = `${buttons.length} ${buttons.length === 1 ? 'item' : 'items'}`;
  objectList.replaceChildren(...buttons);
  if (buttons.length === 0) objectList.textContent = 'The site is empty.';
  restoreFocus?.focus({ preventScroll: true });
}

function memberPreview(id: string, candidate: Member): Preview {
  const problem = memberIssue(house, id, candidate) ?? incompatibleContact(house, id, candidate);
  const ghost = { polygon: outline(candidate), color: parts[candidate.part].color, invalid: !!problem };
  if (problem) return { issue: problem, ghost };
  const next = putMember(house, id, candidate);
  const joints = next.joints.filter((joint) => joint.seat[0] === id || joint.support[0] === id)
    .map((joint) => jointPoint(next, joint));
  return { next, ghost: { ...ghost, joints } };
}

function previewAt(point: Point): Preview | undefined {
  if (tool === 'select') return undefined;
  if (tool === 'figure' || (tool === 'move' && selection === FIGURE_ID)) {
    const figure = figureAt(house, point);
    return figure ? { next: { ...house, figure }, ghost: { figure } }
      : { issue: { message: 'Choose a spot inside a sheltered room on an anchored floor.' } };
  }
  const moving = tool === 'move' ? selection : undefined;
  const id = moving ?? `placed-${nextNumber}`;
  const active = moving ? house.members[moving] ?? house.finishes[moving] : undefined;
  const part = active?.part ?? currentPart();
  if (isMemberPart(part)) {
    const rotation = moving ? house.members[moving]?.rotationDeg ?? 0 : buildRotation;
    return memberPreview(id, memberAt(house, id, part, rotation, point, moving ? house.members[moving]?.dimensions : undefined));
  }
  const finish = finishAt(house, part, point);
  if (!finish) return { issue: { message: `Choose a ${parts[part].hostCategory} for this finish.` } };
  const problem = finishIssue(house, id, finish);
  const ghost = { polygon: finishOutline(house, finish), color: parts[part].color, invalid: !!problem };
  return problem ? { issue: problem, ghost } : { next: { ...house, finishes: { ...house.finishes, [id]: finish } }, ghost };
}

const toolHints: Record<Tool, string> = {
  build: 'Click the site to place the part. Escape cancels.',
  select: 'Click a part or choose it in Placed objects.',
  move: 'Click a new position. Escape cancels the move.',
  figure: 'Click inside a room to place the figure on its floor.',
};

function refreshPreview() {
  preview = pointer && phase === 'editing' ? previewAt(pointer) : undefined;
  const hint = tool === 'build' && category === 'wall'
    ? 'Click a grid snap circle along the top of a foundation, floor, or ceiling.'
    : tool === 'select' && selectedMember() ? 'Drag the arrows to resize the selected part.' : toolHints[tool];
  const sizeIssue = resizeDrag?.result?.issue;
  const text = sizeIssue?.message ?? (resizeDrag ? 'Release the arrow to apply. Escape cancels.' : message?.message ?? preview?.issue?.message ?? hint);
  if (placementHelp.textContent !== text) placementHelp.textContent = text;
  placementHelp.toggleAttribute('data-error', !!sizeIssue || !!preview?.issue || !!message?.objectId);
  refreshScene?.();
}

function render() {
  for (const [id, button] of categoryButtons) button.setAttribute('aria-pressed', String(tool === 'build' && id === category));
  selectButton.setAttribute('aria-pressed', String(tool === 'select'));
  moveButton.setAttribute('aria-pressed', String(tool === 'move'));
  figureButton.setAttribute('aria-pressed', String(tool === 'figure'));
  moveButton.disabled = !selection;
  deleteButton.disabled = !selection;
  const member = selectedMember();
  rotateButton.disabled = !(member ? parts[member.part].category === 'wall' : tool === 'build' && category === 'wall');
  canvas.dataset.tool = tool;
  startTest.disabled = !!issue;
  testHelp.textContent = issue?.message ?? 'House ready for testing.';
  testHelp.toggleAttribute('data-error', !!issue?.objectId);
  cost.textContent = costLabel(houseCost(house));
  showPart();
  refreshObjectList();
  refreshPreview();
}

function updateHouse(next: House) {
  house = next;
  issue = validateHouse(house);
  message = undefined;
  render();
}

function selectObject(id?: string) {
  selection = id;
  tool = 'select';
  message = undefined;
  if (id && id !== FIGURE_ID) {
    const part = (house.members[id] ?? house.finishes[id]).part;
    updateOptions(parts[part].category as Category, part);
  }
  render();
}

function activateCategory(id: Category) {
  selection = undefined;
  tool = 'build';
  buildRotation = 0;
  message = undefined;
  updateOptions(id);
  render();
}

function commitPreview(candidate: Preview | undefined) {
  if (!candidate?.next) {
    message = candidate?.issue;
    refreshPreview();
    return;
  }
  if (tool === 'build') nextNumber += 1;
  if (tool === 'figure') selection = FIGURE_ID;
  if (tool !== 'build') tool = 'select';
  updateHouse(candidate.next);
}

function rotate() {
  const member = selectedMember();
  if (member && selection && parts[member.part].category === 'wall') {
    const candidate = memberPreview(selection, { ...member, rotationDeg: member.rotationDeg ? 0 : 90 });
    if (candidate.next) tool = 'select';
    commitPreview(candidate);
  } else if (tool === 'build' && category === 'wall') {
    buildRotation = buildRotation ? 0 : 90;
    message = { message: `Wall orientation ${buildRotation}°.` };
    refreshPreview();
  }
}

function deleteSelection() {
  if (!selection) return;
  const next = removeObject(house, selection);
  selection = undefined;
  tool = 'select';
  updateHouse(next);
}

function pointerIn(event: PointerEvent | MouseEvent): Point {
  const rect = canvas.getBoundingClientRect();
  const viewport = createViewport(rect.width, rect.height, rules.editor.playableBoundsFt);
  const world = viewport.toWorld(event.clientX - rect.left, event.clientY - rect.top);
  return [world.x * INCHES_PER_FOOT, world.y * INCHES_PER_FOOT];
}

function transformToBody(physics: ReturnType<typeof createHousePhysics>, id: string, member: Member, point: Point): Point {
  const [originX, originY] = member.originIn;
  const angle = (member.rotationDeg ?? 0) * Math.PI / 180;
  const x = point[0] - originX;
  const y = point[1] - originY;
  const local: Point = [x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) + y * Math.cos(angle)];
  return physics.worldPointIn(id, local);
}

const refreshScene = mountScene(canvas, (ctx, viewport) => {
  const project = ([x, y]: Point) => viewport.toScreen(x / INCHES_PER_FOOT, y / INCHES_PER_FOOT);
  const sceneHouse = simulationHouse;
  const physics = activePhysics;
  if (phase !== 'editing' && sceneHouse && physics) {
    const memberPolygons = new Map(Object.entries(sceneHouse.members).map(([id, member]) => [
      id, memberVerticesIn(member).map((point) => physics.worldPointIn(id, point)),
    ]));
    const finishPolygons = new Map(Object.entries(sceneHouse.finishes).map(([id, finish]) => {
      const host = sceneHouse.members[finish.host];
      return [id, finishOutline(sceneHouse, finish).map((point) => transformToBody(physics, finish.host, host, point))];
    }));
    drawSimulation(ctx, project, sceneHouse, {
      memberPolygons,
      finishPolygons,
      utilizationByMember: physics.memberConnectionUtilization(),
      failedMemberIds: physics.failedMemberIds(),
      brokenConnectionPoints: physics.brokenConnections().map(({ pointIn }) => pointIn),
      figure: physics.figurePose(),
    });
    resizeGroup.hidden = true;
    for (const button of resizeButtons) button.hidden = true;
    return;
  }
  const displayHouse = resizeDrag?.result?.house ?? house;
  const rejected = resizeDrag?.result?.issue && resizeDrag;
  const ghost = rejected ? { polygon: outline(rejected.draft), invalid: true } : preview?.ghost;
  drawHouse(ctx, project, displayHouse, selection, phase === 'editing'
    ? (rejected?.result?.issue?.objectId ?? preview?.issue?.objectId ?? message?.objectId ?? issue?.objectId) : undefined, ghost);
  const member = phase === 'editing' && tool === 'select' && selection ? displayHouse.members[selection] : undefined;
  const handles = member ? resizeHandles(member) : [];
  resizeGroup.hidden = handles.length === 0;
  if (resizeGroup.hidden) return;
  const { width, height } = canvas.getBoundingClientRect();
  for (const button of resizeButtons) {
    const handle = handles.find(({ edge }) => edge === button.dataset.edge);
    button.hidden = !handle;
    if (!handle) continue;
    const { x, y } = project(handle.point);
    button.style.left = `${100 * x / width}%`;
    button.style.top = `${100 * y / height}%`;
    button.dataset.axis = handle.horizontal ? 'horizontal' : 'vertical';
    button.setAttribute('aria-label', handle.label);
    button.textContent = handle.horizontal ? '↔' : '↕';
  }
}, () => groundOffsetIn);

function finishResize(apply: boolean) {
  const drag = resizeDrag;
  if (!drag) return;
  resizeDrag = undefined;
  if (apply && drag.result?.house) updateHouse(drag.result.house);
  else {
    message = apply ? drag.result?.issue : undefined;
    render();
  }
}

for (const button of resizeButtons) {
  const edge = button.dataset.edge as ResizeEdge;
  button.addEventListener('pointerdown', (event) => {
    const member = selectedMember();
    if (!selection || !member || event.button !== 0 || resizeDrag) return;
    button.setPointerCapture(event.pointerId);
    button.focus({ preventScroll: true });
    resizeDrag = { id: selection, edge, pointerId: event.pointerId, start: worldToLocal(member, pointerIn(event)), member, draft: member };
    refreshPreview();
  });
  const updateDrag = (event: PointerEvent) => {
    if (!resizeDrag || resizeDrag.pointerId !== event.pointerId) return;
    const drag = resizeDrag;
    const local = worldToLocal(drag.member, pointerIn(event));
    const axis = drag.edge === 'top' ? 1 : 0;
    const delta = local[axis] - drag.start[axis];
    if (Math.round(delta) === 0) {
      drag.draft = drag.member;
      drag.result = undefined;
    } else {
      drag.draft = resizeWithSnap(drag.member, drag.edge, delta);
      drag.result = reshapeMember(house, drag.id, drag.draft);
    }
    showPart(drag.result?.house?.members[drag.id]);
    cost.textContent = costLabel(houseCost(drag.result?.house ?? house));
    refreshPreview();
  };
  button.addEventListener('pointermove', updateDrag);
  button.addEventListener('pointerup', (event) => {
    if (resizeDrag?.pointerId !== event.pointerId) return;
    updateDrag(event);
    finishResize(true);
  });
  button.addEventListener('lostpointercapture', (event) => {
    if (resizeDrag?.pointerId === event.pointerId) finishResize(false);
  });
  button.addEventListener('keydown', (event) => {
    const member = selectedMember();
    if (!selection || !member || resizeDrag) return;
    const horizontal = button.dataset.axis === 'horizontal';
    const increase = horizontal ? 'ArrowRight' : 'ArrowUp';
    const decrease = horizontal ? 'ArrowLeft' : 'ArrowDown';
    if (event.key !== increase && event.key !== decrease) return;
    event.preventDefault();
    event.stopPropagation();
    const direction = event.key === increase ? 1 : -1;
    const result = reshapeMember(house, selection, resizeWithKey(member, edge, direction));
    if (result.house) updateHouse(result.house);
    else {
      message = result.issue;
      refreshPreview();
    }
  });
}

for (const entry of categories) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.part = entry.id;
  const icon = document.createElement('span');
  icon.className = 'part-icon';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, entry.name);
  button.addEventListener('click', () => activateCategory(entry.id));
  categoryButtons.set(entry.id, button);
  categoryList.append(button);
}

material.addEventListener('change', () => {
  message = undefined;
  const id = currentPart();
  const member = selectedMember();
  if (selection && member && isMemberPart(id)) {
    const result = changeMemberMaterial(house, selection, id);
    if (result.house) {
      updateHouse(result.house);
      return;
    }
    material.value = member.part;
    message = result.issue;
  }
  render();
});

selectButton.addEventListener('click', () => selectObject(selection));
moveButton.addEventListener('click', () => {
  if (!selection) return;
  tool = 'move';
  message = undefined;
  render();
});
figureButton.addEventListener('click', () => {
  selection = undefined;
  tool = 'figure';
  message = undefined;
  render();
});
rotateButton.addEventListener('click', rotate);
deleteButton.addEventListener('click', deleteSelection);

canvas.addEventListener('pointermove', (event) => {
  if (phase !== 'editing') return;
  pointer = pointerIn(event);
  message = undefined;
  refreshPreview();
});
canvas.addEventListener('pointerleave', () => {
  pointer = undefined;
  refreshPreview();
});
canvas.addEventListener('click', (event) => {
  if (phase !== 'editing') return;
  pointer = pointerIn(event);
  let hit = objectAt(house, pointer);
  if (hit && house.finishes[hit]?.part === 'asphalt-roof-finish') hit = house.finishes[hit].host;
  if (tool === 'select') {
    selectObject(hit);
    return;
  }
  const candidate = previewAt(pointer);
  if (tool === 'build' && hit && house.members[hit] && containsPoint(outline(house.members[hit]), pointer, -0.25)
    && (!candidate?.next || (isMemberPart(currentPart()) && !candidate.ghost?.joints?.length))) selectObject(hit);
  else commitPreview(candidate);
});

function selectionHandle(): Point | undefined {
  const member = selectedMember();
  if (member) return placementHandle(member);
  if (selection === FIGURE_ID) return house.figure?.feetIn;
  const finish = selection ? house.finishes[selection] : undefined;
  if (!finish?.wallFaceOriginIn) return undefined;
  const host = house.members[finish.host];
  const shape = parts[finish.part].geometry;
  if (!('heightIn' in shape)) return undefined;
  const [u, y] = finish.wallFaceOriginIn;
  return localToWorld(host, [u + shape.widthIn / 2 - parts[host.part].geometry.depthIn / 2, y + shape.heightIn / 2]);
}

const nudge: Record<string, Point> = { ArrowLeft: [-gridIn, 0], ArrowRight: [gridIn, 0], ArrowUp: [0, gridIn], ArrowDown: [0, -gridIn] };
workspace.addEventListener('keydown', (event) => {
  if (phase !== 'editing' || (event.target instanceof HTMLElement && event.target.matches('select, input'))) return;
  if (resizeDrag && event.key !== 'Escape') return;
  if (event.key === 'Escape') {
    event.preventDefault();
    pointer = undefined;
    if (resizeDrag) finishResize(false);
    else selectObject(selection);
  } else if (event.key.toLowerCase() === 'r') {
    rotate();
  } else if (event.key === 'Delete' && selection) {
    event.preventDefault();
    deleteSelection();
  } else if (event.key in nudge && selection) {
    const member = selectedMember();
    if (member && selection) {
      const [dx, dy] = nudge[event.key];
      let target: Point = [member.originIn[0] + dx, member.originIn[1] + dy];
      if (parts[member.part].category === 'wall' && dy === 0) {
        let nearestY: number | undefined;
        let nearestGap = Infinity;
        for (const existing of Object.values(house.members)) {
          const surface = bearingFace(existing, 'top');
          if (!surface || target[0] < surface.left - gridIn / 2 || target[0] > surface.right + gridIn / 2) continue;
          const gap = Math.abs(target[1] - surface.y);
          if (gap < nearestGap) {
            nearestGap = gap;
            nearestY = surface.y;
          }
        }
        if (nearestY !== undefined) target = [target[0], nearestY];
      }
      const next = putMember(house, selection, { ...member, originIn: target });
      event.preventDefault();
      tool = 'select';
      updateHouse(next);
      return;
    }
    const handle = selectionHandle();
    if (!handle) return;
    event.preventDefault();
    const [dx, dy] = nudge[event.key];
    tool = 'move';
    const candidate = previewAt([handle[0] + dx, handle[1] + dy]);
    tool = 'select';
    commitPreview(candidate);
  }
});

const referenceNames = {
  'stable-anchored': 'Stable anchored house',
  'weak-connections': 'Weak wall connections',
  unsupported: 'Unsupported house',
  decorated: 'Decorated house',
  'vulnerable-roof': 'Vulnerable roof',
};
referenceSelect.add(new Option('Empty site', 'empty'));
for (const [key, name] of Object.entries(referenceNames)) referenceSelect.add(new Option(name, key));
document.getElementById('load-reference')!.addEventListener('click', () => {
  const key = referenceSelect.value as keyof typeof references.designs | 'empty';
  selection = undefined;
  pointer = undefined;
  tool = 'select';
  if (key === 'empty') {
    updateHouse(emptyHouse());
    return;
  }
  // Reference designs use the same inch-based model and include diagnostic connection overrides.
  const design = structuredClone(references.designs[key]) as unknown as House & { magnitude: number };
  const { members, finishes, joints, figure } = design;
  for (const joint of joints) {
    const from = joint.support[0] === 'ground' ? 'ground' : parts[members[joint.support[0]].part].category;
    joint.preset = connectionPreset(from, members[joint.seat[0]].part, joint.preset);
  }
  magnitude.value = String(design.magnitude);
  updateHouse({ members, finishes, joints, figure });
});

magnitude.replaceChildren(...earthquakeMagnitudes.map((value) =>
  new Option(`Magnitude ${value} (${rules.units.magnitude})`, String(value))));
magnitude.value = String(rules.earthquake.defaultMagnitude);
document.getElementById('grid-spacing')!.textContent = `${gridFt} ft`;
document.getElementById('ground-elevation')!.textContent = `${groundFt} ft`;

function showPhase(next: Phase) {
  phase = next;
  if (next === 'editing' || next === 'results') testRunInProgress = false;
  if (phase === 'preparing') runTitle.textContent = 'Preparing gravity test';
  if (phase === 'simulating') runTitle.textContent = 'Settling under gravity';
  const editing = phase === 'editing';
  workspace.dataset.phase = phase;
  editor.hidden = !editing;
  tools.hidden = !editing;
  placementHelp.hidden = !editing;
  runPanel.hidden = editing;
  editHouse.hidden = next !== 'results';
  testAgain.hidden = next !== 'results';
  houseResult.hidden = next !== 'results' || !houseResult.textContent;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  resultConfetti.hidden = next !== 'results' || houseResult.dataset.outcome !== 'pass' || reduceMotion;
  stressLegend.hidden = editing;
  pointer = undefined;
  if (editing) {
    startTest.disabled = !!issue;
    testAgain.disabled = true;
    resetResultPanel();
    editorTitle.focus();
  }
  else {
    testAgain.disabled = next !== 'results';
    runTitle.focus();
  }
  refreshPreview();
}

const runFlow = createRunFlow(showPhase);

function animateEarthquake(simulation: EarthquakeSimulation) {
  const stepS = 1 / rules.physics.stepsPerSecond;
  return new Promise<void>((resolve, reject) => {
    let previousTimestamp: number | undefined;
    let accumulatorS = 0;
    let stopped = false;
    const resetClock = () => {
      previousTimestamp = undefined;
      accumulatorS = 0;
    };
    const onVisibilityChange = () => resetClock();
    const finish = (error?: unknown) => {
      if (stopped) return;
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (error !== undefined) reject(error);
      else resolve();
    };
    const frame = (timestamp: number) => {
      if (stopped) return;
      if (document.hidden) {
        resetClock();
        requestAnimationFrame(frame);
        return;
      }
      if (previousTimestamp !== undefined) accumulatorS += Math.max(0, (timestamp - previousTimestamp) / 1000);
      previousTimestamp = timestamp;
      try {
        while (accumulatorS + Number.EPSILON >= stepS && !simulation.complete) {
          simulation.step();
          accumulatorS -= stepS;
        }
        groundOffsetIn = simulation.currentGroundDisplacementIn;
        const shakingElapsedS = Math.min(simulation.currentTimeS, rules.earthquake.shakingS);
        runTitle.textContent = simulation.currentTimeS < rules.earthquake.shakingS
          ? 'Earthquake shaking in progress' : 'Post-earthquake settling';
        runSummary.textContent = [
          `Earthquake difficulty: ${simulation.waveform.magnitude} (${rules.units.magnitude}).`,
          `Shaking: ${number.format(shakingElapsedS)} s of ${rules.earthquake.shakingS} s.`,
          `Ground displacement: ${number.format(groundOffsetIn)} in.`,
          `Peak input acceleration: ${number.format(simulation.measuredPeakGroundAccelerationFtPerS2)} ft/s².`,
          `Broken connections: ${simulation.physics.brokenConnections().length}.`,
        ].join(' ');
        refreshScene?.();
        if (simulation.complete) {
          finish();
          return;
        }
        requestAnimationFrame(frame);
      } catch (error) {
        finish(error);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    requestAnimationFrame(frame);
  });
}

function startHouseTest(retry = false) {
  if (testRunInProgress) return;
  if (!retry) {
    issue = validateHouse(house);
    if (issue) {
      render();
      return;
    }
  }
  testRunInProgress = true;
  startTest.disabled = true;
  testAgain.disabled = true;
  const design = structuredClone(house);
  const selectedMagnitude = Number(magnitude.value);
  simulationHouse = design;
  activePhysics = undefined;
  groundOffsetIn = 0;
  resetResultPanel();
  runSummary.textContent = 'Preparing the physics model from the editable house.';
  const runner = {
    async prepare() {
      activePhysics = createHousePhysics(design);
    },
    async simulate() {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const physics = activePhysics;
      if (!physics) throw new Error('Physics model was not prepared.');
      const gravity = settlePhysicsUnderGravity(physics);
      const initialSummary = [
        `${gravity.totalMemberCount} members · ${design.joints.length} joints · ${costLabel(houseCost(design))}`,
        `Gravity settling: ${number.format(gravity.durationS)} s at ${rules.physics.stepsPerSecond} Hz.`,
        `Ground support reaction: ${number.format(gravity.groundSupportReactionLbf)} lbf.`,
        `Maximum joint drift: ${number.format(gravity.maximumJointDriftIn)} in.`,
        `Maximum connection utilization: ${number.format(gravity.maximumConnectionUtilization * 100)}%.`,
      ];
      if (gravity.failureReasons.length) {
        runTitle.textContent = 'Self-weight failure';
        const evaluation = evaluateHouseOutcome(design, physics, selectedMagnitude, undefined, gravity.failureReasons);
        const figureOutcome = physics.figureOutcome();
        const figureSummary = figureOutcome
          ? `Figure survived: ${figureOutcome.survived ? 'Yes' : 'No'}${figureOutcome.deathReason ? ` (${figureOutcome.deathReason})` : ''}.`
          : '';
        runSummary.textContent = [
          ...initialSummary,
          `Earthquake difficulty: ${selectedMagnitude} (${rules.units.magnitude}).`,
          ...showHouseEvaluation(evaluation, design),
          figureSummary,
        ].filter(Boolean).join(' ');
        return;
      }
      const earthquakeSimulation = new EarthquakeSimulation(physics, selectedMagnitude);
      runTitle.textContent = 'Earthquake shaking in progress';
      runSummary.textContent = `The structure supported its own weight. Earthquake difficulty: ${selectedMagnitude} (${rules.units.magnitude}).`;
      refreshScene?.();
      await animateEarthquake(earthquakeSimulation);
      const result = earthquakeSimulation.result();
      const evaluation = evaluateHouseOutcome(design, physics, result.magnitude,
        (memberIds) => earthquakeSimulation.finalSettlementFor(memberIds));
      runTitle.textContent = 'Earthquake test complete';
      runSummary.textContent = [
        ...initialSummary,
        `Earthquake difficulty: ${result.magnitude} (${rules.units.magnitude}).`,
        `Earthquake duration: ${number.format(result.durationS)} s (${number.format(result.shakingS)} s shaking, ${number.format(rules.earthquake.postShakeSettlingS)} s settling).`,
        `Target peak ground acceleration: ${number.format(result.targetPeakGroundAccelerationFtPerS2)} ft/s².`,
        `Measured peak ground acceleration: ${number.format(result.measuredPeakGroundAccelerationFtPerS2)} ft/s².`,
        `Maximum ground displacement: ${number.format(result.maximumGroundDisplacementIn)} in.`,
        `Broken connections: ${result.brokenConnections.length}.`,
        `Failed structural members: ${evaluation.failedMemberIds.length} of ${gravity.totalMemberCount} members.`,
        `Maximum connection utilization: ${number.format(result.maximumConnectionUtilization * 100)}%.`,
        `Figure survived: ${result.figureOutcome?.survived ? 'Yes' : 'No'}${result.figureOutcome?.deathReason ? ` (${result.figureOutcome.deathReason})` : ''}.`,
        ...showHouseEvaluation(evaluation, design),
        'The final structure remains visible for review.',
      ].join(' ');
    },
  };
  const run = retry ? runFlow.retry(runner) : runFlow.start(runner);
  void run.catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : 'Unknown physics error.';
    activePhysics = undefined;
    simulationHouse = undefined;
    groundOffsetIn = 0;
    runTitle.textContent = 'Physics test stopped';
    runSummary.textContent = `The simulation stopped: ${reason} The editable design is preserved. Choose Edit House to return.`;
    showPhase('results');
  });
}

startTest.addEventListener('click', () => startHouseTest());
testAgain.addEventListener('click', () => startHouseTest(true));
editHouse.addEventListener('click', () => {
  activePhysics = undefined;
  simulationHouse = undefined;
  groundOffsetIn = 0;
  runFlow.edit();
  showPhase('editing');
});

activateCategory(category);
