import { describe, expect, it } from 'vitest';
import references from '../../game-data/reference-designs.json';
import { partWeightLbf } from '../../src/catalog';
import type { MemberPartId } from '../../src/catalog';
import { changeMemberMaterial, emptyHouse, finishIssue, finishOutline, houseCost, incompatibleContact,
  memberGeometry, memberIssue, outline, putMember, removeObject, reshapeMember, validateHouse } from '../../src/house';
import type { House, Member, Point } from '../../src/house';
import { figureAt, finishAt, memberAt } from '../../src/placement';
import { resizeMember, resizeWithSnap } from '../../src/resize';

function fixture(name: keyof typeof references.designs) {
  return structuredClone(references.designs[name]) as unknown as House;
}

describe('construction editor', () => {
  it('snaps to exact seats off the grid and creates joints only when a placement is committed', () => {
    let house = emptyHouse();
    const place = (id: string, part: MemberPartId, point: Point) => {
      const member = memberAt(house, id, part, 0, point);
      expect(memberIssue(house, id, member)).toBeUndefined();
      expect(incompatibleContact(house, id, member)).toBeUndefined();
      house = putMember(house, id, member);
    };
    place('foundation', 'concrete-foundation', [71, -4]);
    expect(house.members.foundation.originIn).toEqual([0, 0]);
    place('floor', 'lumber-floor', [75, 15]);
    place('left', 'lumber-wall', [2, 23]);
    place('right', 'lumber-wall', [141, 23]);
    place('ceiling', 'lumber-ceiling', [71, 118]);
    const roof = memberAt(house, 'roof', 'lumber-gable-roof', 0, [74, 125]);
    expect(roof.originIn).toEqual([0, 121.5]);
    expect(house.joints).toHaveLength(7);
    house = putMember(house, 'roof', roof);
    expect(house.joints).toHaveLength(9);
    expect(houseCost(house)).toBe(2875);
    expect(validateHouse(house)?.message).toMatch(/Place the figure/);
    expect(figureAt(house, [-20, 50])).toBeNull();
    expect(figureAt(removeObject(house, 'floor'), [72, 50])).toBeNull();
    house.figure = figureAt(house, [73, 50]);
    expect(house.figure).toEqual({ floor: 'floor', feetIn: [72, 20] });
    expect(validateHouse(house)).toBeUndefined();
  });

  it.each(Object.entries(references.designs))('classifies the %s reference design and computes its price', (_, entry) => {
    const house = entry as unknown as House;
    expect(houseCost(house)).toBe(entry.expected.costUsd);
    expect(validateHouse(house) === undefined).toBe(entry.expected.canStart);
  });

  it('snaps both wall materials to the foundation and supports a figure on the slab', () => {
    let house = putMember(emptyHouse(), 'slab', { part: 'concrete-foundation', originIn: [0, 0] });
    house = putMember(house, 'left', memberAt(house, 'left', 'lumber-wall', 0, [2, 9]));
    house = putMember(house, 'right', memberAt(house, 'right', 'concrete-wall', 0, [142, 8]));
    expect(house.joints).toContainEqual({ support: ['slab', 'left-top'], seat: ['left', 'base'], preset: 'lumber-wall-base' });
    expect(house.joints).toContainEqual({ support: ['slab', 'right-top'], seat: ['right', 'base'], preset: 'concrete-wall-base' });
    house = putMember(house, 'roof', memberAt(house, 'roof', 'lumber-gable-roof', 0, [73, 109]));
    house.figure = figureAt(house, [72, 45]);
    expect(house.figure).toEqual({ floor: 'slab', feetIn: [72, 12] });
    expect(validateHouse(house)).toBeUndefined();
  });

  it('rejects unusable geometry, overlapping parts, and incompatible socket contacts', () => {
    const house = fixture('stable-anchored');
    const duplicate: Member = { part: 'lumber-wall', originIn: [0, 20] };
    expect(memberIssue(house, 'extra-wall', duplicate)?.objectId).toBe('left-wall');
    expect(memberIssue(house, 'bad', { ...duplicate, originIn: [Infinity, 20] })?.message).toMatch(/finite/);
    expect(memberIssue(house, 'bad', { ...duplicate, originIn: [300, -12] })?.message).toMatch(/ground/);
    const crossing: Member = { part: 'lumber-wall', rotationDeg: 90, originIn: [36, 60] };
    expect(memberIssue(house, 'crossing', crossing)?.objectId).toBe('left-wall');
    const beforeRoof = removeObject(removeObject(house, 'ceiling'), 'roof');
    const wrongRoof: Member = { part: 'lumber-gable-roof', originIn: [0, 20] };
    expect(incompatibleContact(beforeRoof, 'roof', wrongRoof)?.objectId).toBe('floor');
    expect(validateHouse({ ...house, joints: house.joints.filter(({ seat }) => seat[0] !== 'roof') })?.objectId).toBe('roof');
    const badJoint = { ...house, members: { ...house.members, roof: { ...house.members.roof, originIn: [0, 144] as Point } } };
    expect(validateHouse(badJoint)?.message).toMatch(/misaligned/);
  });

  it('keeps finishes with their moved host and removes them together', () => {
    const house = fixture('decorated');
    const moved = putMember(house, 'left-wall', { ...house.members['left-wall'], originIn: [-12, 24] });
    expect(finishOutline(moved, moved.finishes.window)[0]).toEqual([-30, 60]);
    expect(moved.joints).toHaveLength(7);
    expect(validateHouse(moved)?.objectId).toBe('left-wall');
    expect(houseCost(moved)).toBe(3440);
    const withoutWall = removeObject(moved, 'left-wall');
    expect(withoutWall.finishes.window).toBeUndefined();
    expect(houseCost(withoutWall)).toBe(3030);
    expect(removeObject(house, 'floor').figure).toBeNull();
  });

  it('rejects duplicate finishes and finishes beyond their host', () => {
    const house = fixture('decorated');
    const window = house.finishes.window;
    expect(finishIssue(house, 'extra', window)?.message).toMatch(/overlap/);
    expect(finishIssue(house, 'window', { ...window, wallFaceOriginIn: [30, 72] })?.message).toMatch(/within the wall/);
    expect(finishIssue(house, 'roof-copy', house.finishes.shingles)?.message).toMatch(/already has a finish/);
    expect(finishAt(house, 'glass-window', [280, 60])).toBeUndefined();
  });

  it('changes material on the same object and reseats the structure when its floor thickness changes', () => {
    const original = fixture('decorated');
    const change = changeMemberMaterial(original, 'floor', 'concrete-floor');
    expect(change.issue).toBeUndefined();
    const house = change.house!;
    expect(houseCost(house)).toBe(3740);
    expect(partWeightLbf(house.members.floor.part)).toBe(7800);
    expect(partWeightLbf(original.members.floor.part)).toBeCloseTo(474.53);
    expect(house.members['left-wall'].originIn).toEqual([0, 18]);
    expect(house.figure?.feetIn).toEqual([72, 18]);
    expect(house.joints).toHaveLength(original.joints.length);
    expect(validateHouse(house)).toBeUndefined();
  });

  it('stretches a floor to a custom slab and connects walls at interior positions', () => {
    let house = putMember(emptyHouse(), 'slab', { part: 'concrete-foundation', originIn: [0, 0] });
    const slab = resizeMember(resizeMember(house.members.slab, 'right', 48), 'top', 12);
    house = reshapeMember(house, 'slab', slab).house!;
    expect(memberGeometry(slab)).toMatchObject({ widthIn: 204, heightIn: 24 });
    expect(partWeightLbf(slab.part, memberGeometry(slab))).toBe(40800);
    expect(houseCost(house)).toBe(2353.85);
    house = putMember(house, 'floor', memberAt(house, 'floor', 'lumber-floor', 0, [72, 24]));
    const floor = resizeWithSnap(house, 'floor', house.members.floor, 'right', 46, false);
    house = reshapeMember(house, 'floor', floor).house!;
    expect(memberGeometry(floor).widthIn).toBe(204);
    const left = memberAt(house, 'left', 'lumber-wall', 0, [25, 33]);
    const right = memberAt(house, 'right', 'lumber-wall', 0, [180, 30]);
    house = putMember(house, 'left', resizeMember(left, 'top', 24));
    house = putMember(house, 'right', resizeMember(right, 'top', 24));
    expect(house.joints).toContainEqual({ support: ['floor', 'top-surface'], seat: ['left', 'base'], preset: 'lumber-wall-base', surfaceXIn: 25 });
    expect(house.joints).toContainEqual({ support: ['floor', 'top-surface'], seat: ['right', 'base'], preset: 'lumber-wall-base', surfaceXIn: 180 });
    house = putMember(house, 'roof', memberAt(house, 'roof', 'lumber-gable-roof', 0, [97, 152]));
    const roof = resizeMember(resizeMember(house.members.roof, 'right', 11), 'top', 24);
    house = reshapeMember(house, 'roof', roof).house!;
    expect(outline(roof)).toEqual([[25, 152], [180, 152], [102.5, 224]]);
    house.figure = figureAt(house, [72, 72]);
    expect(house.figure?.feetIn).toEqual([72, 32]);
    expect(validateHouse(house)).toBeUndefined();
  });

  it('keeps the opposite edge fixed and updates supported parts and roof finish costs', () => {
    const original = fixture('decorated');
    const slab = resizeMember(original.members.foundation, 'top', 8);
    const house = reshapeMember(original, 'foundation', slab).house!;
    expect(house.members.floor.originIn).toEqual([0, 20]);
    expect(house.figure?.feetIn).toEqual([72, 28]);
    expect(validateHouse(house)).toBeUndefined();
    const originalRoof = house.members.roof;
    const roof = resizeMember(originalRoof, 'left', -24);
    expect(outline(roof)[1]).toEqual(outline(originalRoof)[1]);
    const taller = reshapeMember(house, 'roof', resizeMember(originalRoof, 'top', 24)).house!;
    expect(houseCost(taller)).toBeGreaterThan(houseCost(house));
    expect(taller.joints).toHaveLength(house.joints.length);
    expect(validateHouse(taller)).toBeUndefined();
  });
});
