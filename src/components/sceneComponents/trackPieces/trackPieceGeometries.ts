import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type typePieceId } from "./trackSockets";
import {
  buildQuadrantGeometries,
  buildRampSupportWedge,
  buildStraightDeckGeometries,
  pushBevelKerbSegment,
  pushUpwardQuad,
  TRACK_GROUND_TOP_Y,
} from "./trackPieceUtils";

export type typeRoadPieceId = Exclude<typePieceId, "empty">;

export type typeColliderTrimesh = {
  vertices: Float32Array;
  indices: Uint32Array;
};

export type typeCuboidColliderSpec = {
  halfExtents: [number, number, number];
  position: [number, number, number];
};

export type typeTrackPieceGeometryBundle = {
  asphaltGeo: THREE.BufferGeometry;
  kerbGeo: THREE.BufferGeometry;
  cyanGeo: THREE.BufferGeometry;
  yellowGeo: THREE.BufferGeometry;
  foundationGeo: THREE.BufferGeometry;
  supportGeo: THREE.BufferGeometry | null;
  steelGeo: THREE.BufferGeometry | null;
  pillarGeo: THREE.BufferGeometry | null;
  roadCollider: typeColliderTrimesh;
  supportCollider: typeColliderTrimesh | null;
  structureCuboids: typeCuboidColliderSpec[];
  postLocalMatrices: THREE.Matrix4[];
};

type typeMergePart = {
  geometry: THREE.BufferGeometry;
  matrix?: THREE.Matrix4;
};

// shared materials reused across instanced city roads and preview pieces
export const trackSharedMaterials = {
  asphalt: new THREE.MeshStandardMaterial({
    color: "#141418",
    roughness: 0.82,
    metalness: 0.15,
  }),
  kerb: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.4,
    metalness: 0.2,
  }),
  cyan: new THREE.MeshBasicMaterial({
    color: "#00f3ff",
  }),
  yellow: new THREE.MeshBasicMaterial({
    color: "#ffea00",
  }),
  foundation: new THREE.MeshStandardMaterial({
    color: "#07070a",
    roughness: 0.95,
    metalness: 0.05,
  }),
  rampSupport: new THREE.MeshStandardMaterial({
    color: "#0b0d13",
    roughness: 0.85,
    metalness: 0.25,
    side: THREE.DoubleSide,
  }),
  bridgeSteel: new THREE.MeshStandardMaterial({
    color: "#161922",
    roughness: 0.6,
    metalness: 0.75,
  }),
  bridgePillar: new THREE.MeshStandardMaterial({
    color: "#1b1e26",
    roughness: 0.55,
    metalness: 0.7,
  }),
};

const composeTransform = (
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.Matrix4 => {
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rot[0], rot[1], rot[2], "XYZ"),
  );
  mat.compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    quat,
    new THREE.Vector3(scale[0], scale[1], scale[2]),
  );
  return mat;
};

// normalize attributes and indices so heterogeneous geometries merge cleanly
const mergePartList = (
  parts: typeMergePart[],
  keepColor = false,
): THREE.BufferGeometry => {
  const prepared: THREE.BufferGeometry[] = [];

  for (const part of parts) {
    const clone = part.geometry.clone();
    if (part.matrix) {
      clone.applyMatrix4(part.matrix);
    }

    if (!clone.getAttribute("normal")) {
      clone.computeVertexNormals();
    }

    for (const attrName of Object.keys(clone.attributes)) {
      if (
        attrName !== "position" &&
        attrName !== "normal" &&
        (!keepColor || attrName !== "color")
      ) {
        clone.deleteAttribute(attrName);
      }
    }

    if (!clone.index) {
      const count = clone.getAttribute("position").count;
      const seq: number[] = [];
      for (let i = 0; i < count; i++) {
        seq.push(i);
      }
      clone.setIndex(seq);
    }

    prepared.push(clone);
  }

  const merged = mergeGeometries(prepared, false);
  for (const geo of prepared) {
    geo.dispose();
  }

  if (!merged) {
    return new THREE.BufferGeometry();
  }
  return merged;
};

// extract tight vertex and index buffers for static rapier trimesh colliders
const extractTrimeshData = (geo: THREE.BufferGeometry): typeColliderTrimesh => {
  const posAttr = geo.getAttribute("position");
  const vertices = new Float32Array(posAttr.array as Float32Array);
  const indexAttr = geo.index;
  if (indexAttr) {
    return {
      vertices,
      indices: new Uint32Array(indexAttr.array),
    };
  }
  const indices = new Uint32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    indices[i] = i;
  }
  return { vertices, indices };
};

// build local fence post transform matrix with base scale applied
const buildPostMatrix = (
  pos: [number, number, number],
  rotY: number,
  parentMatrix?: THREE.Matrix4,
): THREE.Matrix4 => {
  const local = composeTransform(pos, [0, rotY, 0], [1.4, 1.0, 1.4]);
  if (parentMatrix) {
    local.premultiply(parentMatrix);
  }
  return local;
};

// build procedural geometry helper for curved strips anchored to quadrant pivot
const createOffsetCornerStrip = (
  pivot: number,
  rInner: number,
  rOuter: number,
  yPos: number,
  segments: number,
): THREE.BufferGeometry => {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * (Math.PI / 2);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);

    positions.push(pivot - rInner * cosA, yPos, pivot - rInner * sinA);
    uvs.push(0, t);
    positions.push(pivot - rOuter * cosA, yPos, pivot - rOuter * sinA);
    uvs.push(1, t);

    if (i < segments) {
      const v0 = i * 2;
      const v1 = i * 2 + 1;
      const v2 = (i + 1) * 2;
      const v3 = (i + 1) * 2 + 1;
      indices.push(v0, v2, v1);
      indices.push(v1, v2, v3);
    }
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

