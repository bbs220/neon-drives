import { worldConstants } from "../../../../constants/worldConstants";
import {
  generatorState,
  syncGeneratorParams,
} from "../../../../utils/worldGenerator";
import { solveTrackChunk, type typeSolvedChunk } from "../../trackPieces/wfcSolver";

export type typeActiveChunk = {
  chunkX: number;
  chunkZ: number;
  solvedTrack: typeSolvedChunk;
};

export type typeSkyChunk = {
  chunkX: number;
  chunkZ: number;
};

let cachedSeed: number | null = null;
const solvedChunkCache = new Map<string, typeSolvedChunk>();

// retrieve cached wfc solution or solve deterministically inside worker thread
const getOrSolveTrackChunk = (
  chunkX: number,
  chunkZ: number,
  seed: number,
): typeSolvedChunk => {
  if (cachedSeed !== seed) {
    solvedChunkCache.clear();
    cachedSeed = seed;
  }

  const key = `${chunkX},${chunkZ}`;
  const existing = solvedChunkCache.get(key);
  if (existing) return existing;

  const solved = solveTrackChunk(chunkX, chunkZ, seed, worldConstants.maxChunkRadius);
  solvedChunkCache.set(key, solved);
  return solved;
};

// build bounded world track chunks clamped to configured map radius
const generateActiveChunks = (
  centerX: number,
  centerZ: number,
  radius: number,
  seed: number,
): typeActiveChunk[] => {
  const chunks: typeActiveChunk[] = [];
  const maxR = worldConstants.maxChunkRadius;
  for (let x = -radius; x <= radius; x++) {
    for (let z = -radius; z <= radius; z++) {
      const cx = centerX + x;
      const cz = centerZ + z;
      if (Math.abs(cx) > maxR || Math.abs(cz) > maxR) {
        continue;
      }
      chunks.push({
        chunkX: cx,
        chunkZ: cz,
        solvedTrack: getOrSolveTrackChunk(cx, cz, seed),
      });
    }
  }
  return chunks;
};

// build unbounded sky grid chunks around camera center
const generateSkyGrid = (
  centerX: number,
  centerZ: number,
  radius: number,
): typeSkyChunk[] => {
  const chunks: typeSkyChunk[] = [];
  for (let x = -radius; x <= radius; x++) {
    for (let z = -radius; z <= radius; z++) {
      chunks.push({
        chunkX: centerX + x,
        chunkZ: centerZ + z,
      });
    }
  }
  return chunks;
};

// listen for chunk generation messages from react thread
self.onmessage = (event) => {
  const { type, centerX, centerZ, chunkRadius, seed } = event.data;

  if (type === "GENERATE_CHUNKS") {
    const activeSeed = seed !== undefined ? seed : generatorState.seed;
    if (seed !== undefined && seed !== generatorState.seed) {
      syncGeneratorParams({ ...generatorState, seed });
    }

    const activeChunks = generateActiveChunks(centerX, centerZ, chunkRadius, activeSeed);
    const skyChunks = generateSkyGrid(centerX, centerZ, chunkRadius + 1);

    self.postMessage({
      type: "CHUNKS_READY",
      activeChunks,
      skyChunks,
      centerChunk: { x: centerX, z: centerZ },
    });
  }
};
