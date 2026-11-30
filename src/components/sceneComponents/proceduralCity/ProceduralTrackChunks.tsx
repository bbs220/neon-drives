import { Fragment, memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { CuboidCollider, RigidBody, TrimeshCollider } from "@react-three/rapier";
import { useTweakpane } from "../../../hooks/useTweakpane";
import { propSet } from "../../../utils/assetpaths";
import { respawnValues } from "../../../constants/vehicleConstants";
import { worldConstants } from "../../../constants/worldConstants";
import type { typeActiveChunk } from "./worker/chunk.worker";
import FencePostsInstanced from "../trackPieces/FencePostsInstanced";
import {
  getTrackPieceBundle,
  trackSharedMaterials,
  type typeRoadPieceId,
} from "../trackPieces/trackPieceGeometries";
import { extractFenceParts } from "../trackPieces/trackPieceUtils";
import type { typeSolvedPlacement } from "../trackPieces/wfcSolver";

type typeCuratedPropKey =
  | "lampPost"
  | "roadsidePlant"
  | "pottedPlant"
  | "blobTree"
  | "shrine"
  | "busStop"
  | "roadsidePosterSmall"
  | "roadsideSignLarge"
  | "buildingsideSign";

type typeBuildingSpec = {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  trimCyan: boolean;
};

type typePropInstance = {
  propKey: typeCuratedPropKey;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
};

type typeSolidColliderSpec = {
  key: string;
  halfExtents: [number, number, number];
  position: [number, number, number];
};

type typeWorldBorderSpec = {
  key: string;
  colHalf: [number, number, number];
  colPos: [number, number, number];
  railArgs: [number, number, number];
  railPos: [number, number, number];
};

type typeWorldLotCoord = {
  x: number;
  z: number;
};

type typeBakedPropPart = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
};

type typeChunkUrbanLayout = {
  emptyPlacements: typeSolvedPlacement[];
  roadPlacements: typeSolvedPlacement[];
  buildings: typeBuildingSpec[];
  solidColliders: typeSolidColliderSpec[];
  propsByKey: Partial<Record<typeCuratedPropKey, typePropInstance[]>>;
  worldBorders: typeWorldBorderSpec[];
};

const CURATED_PROP_KEYS: readonly typeCuratedPropKey[] = [
  "lampPost",
  "roadsidePlant",
  "pottedPlant",
  "blobTree",
  "shrine",
  "busStop",
  "roadsidePosterSmall",
  "roadsideSignLarge",
  "buildingsideSign",
];

// preload all curated street and plaza prop models and fence posts to avoid suspense hitches
for (const key of CURATED_PROP_KEYS) {
  useGLTF.preload(propSet[key]);
}
useGLTF.preload(propSet.fenceSmall);

// spawn pad coordinates kept clear of obstacles on origin chunk
const SPAWN_CLEARANCE_ZONES: readonly [number, number][] = [
  [respawnValues.drive.player.position[0], respawnValues.drive.player.position[2]],
  [respawnValues.drive.car01.position[0], respawnValues.drive.car01.position[2]],
  [respawnValues.drive.car02.position[0], respawnValues.drive.car02.position[2]],
  [respawnValues.drive.car03.position[0], respawnValues.drive.car03.position[2]],
  [respawnValues.drive.car04.position[0], respawnValues.drive.car04.position[2]],
  [respawnValues.drive.plane01.position[0], respawnValues.drive.plane01.position[2]],
  [respawnValues.drive.helicopter01.position[0], respawnValues.drive.helicopter01.position[2]],
];