// build curved annular dashed centerline geometry
const createCurvedCenterline = (
  pivot: number,
  innerRadius: number,
  outerRadius: number,
  numDashes: number,
): THREE.BufferGeometry => {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const indices: number[] = [];
  const totalAngle = Math.PI / 2;
  const step = totalAngle / numDashes;
  let vOffset = 0;

  for (let i = 0; i < numDashes; i++) {
    const aStart = i * step + step * 0.15;
    const aEnd = aStart + step * 0.7;
    const segmentsPerDash = 3;

    for (let s = 0; s <= segmentsPerDash; s++) {
      const t = s / segmentsPerDash;
      const curA = aStart + t * (aEnd - aStart);
      const cosA = Math.cos(curA);
      const sinA = Math.sin(curA);

      positions.push(pivot - innerRadius * cosA, 0.065, pivot - innerRadius * sinA);
      positions.push(pivot - outerRadius * cosA, 0.065, pivot - outerRadius * sinA);

      if (s < segmentsPerDash) {
        const v0 = vOffset + s * 2;
        const v1 = vOffset + s * 2 + 1;
        const v2 = vOffset + (s + 1) * 2;
        const v3 = vOffset + (s + 1) * 2 + 1;
        indices.push(v0, v2, v1);
        indices.push(v1, v2, v3);
      }
    }
    vOffset += (segmentsPerDash + 1) * 2;
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

// build circular arc bevel kerb sloping down to ground
const createArcKerb = (
  pivot: number,
  apexRadius: number,
  roadRadius: number,
  teeth: number,
  isOuter: boolean,
): THREE.BufferGeometry => {
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const step = (Math.PI / 2) / teeth;
  const skirtBottomY = TRACK_GROUND_TOP_Y - 0.04;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = (i + 1) * step;
    const isCyan = i % 2 === 0;
    const r = isCyan ? 0.0 : 1.0;
    const g = isCyan ? 0.95 : 0.0;
    const b = 1.0;

    const baseIdx = pos.length / 3;
    pos.push(pivot - apexRadius * Math.cos(a0), TRACK_GROUND_TOP_Y, pivot - apexRadius * Math.sin(a0));
    pos.push(pivot - roadRadius * Math.cos(a0), 0.055, pivot - roadRadius * Math.sin(a0));
    pos.push(pivot - apexRadius * Math.cos(a1), TRACK_GROUND_TOP_Y, pivot - apexRadius * Math.sin(a1));
    pos.push(pivot - roadRadius * Math.cos(a1), 0.055, pivot - roadRadius * Math.sin(a1));

    for (let c = 0; c < 4; c++) {
      colors.push(r, g, b);
    }

    if (isOuter) {
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
      indices.push(baseIdx + 1, baseIdx + 3, baseIdx + 2);
    } else {
      indices.push(baseIdx, baseIdx + 2, baseIdx + 1);
      indices.push(baseIdx + 1, baseIdx + 2, baseIdx + 3);
    }

    const backIdx = pos.length / 3;
    pos.push(pivot - apexRadius * Math.cos(a0), TRACK_GROUND_TOP_Y, pivot - apexRadius * Math.sin(a0));
    pos.push(pivot - apexRadius * Math.cos(a0), skirtBottomY, pivot - apexRadius * Math.sin(a0));
    pos.push(pivot - apexRadius * Math.cos(a1), TRACK_GROUND_TOP_Y, pivot - apexRadius * Math.sin(a1));
    pos.push(pivot - apexRadius * Math.cos(a1), skirtBottomY, pivot - apexRadius * Math.sin(a1));

    for (let c = 0; c < 4; c++) {
      colors.push(r * 0.7, g * 0.7, b * 0.7);
    }

    if (isOuter) {
      indices.push(backIdx, backIdx + 2, backIdx + 1);
      indices.push(backIdx + 1, backIdx + 2, backIdx + 3);
    } else {
      indices.push(backIdx, backIdx + 1, backIdx + 2);
      indices.push(backIdx + 1, backIdx + 3, backIdx + 2);
    }
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

// build flat foundation plane transformed to piece ground elevation
const buildFoundation = (width: number, depth: number): THREE.BufferGeometry => {
  const plane = new THREE.PlaneGeometry(width, depth);
  const merged = mergePartList([
    {
      geometry: plane,
      matrix: composeTransform([0, TRACK_GROUND_TOP_Y, 0], [-Math.PI / 2, 0, 0]),
    },
  ]);
  plane.dispose();
  return merged;
};

const finalizeBundle = (params: {
  asphaltParts: typeMergePart[];
  kerbParts: typeMergePart[];
  cyanParts: typeMergePart[];
  yellowParts: typeMergePart[];
  foundationSize: [number, number];
  supportParts?: typeMergePart[];
  steelParts?: typeMergePart[];
  pillarParts?: typeMergePart[];
  structureCuboids?: typeCuboidColliderSpec[];
  postLocalMatrices: THREE.Matrix4[];
}): typeTrackPieceGeometryBundle => {
  const asphaltGeo = mergePartList(params.asphaltParts, false);
  const kerbGeo = mergePartList(params.kerbParts, true);
  const cyanGeo = mergePartList(params.cyanParts, false);
  const yellowGeo = mergePartList(params.yellowParts, false);
  const foundationGeo = buildFoundation(params.foundationSize[0], params.foundationSize[1]);
  const supportGeo =
    params.supportParts && params.supportParts.length > 0
      ? mergePartList(params.supportParts, false)
      : null;
  const steelGeo =
    params.steelParts && params.steelParts.length > 0
      ? mergePartList(params.steelParts, false)
      : null;
  const pillarGeo =
    params.pillarParts && params.pillarParts.length > 0
      ? mergePartList(params.pillarParts, false)
      : null;

  const roadColliderGeo = mergePartList(
    [{ geometry: asphaltGeo }, { geometry: kerbGeo }],
    false,
  );
  const roadCollider = extractTrimeshData(roadColliderGeo);
  roadColliderGeo.dispose();

  const supportCollider = supportGeo ? extractTrimeshData(supportGeo) : null;

  return {
    asphaltGeo,
    kerbGeo,
    cyanGeo,
    yellowGeo,
    foundationGeo,
    supportGeo,
    steelGeo,
    pillarGeo,
    roadCollider,
    supportCollider,
    structureCuboids: params.structureCuboids ?? [],
    postLocalMatrices: params.postLocalMatrices,
  };
};

// build geometry bundle for straight piece
const buildStraightBundle = (): typeTrackPieceGeometryBundle => {
  const roadBox = new THREE.BoxGeometry(24, 0.1, 64);
  const edgePlane = new THREE.PlaneGeometry(0.4, 64);
  const deck = buildStraightDeckGeometries(64, 16, 8, TRACK_GROUND_TOP_Y);
  const dashPlane = new THREE.PlaneGeometry(0.4, deck.dashLength);

  const cyanParts: typeMergePart[] = [
    {
      geometry: edgePlane,
      matrix: composeTransform([-11.5, 0.06, 0], [-Math.PI / 2, 0, 0]),
    },
    {
      geometry: edgePlane,
      matrix: composeTransform([11.5, 0.06, 0], [-Math.PI / 2, 0, 0]),
    },
  ];
  const yellowParts: typeMergePart[] = deck.dashPositions.map((zPos) => ({
    geometry: dashPlane,
    matrix: composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0]),
  }));
  const postLocalMatrices = deck.railingPosts.map((p) => buildPostMatrix(p.pos, p.rotY));

  const bundle = finalizeBundle({
    asphaltParts: [{ geometry: roadBox }],
    kerbParts: [{ geometry: deck.kerbGeo }],
    cyanParts,
    yellowParts,
    foundationSize: [64, 64],
    postLocalMatrices,
  });

  roadBox.dispose();
  edgePlane.dispose();
  dashPlane.dispose();
  deck.kerbGeo.dispose();
  deck.barrierGeo.dispose();
  deck.railingColliderGeo.dispose();
  return bundle;
};

// build geometry bundle for curved corner piece
const buildCurveBundle = (params: {
  pivot: number;
  rInner: number;
  rOuter: number;
  segments: number;
  dashCount: number;
  kerbTeeth: number;
  postCount: number;
  foundationSize: [number, number];
}): typeTrackPieceGeometryBundle => {
  const { pivot, rInner, rOuter, segments, dashCount, kerbTeeth, postCount, foundationSize } = params;
  const road = createOffsetCornerStrip(pivot, rInner, rOuter, 0.05, segments);
  const innerLine = createOffsetCornerStrip(pivot, rInner + 0.3, rInner + 0.7, 0.06, segments);
  const outerLine = createOffsetCornerStrip(pivot, rOuter - 0.7, rOuter - 0.3, 0.06, segments);
  const centerline = createCurvedCenterline(
    pivot,
    (rInner + rOuter) * 0.5 - 0.2,
    (rInner + rOuter) * 0.5 + 0.2,
    dashCount,
  );
  const innerKerb = createArcKerb(pivot, rInner - 2.5, rInner, kerbTeeth, false);
  const outerKerb = createArcKerb(pivot, rOuter + 2.5, rOuter, kerbTeeth, true);

  const postY = 0.52 + TRACK_GROUND_TOP_Y;
  const postLocalMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i <= postCount; i++) {
    const a = (i / postCount) * (Math.PI / 2);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    postLocalMatrices.push(
      buildPostMatrix([pivot - (rOuter + 2.5) * cosA, postY, pivot - (rOuter + 2.5) * sinA], -a),
      buildPostMatrix([pivot - (rInner - 2.5) * cosA, postY, pivot - (rInner - 2.5) * sinA], -a),
    );
  }

  const bundle = finalizeBundle({
    asphaltParts: [{ geometry: road }],
    kerbParts: [{ geometry: innerKerb }, { geometry: outerKerb }],
    cyanParts: [{ geometry: innerLine }, { geometry: outerLine }],
    yellowParts: [{ geometry: centerline }],
    foundationSize,
    postLocalMatrices,
  });

  road.dispose();
  innerLine.dispose();
  outerLine.dispose();
  centerline.dispose();
  innerKerb.dispose();
  outerKerb.dispose();
  return bundle;
};

