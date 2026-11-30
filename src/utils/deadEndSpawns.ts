import { respawnValues } from "../constants/vehicleConstants";
import { worldConstants } from "../constants/worldConstants";
import { useCityStore } from "../stores/useCityStore";
import { solveTrackChunk, type typeSolvedPlacement } from "../components/sceneComponents/trackPieces/wfcSolver";

export type typeRespawnVehicle = keyof typeof respawnValues.drive;

export type typeSpawnPose = {
  position: [number, number, number];
  rotation: [number, number, number];
};

type typeDeadEndCandidate = {
  chunkX: number;
  chunkZ: number;
  placement: typeSolvedPlacement;
  worldX: number;
  worldZ: number;
  rotY: number;
  distSq: number;
};

const VEHICLE_ORDER: readonly Exclude<typeRespawnVehicle, "player">[] = [
  "car01",
  "plane01",
  "helicopter01",
  "car02",
  "car03",
  "car04",
];

// side by side offsets inside the twenty meter dead end circle when slots are shared
const SHARED_CIRCLE_OFFSETS: readonly [number, number][] = [
  [-5.5, -8],
  [5.5, -8],
  [-5.5, -13.5],
  [5.5, -13.5],
  [0, -14.5],
  [0, -2.5],
];

const spawnCache = new Map<string, Record<typeRespawnVehicle, typeSpawnPose>>();

// transform dead end piece local coordinate into world space
const transformDeadEndPoint = (
  cand: typeDeadEndCandidate,
  localX: number,
  localY: number,
  localZ: number,
): [number, number, number] => {
  const cosT = Math.cos(cand.rotY);
  const sinT = Math.sin(cand.rotY);
  return [
    cand.worldX + localX * cosT + localZ * sinT,
    localY,
    cand.worldZ - localX * sinT + localZ * cosT,
  ];
};

// face cars along positive z exit road and reverse forward vehicles onto same exit direction
const getFacingRotY = (vehicleType: typeRespawnVehicle, pieceRotY: number): number => {
  if (
    vehicleType === "plane01" ||
    vehicleType === "helicopter01" ||
    vehicleType === "player"
  ) {
    return pieceRotY + Math.PI;
  }
  return pieceRotY;
};

const getSpawnElevation = (vehicleType: typeRespawnVehicle): number => {
  return vehicleType === "plane01" || vehicleType === "helicopter01" ? 2.5 : 2.0;
};

// collect all dead end tiles inside bounded chunk coordinates
const collectDeadEndsInRange = (
  minCX: number,
  maxCX: number,
  minCZ: number,
  maxCZ: number,
  seed: number,
  originX = 0,
  originZ = 0,
): typeDeadEndCandidate[] => {
  const maxR = worldConstants.maxChunkRadius;
  const clampedMinX = Math.max(-maxR, minCX);
  const clampedMaxX = Math.min(maxR, maxCX);
  const clampedMinZ = Math.max(-maxR, minCZ);
  const clampedMaxZ = Math.min(maxR, maxCZ);

  const list: typeDeadEndCandidate[] = [];
  for (let cx = clampedMinX; cx <= clampedMaxX; cx++) {
    for (let cz = clampedMinZ; cz <= clampedMaxZ; cz++) {
      const solved = solveTrackChunk(cx, cz, seed, maxR);
      const chunkWorldX = cx * worldConstants.chunkSize;
      const chunkWorldZ = cz * worldConstants.chunkSize;

      for (const p of solved.placements) {
        if (p.pieceId !== "deadEnd") continue;
        const worldX = chunkWorldX + p.localX;
        const worldZ = chunkWorldZ + p.localZ;
        const dx = worldX - originX;
        const dz = worldZ - originZ;
        list.push({
          chunkX: cx,
          chunkZ: cz,
          placement: p,
          worldX,
          worldZ,
          rotY: p.rotStep * (Math.PI / 2),
          distSq: dx * dx + dz * dz,
        });
      }
    }
  }

  list.sort((a, b) => a.distSq - b.distSq);
  return list;
};