const tempMatrixHelper = new THREE.Object3D();
const tempPieceMatrix = new THREE.Matrix4();
const tempPieceQuat = new THREE.Quaternion();
const tempPiecePos = new THREE.Vector3();
const tempUnitScale = new THREE.Vector3(1, 1, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const chunkLayoutCache = new WeakMap<typeActiveChunk, typeChunkUrbanLayout>();
const propPartsCache = new WeakMap<
  THREE.Object3D,
  { parts: typeBakedPropPart[]; groundOffset: number }
>();

const nextCapacity = (count: number): number => {
  if (count <= 1) return 1;
  return 1 << Math.ceil(Math.log2(count));
};

// deterministic seeded integer hash for reproducible chunk props
const hashChunkCoords = (a: number, b: number, c: number, d: number): number => {
  let h = 2166136261;
  h = Math.imul(h ^ (a | 0), 16777619);
  h = Math.imul(h ^ (b | 0), 16777619);
  h = Math.imul(h ^ (c | 0), 16777619);
  h = Math.imul(h ^ (d | 0), 16777619);
  return h >>> 0;
};

const createSeededRng = (seedInput: number) => {
  let a = seedInput >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// transform piece local offset by counter clockwise rotation around positive y axis
const transformLocalOffset = (
  baseX: number,
  baseZ: number,
  rotStep: 0 | 1 | 2 | 3,
  localX: number,
  localZ: number,
  localYaw: number,
): { x: number; z: number; rotY: number } => {
  const theta = rotStep * (Math.PI / 2);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  return {
    x: baseX + localX * cosT + localZ * sinT,
    z: baseZ - localX * sinT + localZ * cosT,
    rotY: theta + localYaw,
  };
};

// check whether world position stays clear of initial vehicle spawn pads
const isNearInitialSpawn = (worldX: number, worldZ: number): boolean => {
  for (const [sx, sz] of SPAWN_CLEARANCE_ZONES) {
    if (Math.hypot(worldX - sx, worldZ - sz) < 28) {
      return true;
    }
  }
  return false;
};

// generate deterministic instanced buildings, props, and physics colliders for a solved chunk
const buildChunkUrbanLayout = (chunk: typeActiveChunk): typeChunkUrbanLayout => {
  const cached = chunkLayoutCache.get(chunk);
  if (cached) return cached;

  const { chunkX, chunkZ, solvedTrack } = chunk;
  const rng = createSeededRng(hashChunkCoords(chunkX, chunkZ, solvedTrack.seed, 9137));
  const chunkOriginX = chunkX * 512;
  const chunkOriginZ = chunkZ * 512;

  const emptyPlacements: typeSolvedPlacement[] = [];
  const roadPlacements: typeSolvedPlacement[] = [];
  const buildings: typeBuildingSpec[] = [];
  const solidColliders: typeSolidColliderSpec[] = [];
  const propsByKey: Partial<Record<typeCuratedPropKey, typePropInstance[]>> = {};

  const pushProp = (inst: typePropInstance) => {
    const arr = propsByKey[inst.propKey] ?? [];
    arr.push(inst);
    propsByKey[inst.propKey] = arr;
  };

  for (const p of solvedTrack.placements) {
    const worldX = chunkOriginX + p.localX;
    const worldZ = chunkOriginZ + p.localZ;
    const nearSpawn = isNearInitialSpawn(worldX, worldZ);

    if (p.pieceId === "empty") {
      emptyPlacements.push(p);
      if (nearSpawn) continue;

      const roll = rng();
      if (roll < 0.54) {
        const width = 24 + rng() * 14;
        const depth = 24 + rng() * 14;
        const height = 24 + rng() * 68;
        const trimCyan = rng() < 0.65;

        buildings.push({
          x: p.localX,
          z: p.localZ,
          width,
          depth,
          height,
          trimCyan,
        });
        solidColliders.push({
          key: `bldg_${p.id}`,
          halfExtents: [width * 0.5, height * 0.5, depth * 0.5],
          position: [p.localX, height * 0.5, p.localZ],
        });

        // place perimeter sign or lamp along outer margin of tower lot
        if (rng() < 0.7) {
          pushProp({
            propKey: "lampPost",
            x: p.localX + (width * 0.5 + 3.2),
            y: 0.015,
            z: p.localZ + (depth * 0.5 + 2.5),
            rotY: -Math.PI * 0.5,
            scale: 1,
          });
        }
        if (rng() < 0.45) {
          pushProp({
            propKey: "buildingsideSign",
            x: p.localX - (width * 0.5 + 1.5),
            y: height * 0.42,
            z: p.localZ,
            rotY: Math.PI * 0.5,
            scale: 1.25,
          });
        }
      } else if (roll < 0.88) {
        // furnish open empty plaza with focal cyberpunk props
        const plazaVariant = rng();
        if (plazaVariant < 0.35) {
          const shrineRot = Math.floor(rng() * 4) * (Math.PI * 0.5);
          pushProp({
            propKey: "shrine",
            x: p.localX,
            y: 0.015,
            z: p.localZ,
            rotY: shrineRot,
            scale: 1,
          });
          solidColliders.push({
            key: `shrine_${p.id}`,
            halfExtents: [5.4, 7.2, 6.2],
            position: [p.localX, 7.2, p.localZ],
          });
        } else {
          const clusterCount = 2 + Math.floor(rng() * 3);
          for (let k = 0; k < clusterCount; k++) {
            const ox = (rng() - 0.5) * 34;
            const oz = (rng() - 0.5) * 34;
            const propKey: typeCuratedPropKey =
              rng() < 0.5 ? "blobTree" : rng() < 0.7 ? "pottedPlant" : "roadsidePlant";
            pushProp({
              propKey,
              x: p.localX + ox,
              y: 0.015,
              z: p.localZ + oz,
              rotY: rng() * Math.PI * 2,
              scale: 1,
            });
          }
        }

        if (rng() < 0.75) {
          pushProp({
            propKey: "lampPost",
            x: p.localX - 21,
            y: 0.015,
            z: p.localZ + 21,
            rotY: Math.PI * 0.25,
            scale: 1,
          });
        }
      }
      continue;
    }

    roadPlacements.push(p);
    if (nearSpawn) continue;

    const sidewalkY = worldConstants.groundOffset + worldConstants.groundHeight * 0.5;
    // place street furniture strictly outside outer barrier kerbs
    if (p.pieceId === "straight") {
      if (rng() < 0.65) {
        const lampLeft = transformLocalOffset(p.localX, p.localZ, p.rotStep, -20.5, -16, -Math.PI * 0.5);
        pushProp({ propKey: "lampPost", ...lampLeft, y: sidewalkY, scale: 1 });
      }
      if (rng() < 0.65) {
        const lampRight = transformLocalOffset(p.localX, p.localZ, p.rotStep, 20.5, 16, Math.PI * 0.5);
        pushProp({ propKey: "lampPost", ...lampRight, y: sidewalkY, scale: 1 });
      }
      if (rng() < 0.45) {
        const sideSign = rng() < 0.5 ? -1 : 1;
        const decorType: typeCuratedPropKey =
          rng() < 0.4 ? "roadsidePlant" : rng() < 0.72 ? "roadsidePosterSmall" : "busStop";
        const placed = transformLocalOffset(
          p.localX,
          p.localZ,
          p.rotStep,
          sideSign * 22.5,
          0,
          sideSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
        );
        pushProp({ propKey: decorType, ...placed, y: sidewalkY, scale: 1 });
      }
    } else if (p.pieceId === "tJunction") {
      if (rng() < 0.7) {
        const sideProp = transformLocalOffset(p.localX, p.localZ, p.rotStep, -21, 0, -Math.PI * 0.5);
        pushProp({
          propKey: rng() < 0.6 ? "lampPost" : "roadsideSignLarge",
          ...sideProp,
          y: sidewalkY,
          scale: 1,
        });
      }
    } else if (p.pieceId === "corner") {
      if (rng() < 0.75) {
        const cornerDecor = transformLocalOffset(p.localX, p.localZ, p.rotStep, -23, -23, Math.PI * 0.25);
        pushProp({
          propKey: rng() < 0.5 ? "blobTree" : "lampPost",
          ...cornerDecor,
          y: sidewalkY,
          scale: 1,
        });
      }
    } else if (p.pieceId === "crossroad") {
      if (rng() < 0.65) {
        const nw = transformLocalOffset(p.localX, p.localZ, p.rotStep, -22, -22, -Math.PI * 0.25);
        const se = transformLocalOffset(p.localX, p.localZ, p.rotStep, 22, 22, (Math.PI * 3) / 4);
        pushProp({ propKey: "lampPost", ...nw, y: sidewalkY, scale: 1 });
        pushProp({ propKey: "lampPost", ...se, y: sidewalkY, scale: 1 });
      }
    }
  }

  const maxR = worldConstants.maxChunkRadius;
  const worldBorders: typeWorldBorderSpec[] = [];
  if (chunkX === -maxR) {
    worldBorders.push({
      key: "border_w",
      colHalf: [1, 24, 256],
      colPos: [-257, 24, 0],
      railArgs: [0.4, 0.6, 512],
      railPos: [-255.8, 0.1, 0],
    });
  }
  if (chunkX === maxR) {
    worldBorders.push({
      key: "border_e",
      colHalf: [1, 24, 256],
      colPos: [257, 24, 0],
      railArgs: [0.4, 0.6, 512],
      railPos: [255.8, 0.1, 0],
    });
  }
  if (chunkZ === -maxR) {
    worldBorders.push({
      key: "border_n",
      colHalf: [256, 24, 1],
      colPos: [0, 24, -257],
      railArgs: [512, 0.6, 0.4],
      railPos: [0, 0.1, -255.8],
    });
  }
  if (chunkZ === maxR) {
    worldBorders.push({
      key: "border_s",
      colHalf: [256, 24, 1],
      colPos: [0, 24, 257],
      railArgs: [512, 0.6, 0.4],
      railPos: [0, 0.1, 255.8],
    });
  }

  const result: typeChunkUrbanLayout = {
    emptyPlacements,
    roadPlacements,
    buildings,
    solidColliders,
    propsByKey,
    worldBorders,
  };
  chunkLayoutCache.set(chunk, result);
  return result;
};

// global instanced renderer for empty modular plazas across all active chunks
const InstancedEmptyLots = ({ placements }: { placements: typeWorldLotCoord[] }) => {
  const count = placements.length;
  const lotCapacity = nextCapacity(count);
  const segCapacity = nextCapacity(count * 4);
  const foundationRef = useRef<THREE.InstancedMesh>(null);
  const deckRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);
  const cyanRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (count === 0) return;

    const foundationMesh = foundationRef.current;
    const deckMesh = deckRef.current;
    const trimMesh = trimRef.current;
    const cyanMesh = cyanRef.current;

    for (let i = 0; i < count; i++) {
      const p = placements[i];

      if (foundationMesh) {
        tempMatrixHelper.position.set(p.x, -0.01, p.z);
        tempMatrixHelper.rotation.set(0, 0, 0);
        tempMatrixHelper.scale.set(1, 1, 1);
        tempMatrixHelper.updateMatrix();
        foundationMesh.setMatrixAt(i, tempMatrixHelper.matrix);
      }

      if (deckMesh) {
        tempMatrixHelper.position.set(p.x, 0.015, p.z);
        tempMatrixHelper.rotation.set(-Math.PI / 2, 0, 0);
        tempMatrixHelper.scale.set(1, 1, 1);
        tempMatrixHelper.updateMatrix();
        deckMesh.setMatrixAt(i, tempMatrixHelper.matrix);
      }

      if (trimMesh) {
        const base = i * 4;
        const trimSpecs: [number, number, number, number][] = [
          [p.x, p.z - 29.5, 60, 1],
          [p.x, p.z + 29.5, 60, 1],
          [p.x - 29.5, p.z, 1, 58],
          [p.x + 29.5, p.z, 1, 58],
        ];
        for (let t = 0; t < 4; t++) {
          tempMatrixHelper.position.set(trimSpecs[t][0], 0.02, trimSpecs[t][1]);
          tempMatrixHelper.rotation.set(0, 0, 0);
          tempMatrixHelper.scale.set(trimSpecs[t][2], 1, trimSpecs[t][3]);
          tempMatrixHelper.updateMatrix();
          trimMesh.setMatrixAt(base + t, tempMatrixHelper.matrix);
        }
      }

      if (cyanMesh) {
        const base = i * 4;
        const lineSpecs: [number, number, number, number][] = [
          [p.x, p.z - 28.8, 57.8, 0.25],
          [p.x, p.z + 28.8, 57.8, 0.25],
          [p.x - 28.8, p.z, 0.25, 57.8],
          [p.x + 28.8, p.z, 0.25, 57.8],
        ];
        for (let t = 0; t < 4; t++) {
          tempMatrixHelper.position.set(lineSpecs[t][0], 0.03, lineSpecs[t][1]);
          tempMatrixHelper.rotation.set(-Math.PI / 2, 0, 0);
          tempMatrixHelper.scale.set(lineSpecs[t][2], lineSpecs[t][3], 1);
          tempMatrixHelper.updateMatrix();
          cyanMesh.setMatrixAt(base + t, tempMatrixHelper.matrix);
        }
      }
    }

    if (foundationMesh) {
      foundationMesh.count = count;
      foundationMesh.instanceMatrix.needsUpdate = true;
      foundationMesh.computeBoundingSphere();
    }
    if (deckMesh) {
      deckMesh.count = count;
      deckMesh.instanceMatrix.needsUpdate = true;
      deckMesh.computeBoundingSphere();
    }
    if (trimMesh) {
      trimMesh.count = count * 4;
      trimMesh.instanceMatrix.needsUpdate = true;
      trimMesh.computeBoundingSphere();
    }
    if (cyanMesh) {
      cyanMesh.count = count * 4;
      cyanMesh.instanceMatrix.needsUpdate = true;
      cyanMesh.computeBoundingSphere();
    }
  }, [count, placements]);

  if (count === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`empty_found_${lotCapacity}`}
        ref={foundationRef}
        args={[undefined, undefined, lotCapacity]}
        receiveShadow
      >
        <boxGeometry args={[64, 0.02, 64]} />
        <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
      </instancedMesh>
      <instancedMesh
        key={`empty_deck_${lotCapacity}`}
        ref={deckRef}
        args={[undefined, undefined, lotCapacity]}
        receiveShadow
      >
        <planeGeometry args={[58, 58]} />
        <meshStandardMaterial color="#0d0e14" roughness={0.9} metalness={0.08} />
      </instancedMesh>
      <instancedMesh
        key={`empty_trim_${segCapacity}`}
        ref={trimRef}
        args={[undefined, undefined, segCapacity]}
        receiveShadow
      >
        <boxGeometry args={[1, 0.04, 1]} />
        <meshStandardMaterial color="#1f232b" roughness={0.5} metalness={0.8} />
      </instancedMesh>
      <instancedMesh
        key={`empty_cyan_${segCapacity}`}
        ref={cyanRef}
        args={[undefined, undefined, segCapacity]}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#00f3ff" />
      </instancedMesh>
    </group>
  );
};