// evaluate smooth chicane centerline and perpendicular right vector
const sampleChicaneFrame = (t: number) => {
  const amp = 15.0;
  const pt = (u: number): [number, number] => [
    amp * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u),
    64 - 128 * u,
  ];
  const dt = 0.0001;
  const [x0, z0] = pt(Math.max(0, t - dt));
  const [x1, z1] = pt(Math.min(1, t + dt));
  let tx = x1 - x0;
  let tz = z1 - z0;
  const len = Math.hypot(tx, tz);
  tx /= len;
  tz /= len;
  const rx = -tz;
  const rz = tx;
  const [x, z] = pt(t);
  return { x, z, tx, tz, rx, rz };
};

// build geometry bundle for s chicane piece
const buildChicaneBundle = (): typeTrackPieceGeometryBundle => {
  const roadSegments = 48;
  const roadPos: number[] = [];
  const roadCol: number[] = [];
  const roadIdx: number[] = [];
  const linePos: number[] = [];
  const lineCol: number[] = [];
  const lineIdx: number[] = [];

  for (let i = 0; i < roadSegments; i++) {
    const f0 = sampleChicaneFrame(i / roadSegments);
    const f1 = sampleChicaneFrame((i + 1) / roadSegments);

    pushUpwardQuad(
      roadPos,
      roadCol,
      roadIdx,
      [f0.x - 12 * f0.rx, 0.05, f0.z - 12 * f0.rz],
      [f0.x + 12 * f0.rx, 0.05, f0.z + 12 * f0.rz],
      [f1.x - 12 * f1.rx, 0.05, f1.z - 12 * f1.rz],
      [f1.x + 12 * f1.rx, 0.05, f1.z + 12 * f1.rz],
      [1, 1, 1],
    );
    pushUpwardQuad(
      linePos,
      lineCol,
      lineIdx,
      [f0.x - 11.7 * f0.rx, 0.06, f0.z - 11.7 * f0.rz],
      [f0.x - 11.3 * f0.rx, 0.06, f0.z - 11.3 * f0.rz],
      [f1.x - 11.7 * f1.rx, 0.06, f1.z - 11.7 * f1.rz],
      [f1.x - 11.3 * f1.rx, 0.06, f1.z - 11.3 * f1.rz],
      [1, 1, 1],
    );
    pushUpwardQuad(
      linePos,
      lineCol,
      lineIdx,
      [f0.x + 11.3 * f0.rx, 0.06, f0.z + 11.3 * f0.rz],
      [f0.x + 11.7 * f0.rx, 0.06, f0.z + 11.7 * f0.rz],
      [f1.x + 11.3 * f1.rx, 0.06, f1.z + 11.3 * f1.rz],
      [f1.x + 11.7 * f1.rx, 0.06, f1.z + 11.7 * f1.rz],
      [1, 1, 1],
    );
  }

  const cPos: number[] = [];
  const cCol: number[] = [];
  const cIdx: number[] = [];
  const numDashes = 12;
  const dashStep = 1 / numDashes;
  for (let i = 0; i < numDashes; i++) {
    const tStart = i * dashStep + dashStep * 0.15;
    const tEnd = tStart + dashStep * 0.7;
    for (let s = 0; s < 3; s++) {
      const f0 = sampleChicaneFrame(tStart + (s / 3) * (tEnd - tStart));
      const f1 = sampleChicaneFrame(tStart + ((s + 1) / 3) * (tEnd - tStart));
      pushUpwardQuad(
        cPos,
        cCol,
        cIdx,
        [f0.x - 0.2 * f0.rx, 0.065, f0.z - 0.2 * f0.rz],
        [f0.x + 0.2 * f0.rx, 0.065, f0.z + 0.2 * f0.rz],
        [f1.x - 0.2 * f1.rx, 0.065, f1.z - 0.2 * f1.rz],
        [f1.x + 0.2 * f1.rx, 0.065, f1.z + 0.2 * f1.rz],
        [1, 1, 1],
      );
    }
  }

  const kerbPos: number[] = [];
  const kerbCol: number[] = [];
  const kerbIdx: number[] = [];
  const kerbTeeth = 32;
  for (let i = 0; i < kerbTeeth; i++) {
    const f0 = sampleChicaneFrame(i / kerbTeeth);
    const f1 = sampleChicaneFrame((i + 1) / kerbTeeth);
    const isCyan = i % 2 === 0;
    pushBevelKerbSegment(
      kerbPos,
      kerbCol,
      kerbIdx,
      [f0.x - 14.5 * f0.rx, f0.z - 14.5 * f0.rz],
      [f0.x - 12.0 * f0.rx, f0.z - 12.0 * f0.rz],
      [f1.x - 14.5 * f1.rx, f1.z - 14.5 * f1.rz],
      [f1.x - 12.0 * f1.rx, f1.z - 12.0 * f1.rz],
      isCyan,
    );
    pushBevelKerbSegment(
      kerbPos,
      kerbCol,
      kerbIdx,
      [f0.x + 14.5 * f0.rx, f0.z + 14.5 * f0.rz],
      [f0.x + 12.0 * f0.rx, f0.z + 12.0 * f0.rz],
      [f1.x + 14.5 * f1.rx, f1.z + 14.5 * f1.rz],
      [f1.x + 12.0 * f1.rx, f1.z + 12.0 * f1.rz],
      isCyan,
    );
  }

  const postY = 0.52 + TRACK_GROUND_TOP_Y;
  const postLocalMatrices: THREE.Matrix4[] = [];
  const postCount = 16;
  for (let i = 0; i <= postCount; i++) {
    const f = sampleChicaneFrame(i / postCount);
    const yaw = Math.atan2(f.rx, f.rz);
    postLocalMatrices.push(
      buildPostMatrix([f.x - 14.5 * f.rx, postY, f.z - 14.5 * f.rz], yaw - Math.PI / 2),
      buildPostMatrix([f.x + 14.5 * f.rx, postY, f.z + 14.5 * f.rz], yaw + Math.PI / 2),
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

  const roadGeo = makeGeo(roadPos, roadIdx);
  const lineGeo = makeGeo(linePos, lineIdx);
  const centerGeo = makeGeo(cPos, cIdx);
  const kerbGeo = makeGeo(kerbPos, kerbIdx, kerbCol);

  const bundle = finalizeBundle({
    asphaltParts: [{ geometry: roadGeo }],
    kerbParts: [{ geometry: kerbGeo }],
    cyanParts: [{ geometry: lineGeo }],
    yellowParts: [{ geometry: centerGeo }],
    foundationSize: [64, 128],
    postLocalMatrices,
  });

  roadGeo.dispose();
  lineGeo.dispose();
  centerGeo.dispose();
  kerbGeo.dispose();
  return bundle;
};

// build geometry bundle for t junction piece
const buildTJunctionBundle = (): typeTrackPieceGeometryBundle => {
  const eastCorners = buildQuadrantGeometries([
    [1, -1],
    [1, 1],
  ]);

  const wkPos: number[] = [];
  const wkCol: number[] = [];
  const wkIdx: number[] = [];
  const westTeeth = 16;
  const step = 64 / westTeeth;
  for (let i = 0; i < westTeeth; i++) {
    const z0 = -32 + i * step;
    const z1 = -32 + (i + 1) * step;
    pushBevelKerbSegment(wkPos, wkCol, wkIdx, [-14.5, z0], [-12.0, z0], [-14.5, z1], [-12.0, z1], i % 2 === 0);
  }
  const wkGeo = new THREE.BufferGeometry();
  wkGeo.setAttribute("position", new THREE.Float32BufferAttribute(wkPos, 3));
  wkGeo.setAttribute("color", new THREE.Float32BufferAttribute(wkCol, 3));
  wkGeo.setIndex(wkIdx);
  wkGeo.computeVertexNormals();

  const postY = 0.52 + TRACK_GROUND_TOP_Y;
  const postLocalMatrices: THREE.Matrix4[] = eastCorners.posts.map((p) => buildPostMatrix(p.pos, p.rotY));
  for (let i = 0; i <= 8; i++) {
    postLocalMatrices.push(buildPostMatrix([-14.5, postY, -32 + i * 8], 0));
  }

  const nsBox = new THREE.BoxGeometry(24, 0.1, 64);
  const eastBox = new THREE.BoxGeometry(20, 0.1, 24);
  const westLine = new THREE.PlaneGeometry(0.4, 64);
  const dashLen = (64 / 6) * 0.7;
  const dashPlane = new THREE.PlaneGeometry(0.4, dashLen);
  const nsDashes = [-26.67, -16, 16, 26.67];
  const ewDashes = [16, 26.67];

  const yellowParts: typeMergePart[] = [
    ...nsDashes.map((zPos) => ({
      geometry: dashPlane,
      matrix: composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0]),
    })),
    ...ewDashes.map((xPos) => ({
      geometry: dashPlane,
      matrix: composeTransform([xPos, 0.065, 0], [-Math.PI / 2, 0, Math.PI / 2]),
    })),
  ];

  const bundle = finalizeBundle({
    asphaltParts: [
      { geometry: nsBox },
      { geometry: eastBox, matrix: composeTransform([22, 0, 0]) },
      { geometry: eastCorners.filletRoadGeo },
    ],
    kerbParts: [{ geometry: eastCorners.kerbGeo }, { geometry: wkGeo }],
    cyanParts: [
      { geometry: westLine, matrix: composeTransform([-11.5, 0.06, 0], [-Math.PI / 2, 0, 0]) },
      { geometry: eastCorners.edgeLineGeo },
    ],
    yellowParts,
    foundationSize: [64, 64],
    postLocalMatrices,
  });

  nsBox.dispose();
  eastBox.dispose();
  westLine.dispose();
  dashPlane.dispose();
  wkGeo.dispose();
  eastCorners.filletRoadGeo.dispose();
  eastCorners.edgeLineGeo.dispose();
  eastCorners.kerbGeo.dispose();
  eastCorners.barrierGeo.dispose();
  eastCorners.railingColliderGeo.dispose();
  return bundle;
};