// resolve deterministic dead end circle spawns inside the starting active chunk window
export const getDriveDeadEndSpawns = (
  seed: number,
  chunkRadius: number,
): Record<typeRespawnVehicle, typeSpawnPose> => {
  const cacheKey = `${seed}:${chunkRadius}`;
  const cached = spawnCache.get(cacheKey);
  if (cached) return cached;

  const maxR = worldConstants.maxChunkRadius;
  const clampedRadius = Math.max(0, Math.min(maxR, chunkRadius));

  // pick the dead end closest to world origin as the starting anchor chunk
  let anchor: typeDeadEndCandidate | null = null;
  for (let r = 0; r <= maxR; r++) {
    const ring = collectDeadEndsInRange(-r, r, -r, r, seed);
    if (ring.length > 0) {
      anchor = ring[0];
      break;
    }
  }

  if (!anchor) {
    return respawnValues.drive;
  }

  // gather dead ends only inside chunks that load immediately around the anchor chunk
  const candidates = collectDeadEndsInRange(
    anchor.chunkX - clampedRadius,
    anchor.chunkX + clampedRadius,
    anchor.chunkZ - clampedRadius,
    anchor.chunkZ + clampedRadius,
    seed,
    anchor.worldX,
    anchor.worldZ,
  );

  const totalPerCandidate = new Array<number>(candidates.length).fill(0);
  VEHICLE_ORDER.forEach((_, idx) => {
    totalPerCandidate[idx % candidates.length] += 1;
  });

  const slotsPerCandidate = new Map<number, number>();
  const poses = {} as Record<typeRespawnVehicle, typeSpawnPose>;

  VEHICLE_ORDER.forEach((vehicleType, idx) => {
    const candIdx = idx % candidates.length;
    const cand = candidates[candIdx];
    const usedCount = slotsPerCandidate.get(candIdx) ?? 0;
    slotsPerCandidate.set(candIdx, usedCount + 1);

    const isShared = totalPerCandidate[candIdx] > 1;
    const [lx, lz] = isShared
      ? SHARED_CIRCLE_OFFSETS[Math.min(usedCount, SHARED_CIRCLE_OFFSETS.length - 1)]
      : [0, -8];

    poses[vehicleType] = {
      position: transformDeadEndPoint(cand, lx, getSpawnElevation(vehicleType), lz),
      rotation: [0, getFacingRotY(vehicleType, cand.rotY), 0],
    };
  });

  // place player inside the first dead end circle clear of parked vehicles
  const playerAnchor = candidates[0];
  const playerOffset: [number, number] =
    totalPerCandidate[0] > 1 ? [0, 3.5] : [4.5, -8];
  poses.player = {
    position: transformDeadEndPoint(
      playerAnchor,
      playerOffset[0],
      getSpawnElevation("player"),
      playerOffset[1],
    ),
    rotation: [0, getFacingRotY("player", playerAnchor.rotY), 0],
  };

  if (spawnCache.size > 32) {
    spawnCache.clear();
  }
  spawnCache.set(cacheKey, poses);
  return poses;
};

// return active spawn pose for requested vehicle and scene mode
export const getSpawnPose = (
  vehicleType: typeRespawnVehicle,
  mode: "drive" | "garage" = "drive",
): typeSpawnPose => {
  if (mode === "garage") {
    return respawnValues.garage[vehicleType];
  }
  const { seed, chunkRadius } = useCityStore.getState();
  return getDriveDeadEndSpawns(seed, chunkRadius)[vehicleType];
};

// return spawn clearance coordinates for active city chunk prop exclusion
export const getDriveSpawnZones = (
  seed: number,
  chunkRadius: number,
): readonly [number, number][] => {
  const spawns = getDriveDeadEndSpawns(seed, chunkRadius);
  return (Object.keys(spawns) as typeRespawnVehicle[]).map((k) => [
    spawns[k].position[0],
    spawns[k].position[2],
  ]);
};