// global instanced procedural cyberpunk buildings and emissive crown bands
const InstancedBuildings = ({ buildings }: { buildings: typeBuildingSpec[] }) => {
  const count = buildings.length;
  const capacity = nextCapacity(count);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (count === 0) return;

    const bodyMesh = bodyRef.current;
    const trimMesh = trimRef.current;
    const cyanColor = new THREE.Color("#00f3ff");
    const magentaColor = new THREE.Color("#ff00ff");

    for (let i = 0; i < count; i++) {
      const b = buildings[i];

      if (bodyMesh) {
        tempMatrixHelper.position.set(b.x, b.height * 0.5, b.z);
        tempMatrixHelper.rotation.set(0, 0, 0);
        tempMatrixHelper.scale.set(b.width, b.height, b.depth);
        tempMatrixHelper.updateMatrix();
        bodyMesh.setMatrixAt(i, tempMatrixHelper.matrix);
      }

      if (trimMesh) {
        tempMatrixHelper.position.set(b.x, Math.max(2, b.height - 1.6), b.z);
        tempMatrixHelper.rotation.set(0, 0, 0);
        tempMatrixHelper.scale.set(b.width + 0.6, 1.1, b.depth + 0.6);
        tempMatrixHelper.updateMatrix();
        trimMesh.setMatrixAt(i, tempMatrixHelper.matrix);
        trimMesh.setColorAt(i, b.trimCyan ? cyanColor : magentaColor);
      }
    }

    if (bodyMesh) {
      bodyMesh.count = count;
      bodyMesh.instanceMatrix.needsUpdate = true;
      bodyMesh.computeBoundingSphere();
    }
    if (trimMesh) {
      trimMesh.count = count;
      trimMesh.instanceMatrix.needsUpdate = true;
      if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
      trimMesh.computeBoundingSphere();
    }
  }, [buildings, count]);

  if (count === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`bldg_body_${capacity}`}
        ref={bodyRef}
        args={[undefined, undefined, capacity]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#0e111a" roughness={0.62} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        key={`bldg_trim_${capacity}`}
        ref={trimRef}
        args={[undefined, undefined, capacity]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial />
      </instancedMesh>
    </group>
  );
};