// build geometry bundle for crossroad piece
const buildCrossroadBundle = (): typeTrackPieceGeometryBundle => {
  const geom = buildQuadrantGeometries([
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ]);

  const nsBox = new THREE.BoxGeometry(24, 0.1, 64);
  const ewBox = new THREE.BoxGeometry(20, 0.1, 24);
  const dashLen = (64 / 6) * 0.7;
  const dashPlane = new THREE.PlaneGeometry(0.4, dashLen);
  const armDashes = [-26.67, -16, 16, 26.67];

  const yellowParts: typeMergePart[] = [
    ...armDashes.map((zPos) => ({
      geometry: dashPlane,
      matrix: composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0]),
    })),
    ...armDashes.map((xPos) => ({
      geometry: dashPlane,
      matrix: composeTransform([xPos, 0.065, 0], [-Math.PI / 2, 0, Math.PI / 2]),
    })),
  ];

  const bundle = finalizeBundle({
    asphaltParts: [
      { geometry: nsBox },
      { geometry: ewBox, matrix: composeTransform([-22, 0, 0]) },
      { geometry: ewBox, matrix: composeTransform([22, 0, 0]) },
      { geometry: geom.filletRoadGeo },
    ],
    kerbParts: [{ geometry: geom.kerbGeo }],
    cyanParts: [{ geometry: geom.edgeLineGeo }],
    yellowParts,
    foundationSize: [64, 64],
    postLocalMatrices: geom.posts.map((p) => buildPostMatrix(p.pos, p.rotY)),
  });

  nsBox.dispose();
  ewBox.dispose();
  dashPlane.dispose();
  geom.filletRoadGeo.dispose();
  geom.edgeLineGeo.dispose();
  geom.kerbGeo.dispose();
  geom.barrierGeo.dispose();
  geom.railingColliderGeo.dispose();
  return bundle;
};

