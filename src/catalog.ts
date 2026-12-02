import catalog from '../game-data/catalog.json';

type PartId = keyof typeof catalog.parts;
type Part = (typeof catalog.parts)[PartId];

const materialNames: Record<string, string> = {
  'reinforced-concrete': 'Reinforced concrete',
  lumber: 'Dimensioned lumber',
  glass: 'Glass',
  wood: 'Wood',
  'asphalt-shingles': 'Asphalt shingles',
};

export const categories = [
  { id: 'foundation', name: 'Foundation' },
  { id: 'wall', name: 'Wall' },
  { id: 'floor', name: 'Floor' },
  { id: 'ceiling', name: 'Ceiling' },
  { id: 'roof', name: 'Roof' },
  { id: 'window', name: 'Window' },
  { id: 'door', name: 'Door' },
  { id: 'roof-finish', name: 'Roof finish' },
] as const;

export type Category = (typeof categories)[number]['id'];

export function partsFor(category: Category) {
  return (Object.entries(catalog.parts) as [PartId, Part][]).filter(([, part]) => part.category === category);
}

export function materialName(part: Part) {
  return 'plywoodThicknessIn' in part.weight ? 'Lumber and plywood' : materialNames[part.material];
}

export function partDimensions({ geometry }: Part) {
  if ('riseIn' in geometry) {
    return `${geometry.widthIn} in eave span · ${geometry.riseIn} in rise · ${geometry.depthIn} in deep`;
  }
  if ('widthIn' in geometry) {
    const footprint = `${geometry.widthIn} in × ${geometry.heightIn} in`;
    return 'depthIn' in geometry ? `${footprint} × ${geometry.depthIn} in` : footprint;
  }
  return 'Covers both roof slopes';
}

export function costLabel(usd: number) {
  return `${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })} USD`;
}