// global instanced renderer for perimeter border rails
const InstancedBorderRails = ({
  rails,
}: {
  rails: { pos: [number, number, number]; args: [number, number, number] }[];
}) => {
  const count = rails.length;
  const capacity = nextCapacity(count);
  const railRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = railRef.current;
    if (!mesh || count === 0) return;

    for (let i = 0; i < count; i++) {
      const r = rails[i];
      tempMatrixHelper.position.set(r.pos[0], r.pos[1], r.pos[2]);
      tempMatrixHelper.rotation.set(0, 0, 0);
      tempMatrixHelper.scale.set(r.args[0], r.args[1], r.args[2]);
      tempMatrixHelper.updateMatrix();
      mesh.setMatrixAt(i, tempMatrixHelper.matrix);
    }

    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [count, rails]);

  if (count === 0) return null;

  return (
    <instancedMesh
      key={`border_rails_${capacity}`}
      ref={railRef}
      args={[undefined, undefined, capacity]}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#00f3ff" />
    </instancedMesh>
  );
};

// global instanced renderer for a specific glb prop model grounded automatically by bounding box
const InstancedPropGroup = ({
  propUrl,
  instances,
}: {
  propUrl: string;
  instances: typePropInstance[];
}) => {
  const gltf = useGLTF(propUrl);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const count = instances.length;
  const capacity = nextCapacity(count);

  const { parts, groundOffset } = useMemo(() => {
    const cached = propPartsCache.get(gltf.scene);
    if (cached) return cached;

    gltf.scene.updateMatrixWorld(true);
    const extracted: typeBakedPropPart[] = [];
    const bounds = new THREE.Box3();
    let hasBounds = false;

    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const geo = mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrixWorld);
        geo.computeBoundingBox();
        if (geo.boundingBox) {
          if (!hasBounds) {
            bounds.copy(geo.boundingBox);
            hasBounds = true;
          } else {
            bounds.union(geo.boundingBox);
          }
        }
        extracted.push({
          geometry: geo,
          material: mesh.material,
        });
      }
    });

    const minY = hasBounds ? bounds.min.y : 0;
    const baked = {
      parts: extracted,
      groundOffset: -minY,
    };
    propPartsCache.set(gltf.scene, baked);
    return baked;
  }, [gltf]);

  useLayoutEffect(() => {
    if (count === 0) return;

    for (let p = 0; p < parts.length; p++) {
      const mesh = meshRefs.current[p];
      if (!mesh) continue;

      for (let i = 0; i < count; i++) {
        const inst = instances[i];
        tempMatrixHelper.position.set(inst.x, inst.y + groundOffset * inst.scale, inst.z);
        tempMatrixHelper.rotation.set(0, inst.rotY, 0);
        tempMatrixHelper.scale.setScalar(inst.scale);
        tempMatrixHelper.updateMatrix();
        mesh.setMatrixAt(i, tempMatrixHelper.matrix);
      }

      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [count, groundOffset, instances, parts.length]);

  if (count === 0 || parts.length === 0) return null;

  return (
    <>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={`${pIdx}_${capacity}`}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material, capacity]}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
};