// build geometry bundle for dead end turnaround piece
const buildDeadEndBundle = (): typeTrackPieceGeometryBundle => {
  const bulbCenterZ = -8;
  const bulbRadius = 20;
  const apexRadius = 22.5;
  const seamZRoad = 8;
  const seamZApex = bulbCenterZ + Math.sqrt(apexRadius * apexRadius - 14.5 * 14.5);

  const aStart = Math.atan2(16, 12);
  const aEnd = -Math.PI - aStart;
  const aApexStart = Math.atan2(seamZApex - bulbCenterZ, 14.5);
  const aApexEnd = -Math.PI - aApexStart;

  const linePos: number[] = [];
  const lineCol: number[] = [];
  const lineIdx: number[] = [];

  pushUpwardQuad(linePos, lineCol, lineIdx, [11.3, 0.06, 32], [11.7, 0.06, 32], [11.3, 0.06, seamZRoad], [11.7, 0.06, seamZRoad], [1, 1, 1]);
  pushUpwardQuad(linePos, lineCol, lineIdx, [-11.7, 0.06, 32], [-11.3, 0.06, 32], [-11.7, 0.06, seamZRoad], [-11.3, 0.06, seamZRoad], [1, 1, 1]);

  const arcSegments = 48;
  for (let i = 0; i < arcSegments; i++) {
    const a0 = aStart + (i / arcSegments) * (aEnd - aStart);
    const a1 = aStart + ((i + 1) / arcSegments) * (aEnd - aStart);
    pushUpwardQuad(
      linePos,
      lineCol,
      lineIdx,
      [19.7 * Math.cos(a0), 0.06, bulbCenterZ + 19.7 * Math.sin(a0)],
      [19.3 * Math.cos(a0), 0.06, bulbCenterZ + 19.3 * Math.sin(a0)],
      [19.7 * Math.cos(a1), 0.06, bulbCenterZ + 19.7 * Math.sin(a1)],
      [19.3 * Math.cos(a1), 0.06, bulbCenterZ + 19.3 * Math.sin(a1)],
      [1, 1, 1],
    );
  }

  const kerbPos: number[] = [];
  const kerbCol: number[] = [];
  const kerbIdx: number[] = [];
  const entryTeeth = 6;
  for (let i = 0; i < entryTeeth; i++) {
    const t0 = i / entryTeeth;
    const t1 = (i + 1) / entryTeeth;
    const zr0 = 32 - t0 * (32 - seamZRoad);
    const zr1 = 32 - t1 * (32 - seamZRoad);
    const za0 = 32 - t0 * (32 - seamZApex);
    const za1 = 32 - t1 * (32 - seamZApex);
    pushBevelKerbSegment(kerbPos, kerbCol, kerbIdx, [14.5, za0], [12.0, zr0], [14.5, za1], [12.0, zr1], i % 2 === 0);
    pushBevelKerbSegment(kerbPos, kerbCol, kerbIdx, [-14.5, za0], [-12.0, zr0], [-14.5, za1], [-12.0, zr1], i % 2 === 0);
  }

  const bulbTeeth = 24;
  for (let i = 0; i < bulbTeeth; i++) {
    const t0 = i / bulbTeeth;
    const t1 = (i + 1) / bulbTeeth;
    const ar0 = aStart + t0 * (aEnd - aStart);
    const ar1 = aStart + t1 * (aEnd - aStart);
    const aa0 = aApexStart + t0 * (aApexEnd - aApexStart);
    const aa1 = aApexStart + t1 * (aApexEnd - aApexStart);
    pushBevelKerbSegment(
      kerbPos,
      kerbCol,
      kerbIdx,
      [apexRadius * Math.cos(aa0), bulbCenterZ + apexRadius * Math.sin(aa0)],
      [bulbRadius * Math.cos(ar0), bulbCenterZ + bulbRadius * Math.sin(ar0)],
      [apexRadius * Math.cos(aa1), bulbCenterZ + apexRadius * Math.sin(aa1)],
      [bulbRadius * Math.cos(ar1), bulbCenterZ + bulbRadius * Math.sin(ar1)],
      (entryTeeth + i) % 2 === 0,
    );
  }

  const cPos: number[] = [];
  const cCol: number[] = [];
  const cIdx: number[] = [];
  const turnDashes = 8;
  const turnStep = (Math.PI * 2) / turnDashes;
  for (let i = 0; i < turnDashes; i++) {
    const t0 = i * turnStep + turnStep * 0.15;
    const t1 = t0 + turnStep * 0.7;
    for (let s = 0; s < 3; s++) {
      const s0 = t0 + (s / 3) * (t1 - t0);
      const s1 = t0 + ((s + 1) / 3) * (t1 - t0);
      pushUpwardQuad(
        cPos,
        cCol,
        cIdx,
        [10.2 * Math.cos(s0), 0.065, bulbCenterZ - 10.2 * Math.sin(s0)],
        [9.8 * Math.cos(s0), 0.065, bulbCenterZ - 9.8 * Math.sin(s0)],
        [10.2 * Math.cos(s1), 0.065, bulbCenterZ - 10.2 * Math.sin(s1)],
        [9.8 * Math.cos(s1), 0.065, bulbCenterZ - 9.8 * Math.sin(s1)],
        [1, 1, 1],
      );
    }
  }

  const postY = 0.52 + TRACK_GROUND_TOP_Y;
  const postLocalMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i <= 3; i++) {
    const zPos = 32 - (i / 3) * (32 - seamZApex);
    postLocalMatrices.push(
      buildPostMatrix([14.5, postY, zPos], Math.PI),
      buildPostMatrix([-14.5, postY, zPos], 0),
    );
  }
  const bulbPosts = 12;
  for (let i = 1; i < bulbPosts; i++) {
    const a = aApexStart + (i / bulbPosts) * (aApexEnd - aApexStart);
    postLocalMatrices.push(
      buildPostMatrix([apexRadius * Math.cos(a), postY, bulbCenterZ + apexRadius * Math.sin(a)], -a),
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

  const entryBox = new THREE.BoxGeometry(24, 0.1, 24);
  const bulbCyl = new THREE.CylinderGeometry(20, 20, 0.1, 48);
  const edgeGeo = makeGeo(linePos, lineIdx);
  const kerbGeo = makeGeo(kerbPos, kerbIdx, kerbCol);
  const centerTurnGeo = makeGeo(cPos, cIdx);
  const dashLen = (64 / 6) * 0.7;
  const dashPlane = new THREE.PlaneGeometry(0.4, dashLen);

  const bundle = finalizeBundle({
    asphaltParts: [
      { geometry: entryBox, matrix: composeTransform([0, 0, 20]) },
      { geometry: bulbCyl, matrix: composeTransform([0, -0.001, -8]) },
    ],
    kerbParts: [{ geometry: kerbGeo }],
    cyanParts: [{ geometry: edgeGeo }],
    yellowParts: [
      { geometry: centerTurnGeo },
      ...[16, 26.67].map((zPos) => ({
        geometry: dashPlane,
        matrix: composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0]),
      })),
    ],
    foundationSize: [64, 64],
    postLocalMatrices,
  });

  entryBox.dispose();
  bulbCyl.dispose();
  edgeGeo.dispose();
  kerbGeo.dispose();
  centerTurnGeo.dispose();
  dashPlane.dispose();
  return bundle;
};

