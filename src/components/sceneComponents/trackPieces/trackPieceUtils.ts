import * as THREE from "three";
import { worldConstants } from "../../../constants/worldConstants";

// resolved ground collider top elevation underneath track foundation plates
export const TRACK_GROUND_TOP_Y =
  worldConstants.groundOffset + worldConstants.groundHeight / 2;

// renderable mesh part extracted from loaded gltf prop
export type typeFencePart = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
};

// world transform entry for placed fence post props
export type typeFencePostTransform = {
  pos: [number, number, number];
  rotY: number;
};

// quadrant coordinate signs for corner fillets
export type typeQuadrantSign = [1 | -1, 1 | -1];

// extract renderable meshes from a loaded prop scene
export const extractFenceParts = (scene: THREE.Object3D): typeFencePart[] => {
  const parts: typeFencePart[] = [];
  scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      parts.push({
        geometry: mesh.geometry,
        material: mesh.material,
      });
    }
  });
  return parts;
};

// append a quad whose normal automatically points upward along positive y
export const pushUpwardQuad = (
  pos: number[],
  colors: number[],
  indices: number[],
  pZero: [number, number, number],
  pOne: [number, number, number],
  pTwo: [number, number, number],
  pThree: [number, number, number],
  color: [number, number, number],
) => {
  const base = pos.length / 3;
  pos.push(...pZero, ...pOne, ...pTwo, ...pThree);
  for (let c = 0; c < 4; c++) {
    colors.push(...color);
  }
  const ax = pOne[0] - pZero[0];
  const az = pOne[2] - pZero[2];
  const bx = pTwo[0] - pZero[0];
  const bz = pTwo[2] - pZero[2];
  const ny = az * bx - ax * bz;
  if (ny >= 0) {
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  } else {
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
};

// append one inverted bevel kerb tooth sloping from road edge down to outer elevation
export const pushBevelKerbSegment = (
  pos: number[],
  colors: number[],
  indices: number[],
  apexZero: [number, number],
  roadZero: [number, number],
  apexOne: [number, number],
  roadOne: [number, number],
  isCyan: boolean,
  outerY = TRACK_GROUND_TOP_Y,
) => {
  const col: [number, number, number] = isCyan ? [0.0, 0.95, 1.0] : [1.0, 0.0, 1.0];
  const backCol: [number, number, number] = [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7];
  const skirtBottomY = outerY - 0.04;

  pushUpwardQuad(
    pos,
    colors,
    indices,
    [apexZero[0], outerY, apexZero[1]],
    [roadZero[0], 0.055, roadZero[1]],
    [apexOne[0], outerY, apexOne[1]],
    [roadOne[0], 0.055, roadOne[1]],
    col,
  );

  // determine skirt face winding anchored underneath ground contact edge
  const backBase = pos.length / 3;
  pos.push(
    apexZero[0], outerY, apexZero[1],
    apexZero[0], skirtBottomY, apexZero[1],
    apexOne[0], outerY, apexOne[1],
    apexOne[0], skirtBottomY, apexOne[1],
  );
  for (let c = 0; c < 4; c++) {
    colors.push(...backCol);
  }

  const dx = apexOne[0] - apexZero[0];
  const dz = apexOne[1] - apexZero[1];
  const midOutX = (apexZero[0] - roadZero[0] + (apexOne[0] - roadOne[0])) * 0.5;
  const midOutZ = (apexZero[1] - roadZero[1] + (apexOne[1] - roadOne[1])) * 0.5;
  // vertical vector is negative y crossed with segment tangent
  const nCrossX = dz;
  const nCrossZ = -dx;
  if (nCrossX * midOutX + nCrossZ * midOutZ >= 0) {
    indices.push(backBase, backBase + 1, backBase + 2, backBase + 1, backBase + 3, backBase + 2);
  } else {
    indices.push(backBase, backBase + 2, backBase + 1, backBase + 1, backBase + 2, backBase + 3);
  }
};

// append a vertical barrier wall segment between two footprint points
export const pushWallQuad = (
  pos: number[],
  indices: number[],
  pZero: [number, number],
  pOne: [number, number],
  height: number,
  inwardX: number,
  inwardZ: number,
) => {
  const base = pos.length / 3;
  pos.push(
    pZero[0], 0.0, pZero[1],
    pZero[0], height, pZero[1],
    pOne[0], 0.0, pOne[1],
    pOne[0], height, pOne[1],
  );
  const dx = pOne[0] - pZero[0];
  const dz = pOne[1] - pZero[1];
  const nCrossX = -dz;
  const nCrossZ = dx;
  if (nCrossX * inwardX + nCrossZ * inwardZ >= 0) {
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  } else {
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
};

// build corner fillet asphalt, edge striping, kerbs, barriers, and fence posts for intersection quadrants
export const buildQuadrantGeometries = (quadrants: typeQuadrantSign[]) => {
  const filletPos: number[] = [];
  const filletDummyCol: number[] = [];
  const filletIdx: number[] = [];

  const linePos: number[] = [];
  const lineDummyCol: number[] = [];
  const lineIdx: number[] = [];

  const kerbPos: number[] = [];
  const kerbColors: number[] = [];
  const kerbIdx: number[] = [];

  const wallPos: number[] = [];
  const wallIdx: number[] = [];

  const colPos: number[] = [];
  const colIdx: number[] = [];

  const posts: typeFencePostTransform[] = [];

  const arcSteps = 8;
  const straightTeeth = 4;
  const arcTeeth = 4;

  for (const [sx, sz] of quadrants) {
    const cx = sx * 18;
    const cz = sz * 18;
    const sharpX = sx * 12;
    const sharpZ = sz * 12;

    const aNS = Math.atan2(sz * 18 - cz, sx * 12 - cx);
    const aEW = Math.atan2(sz * 12 - cz, sx * 18 - cx);
    let diff = aEW - aNS;
    if (diff > Math.PI) diff -= 2 * Math.PI;
    if (diff < -Math.PI) diff += 2 * Math.PI;

    // corner asphalt fillet fan filling between sharp corner and curved kerb
    for (let i = 0; i < arcSteps; i++) {
      const a0 = aNS + (i / arcSteps) * diff;
      const a1 = aNS + ((i + 1) / arcSteps) * diff;
      const p0: [number, number, number] = [cx + 6 * Math.cos(a0), 0.05, cz + 6 * Math.sin(a0)];
      const p1: [number, number, number] = [cx + 6 * Math.cos(a1), 0.05, cz + 6 * Math.sin(a1)];
      const corner: [number, number, number] = [sharpX, 0.05, sharpZ];
      pushUpwardQuad(filletPos, filletDummyCol, filletIdx, corner, p0, p1, p1, [1, 1, 1]);
    }

    // continuous cyan lane line along north south arm, corner fillet, and east west arm
    pushUpwardQuad(
      linePos,
      lineDummyCol,
      lineIdx,
      [sx * 11.3, 0.06, sz * 32],
      [sx * 11.7, 0.06, sz * 32],
      [sx * 11.3, 0.06, sz * 18],
      [sx * 11.7, 0.06, sz * 18],
      [1, 1, 1],
    );
    for (let i = 0; i < arcSteps; i++) {
      const a0 = aNS + (i / arcSteps) * diff;
      const a1 = aNS + ((i + 1) / arcSteps) * diff;
      pushUpwardQuad(
        linePos,
        lineDummyCol,
        lineIdx,
        [cx + 6.7 * Math.cos(a0), 0.06, cz + 6.7 * Math.sin(a0)],
        [cx + 6.3 * Math.cos(a0), 0.06, cz + 6.3 * Math.sin(a0)],
        [cx + 6.7 * Math.cos(a1), 0.06, cz + 6.7 * Math.sin(a1)],
        [cx + 6.3 * Math.cos(a1), 0.06, cz + 6.3 * Math.sin(a1)],
        [1, 1, 1],
      );
    }
    pushUpwardQuad(
      linePos,
      lineDummyCol,
      lineIdx,
      [sx * 18, 0.06, sz * 11.3],
      [sx * 18, 0.06, sz * 11.7],
      [sx * 32, 0.06, sz * 11.3],
      [sx * 32, 0.06, sz * 11.7],
      [1, 1, 1],
    );

    // north south straight kerb run
    for (let i = 0; i < straightTeeth; i++) {
      const z0 = sz * (32 - (i / straightTeeth) * 14);
      const z1 = sz * (32 - ((i + 1) / straightTeeth) * 14);
      pushBevelKerbSegment(
        kerbPos,
        kerbColors,
        kerbIdx,
        [sx * 14.5, z0],
        [sx * 12.0, z0],
        [sx * 14.5, z1],
        [sx * 12.0, z1],
        i % 2 === 0,
      );
    }

    // curved corner fillet kerb arc
    for (let i = 0; i < arcTeeth; i++) {
      const a0 = aNS + (i / arcTeeth) * diff;
      const a1 = aNS + ((i + 1) / arcTeeth) * diff;
      pushBevelKerbSegment(
        kerbPos,
        kerbColors,
        kerbIdx,
        [cx + 3.5 * Math.cos(a0), cz + 3.5 * Math.sin(a0)],
        [cx + 6.0 * Math.cos(a0), cz + 6.0 * Math.sin(a0)],
        [cx + 3.5 * Math.cos(a1), cz + 3.5 * Math.sin(a1)],
        [cx + 6.0 * Math.cos(a1), cz + 6.0 * Math.sin(a1)],
        (straightTeeth + i) % 2 === 0,
      );
    }

    // east west straight kerb run
    for (let i = 0; i < straightTeeth; i++) {
      const x0 = sx * (18 + (i / straightTeeth) * 14);
      const x1 = sx * (18 + ((i + 1) / straightTeeth) * 14);
      pushBevelKerbSegment(
        kerbPos,
        kerbColors,
        kerbIdx,
        [x0, sz * 14.5],
        [x0, sz * 12.0],
        [x1, sz * 14.5],
        [x1, sz * 12.0],
        (straightTeeth + arcTeeth + i) % 2 === 0,
      );
    }

    // continuous apex wall and physical barrier collider following outer kerb border
    const addWallsForQuadrant = (targetPos: number[], targetIdx: number[], height: number) => {
      pushWallQuad(targetPos, targetIdx, [sx * 14.5, sz * 32], [sx * 14.5, sz * 18], height, -sx, 0);
      for (let i = 0; i < arcSteps; i++) {
        const a0 = aNS + (i / arcSteps) * diff;
        const a1 = aNS + ((i + 1) / arcSteps) * diff;
        const aMid = (a0 + a1) * 0.5;
        pushWallQuad(
          targetPos,
          targetIdx,
          [cx + 3.5 * Math.cos(a0), cz + 3.5 * Math.sin(a0)],
          [cx + 3.5 * Math.cos(a1), cz + 3.5 * Math.sin(a1)],
          height,
          Math.cos(aMid),
          Math.sin(aMid),
        );
      }
      pushWallQuad(targetPos, targetIdx, [sx * 18, sz * 14.5], [sx * 32, sz * 14.5], height, 0, -sz);
    };

    addWallsForQuadrant(wallPos, wallIdx, 0.8);
    addWallsForQuadrant(colPos, colIdx, 1.0);

    // fence posts spaced evenly along straight arms and rounded corner
    const postY = 0.52 + TRACK_GROUND_TOP_Y;
    const aMid = aNS + diff * 0.5;
    posts.push(
      { pos: [sx * 14.5, postY, sz * 32], rotY: sx > 0 ? Math.PI : 0 },
      { pos: [sx * 14.5, postY, sz * 25], rotY: sx > 0 ? Math.PI : 0 },
      { pos: [sx * 14.5, postY, sz * 18], rotY: sx > 0 ? Math.PI : 0 },
      { pos: [cx + 3.5 * Math.cos(aMid), postY, cz + 3.5 * Math.sin(aMid)], rotY: -aMid },
      { pos: [sx * 18, postY, sz * 14.5], rotY: sz > 0 ? -Math.PI / 2 : Math.PI / 2 },
      { pos: [sx * 25, postY, sz * 14.5], rotY: sz > 0 ? -Math.PI / 2 : Math.PI / 2 },
      { pos: [sx * 32, postY, sz * 14.5], rotY: sz > 0 ? -Math.PI / 2 : Math.PI / 2 },
    );
  }

  const makeGeo = (p: number[], idx: number[], c?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    if (c) g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  return {
    filletRoadGeo: makeGeo(filletPos, filletIdx),
    edgeLineGeo: makeGeo(linePos, lineIdx),
    kerbGeo: makeGeo(kerbPos, kerbIdx, kerbColors),
    barrierGeo: makeGeo(wallPos, wallIdx),
    railingColliderGeo: makeGeo(colPos, colIdx),
    posts,
  };
};

// build straight border kerbs, barrier walls, colliders, dashes, and fence posts for sloped ramps
export const buildStraightDeckGeometries = (
  length: number,
  teeth = 16,
  postCount = 8,
  outerY = TRACK_GROUND_TOP_Y,
) => {
  const halfLen = length / 2;
  const kPos: number[] = [];
  const kCol: number[] = [];
  const kIdx: number[] = [];

  for (let i = 0; i < teeth; i++) {
    const z0 = -halfLen + (i / teeth) * length;
    const z1 = -halfLen + ((i + 1) / teeth) * length;
    const isCyan = i % 2 === 0;
    pushBevelKerbSegment(kPos, kCol, kIdx, [-14.5, z0], [-12.0, z0], [-14.5, z1], [-12.0, z1], isCyan, outerY);
    pushBevelKerbSegment(kPos, kCol, kIdx, [14.5, z0], [12.0, z0], [14.5, z1], [12.0, z1], isCyan, outerY);
  }

  const makeSideWalls = (height: number) => {
    const pos: number[] = [];
    const idx: number[] = [];
    pushWallQuad(pos, idx, [14.5, -halfLen], [14.5, halfLen], height, -1, 0);
    pushWallQuad(pos, idx, [-14.5, -halfLen], [-14.5, halfLen], height, 1, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  const kerbGeo = new THREE.BufferGeometry();
  kerbGeo.setAttribute("position", new THREE.Float32BufferAttribute(kPos, 3));
  kerbGeo.setAttribute("color", new THREE.Float32BufferAttribute(kCol, 3));
  kerbGeo.setIndex(kIdx);
  kerbGeo.computeVertexNormals();

  const numDashes = 6;
  const dashStep = length / numDashes;
  const dashLen = dashStep * 0.7;
  const dashes: number[] = [];
  for (let i = 0; i < numDashes; i++) {
    dashes.push(-halfLen + (i + 0.5) * dashStep);
  }

  const postY = 0.52 + outerY;
  const posts: typeFencePostTransform[] = [];
  const postStep = length / postCount;
  for (let i = 0; i <= postCount; i++) {
    const zPos = -halfLen + i * postStep;
    posts.push({ pos: [14.5, postY, zPos], rotY: Math.PI });
    posts.push({ pos: [-14.5, postY, zPos], rotY: 0 });
  }

  return {
    kerbGeo,
    barrierGeo: makeSideWalls(0.8),
    railingColliderGeo: makeSideWalls(1.0),
    dashPositions: dashes,
    dashLength: dashLen,
    railingPosts: posts,
  };
};

// build solid under ramp structural support wedge geometry anchored to ground elevation
export const buildRampSupportWedge = (isUp: boolean, elevation = 8, length = 64) => {
  const halfLen = length / 2;
  const halfWidth = 14.5;
  const highY = elevation - 0.05;
  const baseY = TRACK_GROUND_TOP_Y;
  const lowZ = isUp ? halfLen : -halfLen;
  const highZ = isUp ? -halfLen : halfLen;

  const pos: number[] = [];
  const idx: number[] = [];

  // left and right triangular side walls
  const addTri = (x: number, flip: boolean) => {
    const b = pos.length / 3;
    pos.push(
      x, baseY, lowZ,
      x, baseY, highZ,
      x, highY, highZ,
    );
    if (flip) {
      idx.push(b, b + 2, b + 1);
    } else {
      idx.push(b, b + 1, b + 2);
    }
  };
  addTri(-halfWidth, !isUp);
  addTri(halfWidth, isUp);

  // vertical end bulkhead at elevated end spanning from ground up to bridge slab
  const bhBase = pos.length / 3;
  pos.push(
    -halfWidth, baseY, highZ,
    -halfWidth, highY, highZ,
    halfWidth, baseY, highZ,
    halfWidth, highY, highZ,
  );
  if (isUp) {
    idx.push(bhBase, bhBase + 1, bhBase + 2, bhBase + 1, bhBase + 3, bhBase + 2);
  } else {
    idx.push(bhBase, bhBase + 2, bhBase + 1, bhBase + 1, bhBase + 2, bhBase + 3);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