// global instanced renderer for one modular road archetype across all active chunks
const InstancedRoadArchetype = ({
  pieceId,
  matrices,
}: {
  pieceId: typeRoadPieceId;
  matrices: THREE.Matrix4[];
}) => {
  const count = matrices.length;
  const capacity = nextCapacity(count);
  const bundle = useMemo(() => getTrackPieceBundle(pieceId), [pieceId]);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const layers = useMemo(() => {
    const list: {
      key: string;
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
      castShadow?: boolean;
      receiveShadow?: boolean;
    }[] = [
      {
        key: "asphalt",
        geometry: bundle.asphaltGeo,
        material: trackSharedMaterials.asphalt,
        castShadow: true,
        receiveShadow: true,
      },
      {
        key: "kerb",
        geometry: bundle.kerbGeo,
        material: trackSharedMaterials.kerb,
        castShadow: true,
        receiveShadow: true,
      },
      {
        key: "cyan",
        geometry: bundle.cyanGeo,
        material: trackSharedMaterials.cyan,
      },
      {
        key: "yellow",
        geometry: bundle.yellowGeo,
        material: trackSharedMaterials.yellow,
      },
      {
        key: "foundation",
        geometry: bundle.foundationGeo,
        material: trackSharedMaterials.foundation,
        receiveShadow: true,
      },
    ];
    if (bundle.supportGeo) {
      list.push({
        key: "support",
        geometry: bundle.supportGeo,
        material: trackSharedMaterials.rampSupport,
        castShadow: true,
        receiveShadow: true,
      });
    }
    if (bundle.steelGeo) {
      list.push({
        key: "steel",
        geometry: bundle.steelGeo,
        material: trackSharedMaterials.bridgeSteel,
        castShadow: true,
        receiveShadow: true,
      });
    }
    if (bundle.pillarGeo) {
      list.push({
        key: "pillar",
        geometry: bundle.pillarGeo,
        material: trackSharedMaterials.bridgePillar,
        castShadow: true,
        receiveShadow: true,
      });
    }
    return list;
  }, [bundle]);

  useLayoutEffect(() => {
    if (count === 0) return;

    for (let l = 0; l < layers.length; l++) {
      const mesh = meshRefs.current[l];
      if (!mesh) continue;
      for (let i = 0; i < count; i++) {
        mesh.setMatrixAt(i, matrices[i]);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [count, layers.length, matrices]);

  if (count === 0) return null;

  return (
    <>
      {layers.map((layer, idx) => (
        <instancedMesh
          key={`${pieceId}_${layer.key}_${capacity}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[layer.geometry, layer.material, capacity]}
          castShadow={layer.castShadow}
          receiveShadow={layer.receiveShadow}
        />
      ))}
    </>
  );
};

// chunk scoped physics bodies so streaming chunks never rebuild neighboring chunk colliders
const StreamedTrackChunkPhysics = memo(
  ({
    chunk,
    showProps,
  }: {
    chunk: typeActiveChunk;
    showProps: boolean;
  }) => {
    const layout = useMemo(() => buildChunkUrbanLayout(chunk), [chunk]);
    const worldX = chunk.chunkX * 512;
    const worldZ = chunk.chunkZ * 512;

    return (
      <group position={[worldX, 0, worldZ]}>
        {/* instanced driveable empty lots, modular roads, static urban building and world perimeter colliders */}
        <RigidBody type="fixed" colliders={false} friction={0.9}>
          {layout.emptyPlacements.map((p) => (
            <CuboidCollider
              key={`empty_col_${p.id}`}
              args={[32, 0.01, 32]}
              position={[p.localX, -0.01, p.localZ]}
            />
          ))}
          {layout.worldBorders.map((b) => (
            <CuboidCollider
              key={b.key}
              args={b.colHalf}
              position={b.colPos}
            />
          ))}
          {showProps &&
            layout.solidColliders.map((col) => (
              <CuboidCollider
                key={col.key}
                args={col.halfExtents}
                position={col.position}
              />
            ))}
          {layout.roadPlacements.map((p) => {
            const bundle = getTrackPieceBundle(p.pieceId as typeRoadPieceId);
            const rotY = p.rotStep * (Math.PI / 2);
            return (
              <Fragment key={`road_col_${p.id}`}>
                <TrimeshCollider
                  args={[bundle.roadCollider.vertices, bundle.roadCollider.indices]}
                  position={[p.localX, 0, p.localZ]}
                  rotation={[0, rotY, 0]}
                />
                {bundle.supportCollider && (
                  <TrimeshCollider
                    args={[bundle.supportCollider.vertices, bundle.supportCollider.indices]}
                    position={[p.localX, 0, p.localZ]}
                    rotation={[0, rotY, 0]}
                    friction={0.5}
                  />
                )}
                {bundle.structureCuboids.map((cub, idx) => {
                  const placed = transformLocalOffset(
                    p.localX,
                    p.localZ,
                    p.rotStep,
                    cub.position[0],
                    cub.position[2],
                    0,
                  );
                  return (
                    <CuboidCollider
                      key={`cub_${p.id}_${idx}`}
                      args={cub.halfExtents}
                      position={[placed.x, cub.position[1], placed.z]}
                      rotation={[0, placed.rotY, 0]}
                      friction={0.5}
                    />
                  );
                })}
              </Fragment>
            );
          })}
        </RigidBody>
      </group>
    );
  },
);

type typeProceduralTrackChunksProps = {
  activeChunks: typeActiveChunk[];
};

// streamed bounded wfc track and city container synced with worker chunk output
const ProceduralTrackChunks = ({ activeChunks }: typeProceduralTrackChunksProps) => {
  const params = useTweakpane(
    { title: "🛣️ WFC Track", expanded: false },
    {
      enabled: { value: true, label: "enable track chunks" },
      showBarriers: { value: true, label: "barrier posts" },
      showProps: { value: true, label: "city props and towers" },
    },
  );

  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // aggregate visual instances globally across all active chunks to minimize draw calls
  const worldBatches = useMemo(() => {
    const emptyLots: typeWorldLotCoord[] = [];
    const buildings: typeBuildingSpec[] = [];
    const borderRails: { pos: [number, number, number]; args: [number, number, number] }[] = [];
    const propsByKey: Partial<Record<typeCuratedPropKey, typePropInstance[]>> = {};
    const roadsByArchetype: Partial<Record<typeRoadPieceId, THREE.Matrix4[]>> = {};
    const fencePostMatrices: THREE.Matrix4[] = [];

    for (const chunk of activeChunks) {
      const layout = buildChunkUrbanLayout(chunk);
      const originX = chunk.chunkX * 512;
      const originZ = chunk.chunkZ * 512;

      for (const p of layout.emptyPlacements) {
        emptyLots.push({ x: originX + p.localX, z: originZ + p.localZ });
      }

      for (const b of layout.buildings) {
        buildings.push({
          ...b,
          x: originX + b.x,
          z: originZ + b.z,
        });
      }

      for (const border of layout.worldBorders) {
        borderRails.push({
          pos: [originX + border.railPos[0], border.railPos[1], originZ + border.railPos[2]],
          args: border.railArgs,
        });
      }

      for (const key of CURATED_PROP_KEYS) {
        const items = layout.propsByKey[key];
        if (!items || items.length === 0) continue;
        const target = propsByKey[key] ?? [];
        for (const inst of items) {
          target.push({
            ...inst,
            x: originX + inst.x,
            z: originZ + inst.z,
          });
        }
        propsByKey[key] = target;
      }

      for (const p of layout.roadPlacements) {
        const pieceId = p.pieceId as typeRoadPieceId;
        const rotY = p.rotStep * (Math.PI / 2);
        tempPieceQuat.setFromAxisAngle(Y_AXIS, rotY);
        tempPiecePos.set(originX + p.localX, 0, originZ + p.localZ);
        tempPieceMatrix.compose(tempPiecePos, tempPieceQuat, tempUnitScale);

        const roadMatrix = tempPieceMatrix.clone();
        const roadList = roadsByArchetype[pieceId] ?? [];
        roadList.push(roadMatrix);
        roadsByArchetype[pieceId] = roadList;

        const bundle = getTrackPieceBundle(pieceId);
        for (const localPostMat of bundle.postLocalMatrices) {
          fencePostMatrices.push(new THREE.Matrix4().multiplyMatrices(roadMatrix, localPostMat));
        }
      }
    }

    return {
      emptyLots,
      buildings,
      borderRails,
      propsByKey,
      roadsByArchetype,
      fencePostMatrices,
    };
  }, [activeChunks]);

  if (!params.enabled) return null;

  const showBarriers = params.showBarriers as boolean;
  const showProps = params.showProps as boolean;

  return (
    <group>
      {/* chunk scoped static physics colliders */}
      {activeChunks.map((chunk) => (
        <StreamedTrackChunkPhysics
          key={`track_chunk_${chunk.chunkX}_${chunk.chunkZ}_${chunk.solvedTrack.seed}`}
          chunk={chunk}
          showProps={showProps}
        />
      ))}

      {/* world level instanced visual geometry */}
      <InstancedBorderRails rails={worldBatches.borderRails} />
      <InstancedEmptyLots placements={worldBatches.emptyLots} />

      {(Object.keys(worldBatches.roadsByArchetype) as typeRoadPieceId[]).map((pieceId) => {
        const matrices = worldBatches.roadsByArchetype[pieceId];
        if (!matrices || matrices.length === 0) return null;
        return (
          <InstancedRoadArchetype
            key={`road_archetype_${pieceId}`}
            pieceId={pieceId}
            matrices={matrices}
          />
        );
      })}

      {showBarriers && (
        <FencePostsInstanced
          fenceParts={fenceParts}
          matrices={worldBatches.fencePostMatrices}
        />
      )}

      {showProps && (
        <>
          <InstancedBuildings buildings={worldBatches.buildings} />
          {CURATED_PROP_KEYS.map((key) => {
            const items = worldBatches.propsByKey[key];
            if (!items || items.length === 0) return null;
            return (
              <InstancedPropGroup
                key={`prop_group_${key}`}
                propUrl={propSet[key]}
                instances={items}
              />
            );
          })}
        </>
      )}
    </group>
  );
};

export default ProceduralTrackChunks;