// build geometry bundle for sloped ramp piece
const buildRampBundle = (isUp: boolean): typeTrackPieceGeometryBundle => {
  const rampElevation = 8;
  const rampLength = 64;
  const slopeAngle = (isUp ? 1 : -1) * Math.atan2(rampElevation, rampLength);
  const hypotenuse = Math.sqrt(rampElevation * rampElevation + rampLength * rampLength);

  const deckMatrix = composeTransform([0, rampElevation / 2, 0], [slopeAngle, 0, 0]);
  const deck = buildStraightDeckGeometries(hypotenuse, 16, 8, -0.05);
  const supportGeo = buildRampSupportWedge(isUp, rampElevation, rampLength);
  const roadBox = new THREE.BoxGeometry(24, 0.1, hypotenuse);
  const edgePlane = new THREE.PlaneGeometry(0.4, hypotenuse);
  const dashPlane = new THREE.PlaneGeometry(0.4, deck.dashLength);

  const combineWithDeck = (localMat: THREE.Matrix4) => localMat.clone().premultiply(deckMatrix);

  const cyanParts: typeMergePart[] = [
    {
      geometry: edgePlane,
      matrix: combineWithDeck(composeTransform([-11.5, 0.06, 0], [-Math.PI / 2, 0, 0])),
    },
    {
      geometry: edgePlane,
      matrix: combineWithDeck(composeTransform([11.5, 0.06, 0], [-Math.PI / 2, 0, 0])),
    },
  ];
  const yellowParts: typeMergePart[] = deck.dashPositions.map((zPos) => ({
    geometry: dashPlane,
    matrix: combineWithDeck(composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0])),
  }));
  const postLocalMatrices = deck.railingPosts.map((p) => buildPostMatrix(p.pos, p.rotY, deckMatrix));

  const bundle = finalizeBundle({
    asphaltParts: [{ geometry: roadBox, matrix: deckMatrix }],
    kerbParts: [{ geometry: deck.kerbGeo, matrix: deckMatrix }],
    cyanParts,
    yellowParts,
    foundationSize: [64, 64],
    supportParts: [{ geometry: supportGeo }],
    postLocalMatrices,
  });

  roadBox.dispose();
  edgePlane.dispose();
  dashPlane.dispose();
  supportGeo.dispose();
  deck.kerbGeo.dispose();
  deck.barrierGeo.dispose();
  deck.railingColliderGeo.dispose();
  return bundle;
};

