import rules from '../game-data/rules.json';
import { categories, costLabel, materialName, partDimensions, partsFor } from './catalog';
import type { Category } from './catalog';
import { createRunFlow } from './run-flow';
import type { Phase, TestRunner } from './run-flow';
import { gridFt, groundFt, mountScene } from './scene';
import './style.css';

const workspace = document.getElementById('workspace')!;
const editor = document.getElementById('editor')!;
const editorTitle = document.getElementById('editor-title')!;
const categoryList = document.getElementById('part-categories')!;
const material = document.querySelector<HTMLSelectElement>('#material')!;
const partSwatch = document.getElementById('part-swatch')!;
const partName = document.getElementById('part-name')!;
const partSize = document.getElementById('part-dimensions')!;
const partPrice = document.getElementById('part-price')!;
const magnitude = document.querySelector<HTMLSelectElement>('#magnitude')!;
const startTest = document.querySelector<HTMLButtonElement>('#start-test')!;
const testHelp = document.getElementById('test-help')!;
const runPanel = document.getElementById('run-panel')!;
const runTitle = document.getElementById('run-title')!;
const editHouse = document.querySelector<HTMLButtonElement>('#edit-house')!;

let selectedCategory: Category = categories[0].id;
const categoryButtons = new Map<Category, HTMLButtonElement>();

function showSelectedPart() {
  const entry = partsFor(selectedCategory).find(([id]) => id === material.value);
  if (!entry) return;

  const [, part] = entry;
  partSwatch.style.setProperty('--part-color', part.color);
  partSwatch.dataset.part = selectedCategory;
  partName.textContent = part.name;
  partSize.textContent = partDimensions(part);
  partPrice.textContent = `${costLabel(part.priceUsdPerPlacement)} per placement`;
}

function showCategory(category: Category) {
  selectedCategory = category;
  for (const [id, button] of categoryButtons) button.setAttribute('aria-pressed', String(id === category));

  material.replaceChildren(...partsFor(category).map(([id, part]) => new Option(materialName(part), id)));
  showSelectedPart();
}

for (const category of categories) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.part = category.id;
  const icon = document.createElement('span');
  icon.className = 'part-icon';
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, category.name);
  button.addEventListener('click', () => showCategory(category.id));
  categoryButtons.set(category.id, button);
  categoryList.append(button);
}
material.addEventListener('change', showSelectedPart);
showCategory(selectedCategory);

const magnitudes = Object.keys(rules.earthquake.peakGroundAccelerationFtPerS2ByMagnitude);
magnitude.replaceChildren(...magnitudes.map((value) => new Option(`Magnitude ${value} (${rules.units.magnitude})`, value)));
magnitude.value = String(rules.earthquake.defaultMagnitude);
document.getElementById('house-cost')!.textContent = costLabel(0);
document.getElementById('grid-spacing')!.textContent = `${gridFt} ft`;
document.getElementById('ground-elevation')!.textContent = `${groundFt} ft`;

const runHeadings = {
  preparing: 'Preparing test',
  simulating: 'Running earthquake test',
  results: 'Test results',
};

function showPhase(phase: Phase) {
  const editing = phase === 'editing';
  workspace.dataset.phase = phase;
  editor.hidden = !editing;
  runPanel.hidden = editing;
  editHouse.hidden = phase !== 'results';
  if (editing) {
    editorTitle.focus();
  } else {
    runTitle.textContent = runHeadings[phase];
    runTitle.focus();
  }
}

const flow = createRunFlow(showPhase);
// The construction editor will provide a testable house before enabling a runner.
const testRunner: TestRunner | null = null;
startTest.disabled = testRunner === null;
startTest.addEventListener('click', async () => {
  try {
    await flow.start(testRunner);
  } catch {
    testHelp.textContent = 'The earthquake test could not finish. Your house is ready to edit.';
  }
});
editHouse.addEventListener('click', flow.edit);

mountScene(document.querySelector<HTMLCanvasElement>('#site-canvas')!);
