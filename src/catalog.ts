import catalog from '../game-data/catalog.json';
import { INCHES_PER_FOOT } from './viewport';

export const { parts, connectionPresets } = catalog;
export type PartId = keyof typeof parts;
type Part = (typeof catalog.parts)[PartId];
type Geometry = Part['geometry'];
export type MemberPartId = { [Id in PartId]: 'seats' extends keyof (typeof parts)[Id] ? Id : never }[PartId];
export type FinishPartId = Exclude<PartId, MemberPartId>;

export function isMemberPart(id: PartId): id is MemberPartId {
  return 'seats' in parts[id];
}

export function connectionPreset(from: string, seated: MemberPartId, override?: string) {
  const part = parts[seated];
  const match = catalog.connectionInterfaces.find((pair) => pair.from === from && pair.to === part.category);
  if (!match) return undefined;
  if (override && match.referenceOverride === override) return override;
  const presets: Readonly<Record<string, string | undefined>> = match.presetForSeatedMaterial;
  return presets[part.material];
}

const materialNames: Record<string, string> = {
  'reinforced-concrete': 'Reinforced concrete',
  'high-strength-concrete': 'High-strength reinforced concrete',
  'brick-masonry': 'Brick masonry',
  'structural-steel': 'Structural steel',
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

export function partDimensions({ geometry }: { geometry: Geometry }) {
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

export function partWeightLbf(id: PartId, geometry: Geometry = parts[id].geometry) {
  const { geometry: standard, weight } = parts[id];
  const densities = catalog.weightDensityLbfPerFt3;
  const inchesPerCubicFoot = INCHES_PER_FOOT ** 3;
  const roof = 'riseIn' in geometry ? geometry : parts['lumber-gable-roof'].geometry;
  const roofSlopeIn = Math.hypot(roof.widthIn / 2, roof.riseIn);
  if ('fixedLbf' in weight) return weight.fixedLbf;
  if ('hostSurfaceLbfPerFt2' in weight) {
    const areaFt2 = 2 * roofSlopeIn * roof.depthIn / INCHES_PER_FOOT ** 2;
    return areaFt2 * weight.hostSurfaceLbfPerFt2;
  }
  if ('solidMaterial' in weight && 'xMinIn' in geometry) {
    return geometry.widthIn * geometry.heightIn * geometry.depthIn / inchesPerCubicFoot
      * densities[weight.solidMaterial as keyof typeof densities];
  }
  if (!('framing' in weight)) throw new Error(`Missing weight definition for ${id}`);
  const framingIn3 = weight.framing.reduce((total, board) => {
    const [thickness, depth] = catalog.lumberStock[board.stock as keyof typeof catalog.lumberStock].actualIn;
    let length = 'lengthFrom' in board ? roofSlopeIn : board.lengthIn;
    if ('resizeAxis' in board && board.resizeAxis === 'width' && 'widthIn' in geometry && 'widthIn' in standard) {
      length += geometry.widthIn - standard.widthIn;
    }
    if ('resizeAxis' in board && board.resizeAxis === 'height' && 'heightIn' in geometry && 'heightIn' in standard) {
      length += geometry.heightIn - standard.heightIn;
    }
    return total + board.count * thickness * depth * length;
  }, 0);
  const plywoodIn3 = 'plywoodThicknessIn' in weight && 'depthIn' in geometry
    ? geometry.widthIn * geometry.depthIn * weight.plywoodThicknessIn : 0;
  return (framingIn3 * densities.softwood + plywoodIn3 * densities.plywood) / inchesPerCubicFoot;
}

export function partPriceUsd(id: PartId, geometry?: Geometry) {
  const price = parts[id].priceUsdPerPlacement;
  if (!geometry) return price;
  return Math.round(100 * price * partWeightLbf(id, geometry) / partWeightLbf(id)) / 100;
}