// build geometry bundle for two level overpass bridge piece
const buildOverpassBundle = (): typeTrackPieceGeometryBundle => {
  const deckElevation = 8;
  const lower = buildStraightDeckGeometries(64, 16, 8, TRACK_GROUND_TOP_Y);
  const upper = buildStraightDeckGeometries(64, 16, 8, -0.05);

  const lowerMatrix = composeTransform([0, 0, 0], [0, Math.PI / 2, 0]);
  const upperMatrix = composeTransform([0, deckElevation, 0]);
  const roadBox = new THREE.BoxGeometry(24, 0.1, 64);
  const edgePlane = new THREE.PlaneGeometry(0.4, 64);
  const lowDashPlane = new THREE.PlaneGeometry(0.4, lower.dashLength);
  const highDashPlane = new THREE.PlaneGeometry(0.4, upper.dashLength);

  const slabBox = new THREE.BoxGeometry(29, 0.6, 64);
  const girderBox = new THREE.BoxGeometry(36, 0.7, 1.8);
  const pillarBox = new THREE.BoxGeometry(2.2, 7.8, 2.2);

  const pillarPositions: [number, number, number][] = [
    [-17, 3.7, -17],
    [17, 3.7, -17],
    [-17, 3.7, 17],
    [17, 3.7, 17],
  ];

  const combine = (parent: THREE.Matrix4, local: THREE.Matrix4) => local.clone().premultiply(parent);

  const postLocalMatrices: THREE.Matrix4[] = [
    ...lower.railingPosts.map((p) => buildPostMatrix(p.pos, p.rotY, lowerMatrix)),
    ...upper.railingPosts.map((p) => buildPostMatrix(p.pos, p.rotY, upperMatrix)),
  ];

  const structureCuboids: typeCuboidColliderSpec[] = [
    { halfExtents: [14.5, 0.3, 32], position: [0, deckElevation - 0.35, 0] },
    ...pillarPositions.map((pos): typeCuboidColliderSpec => ({
      halfExtents: [1.1, 3.9, 1.1],
      position: pos,
    })),
    { halfExtents: [18, 0.35, 0.9], position: [0, 7.25, -17] },
    { halfExtents: [18, 0.35, 0.9], position: [0, 7.25, 17] },
  ];

  const bundle = finalizeBundle({
    asphaltParts: [
      { geometry: roadBox, matrix: lowerMatrix },
      { geometry: roadBox, matrix: upperMatrix },
    ],
    kerbParts: [
      { geometry: lower.kerbGeo, matrix: lowerMatrix },
      { geometry: upper.kerbGeo, matrix: upperMatrix },
    ],
    cyanParts: [
      { geometry: edgePlane, matrix: combine(lowerMatrix, composeTransform([-11.5, 0.06, 0], [-Math.PI / 2, 0, 0])) },
      { geometry: edgePlane, matrix: combine(lowerMatrix, composeTransform([11.5, 0.06, 0], [-Math.PI / 2, 0, 0])) },
      { geometry: edgePlane, matrix: combine(upperMatrix, composeTransform([-11.5, 0.06, 0], [-Math.PI / 2, 0, 0])) },
      { geometry: edgePlane, matrix: combine(upperMatrix, composeTransform([11.5, 0.06, 0], [-Math.PI / 2, 0, 0])) },
    ],
    yellowParts: [
      ...lower.dashPositions.map((zPos) => ({
        geometry: lowDashPlane,
        matrix: combine(lowerMatrix, composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0])),
      })),
      ...upper.dashPositions.map((zPos) => ({
        geometry: highDashPlane,
        matrix: combine(upperMatrix, composeTransform([0, 0.065, zPos], [-Math.PI / 2, 0, 0])),
      })),
    ],
    foundationSize: [64, 64],
    steelParts: [
      { geometry: slabBox, matrix: composeTransform([0, deckElevation - 0.35, 0]) },
      { geometry: girderBox, matrix: composeTransform([0, 7.25, -17]) },
      { geometry: girderBox, matrix: composeTransform([0, 7.25, 17]) },
    ],
    pillarParts: pillarPositions.map((pos) => ({
      geometry: pillarBox,
      matrix: composeTransform(pos),
    })),
    structureCuboids,
    postLocalMatrices,
  });

  roadBox.dispose();
  edgePlane.dispose();
  lowDashPlane.dispose();
  highDashPlane.dispose();
  slabBox.dispose();
  girderBox.dispose();
  pillarBox.dispose();
  lower.kerbGeo.dispose();
  lower.barrierGeo.dispose();
  lower.railingColliderGeo.dispose();
  upper.kerbGeo.dispose();
  upper.barrierGeo.dispose();
  upper.railingColliderGeo.dispose();
  return bundle;
};

const bundleCache: Partial<Record<typeRoadPieceId, typeTrackPieceGeometryBundle>> = {};

// return lazily cached merged geometry bundle for a modular track piece archetype
export const getTrackPieceBundle = (pieceId: typeRoadPieceId): typeTrackPieceGeometryBundle => {
  const existing = bundleCache[pieceId];
  if (existing) return existing;

  let built: typeTrackPieceGeometryBundle;
  switch (pieceId) {
    case "straight":
      built = buildStraightBundle();
      break;
    case "corner":
      built = buildCurveBundle({
        pivot: 32,
        rInner: 20,
        rOuter: 44,
        segments: 36,
        dashCount: 5,
        kerbTeeth: 12,
        postCount: 6,
        foundationSize: [64, 64],
      });
      break;
    case "curve2x2":
      built = buildCurveBundle({
        pivot: 64,
        rInner: 84,
        rOuter: 108,
        segments: 48,
        dashCount: 14,
        kerbTeeth: 32,
        postCount: 16,
        foundationSize: [128, 128],
      });
      break;
    case "chicane":
      built = buildChicaneBundle();
      break;
    case "tJunction":
      built = buildTJunctionBundle();
      break;
    case "crossroad":
      built = buildCrossroadBundle();
      break;
    case "deadEnd":
      built = buildDeadEndBundle();
      break;
    case "rampUp":
      built = buildRampBundle(true);
      break;
    case "rampDown":
      built = buildRampBundle(false);
      break;
    case "overpassBridge":
      built = buildOverpassBundle();
      break;
  }

  bundleCache[pieceId] = built;
  return built;
};
