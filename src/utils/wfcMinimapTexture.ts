import * as THREE from "three";
import { worldConstants } from "../constants/worldConstants";
import { solveTrackChunk } from "../components/sceneComponents/trackPieces/wfcSolver";
import { type typePieceId } from "../components/sceneComponents/trackPieces/trackSockets";

const PIXELS_PER_TILE = 16;
const HALF_TILE_M = worldConstants.wfc.blockSize * 0.5;
const ROAD_HALF_WIDTH_M = 12;

// determine whether piece local coordinates fall on a drivable asphalt surface
const isLocalPointOnRoad = (pieceId: typePieceId, lx: number, lz: number): boolean => {
  switch (pieceId) {
    case "straight":
    case "rampUp":
    case "rampDown":
    case "overpassBridge":
      return Math.abs(lx) <= ROAD_HALF_WIDTH_M || (pieceId === "overpassBridge" && Math.abs(lz) <= ROAD_HALF_WIDTH_M);
    case "corner": {
      const dist = Math.hypot(lx - 32, lz - 32);
      return dist >= 20 && dist <= 44;
    }
    case "curve2x2": {
      const dist = Math.hypot(lx - 64, lz - 64);
      return dist >= 84 && dist <= 108;
    }
    case "chicane": {
      const u = THREE.MathUtils.clamp((64 - lz) / 128, 0, 1);
      const centerX = 15.0 * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u);
      return Math.abs(lx - centerX) <= ROAD_HALF_WIDTH_M + 1.2;
    }
    case "tJunction":
      return Math.abs(lx) <= ROAD_HALF_WIDTH_M || (lx >= 0 && Math.abs(lz) <= ROAD_HALF_WIDTH_M);
    case "crossroad":
      return Math.abs(lx) <= ROAD_HALF_WIDTH_M || Math.abs(lz) <= ROAD_HALF_WIDTH_M;
    case "deadEnd":
      return (lz >= -8 && Math.abs(lx) <= ROAD_HALF_WIDTH_M) || Math.hypot(lx, lz + 8) <= 20;
    default:
      return false;
  }
};

// rasterize the bounded five by five wfc world into an rgba minimap texture
export const createWfcMinimapTexture = (seed: number): THREE.DataTexture => {
  const maxR = worldConstants.maxChunkRadius;
  const tilesPerChunk = worldConstants.wfc.subdivisionsPerChunk;
  const totalChunksPerAxis = maxR * 2 + 1;
  const totalTilesPerAxis = totalChunksPerAxis * tilesPerChunk;
  const texSize = totalTilesPerAxis * PIXELS_PER_TILE;
  const data = new Uint8Array(texSize * texSize * 4);
  const metersPerPixel = worldConstants.wfc.blockSize / PIXELS_PER_TILE;

  // fill base radar dark slate across entire bounded island
  for (let i = 0; i < texSize * texSize; i++) {
    const idx = i * 4;
    data[idx] = 10;
    data[idx + 1] = 16;
    data[idx + 2] = 22;
    data[idx + 3] = 255;
  }

  for (let cz = -maxR; cz <= maxR; cz++) {
    for (let cx = -maxR; cx <= maxR; cx++) {
      const solved = solveTrackChunk(cx, cz, seed, maxR);
      const chunkOriginX = cx * worldConstants.chunkSize;
      const chunkOriginZ = cz * worldConstants.chunkSize;

      for (const p of solved.placements) {
        const spanCols = p.spanCols;
        const spanRows = p.spanRows;
        const halfSpanX = spanCols * HALF_TILE_M;
        const halfSpanZ = spanRows * HALF_TILE_M;
        const worldCenterX = chunkOriginX + p.localX;
        const worldCenterZ = chunkOriginZ + p.localZ;

        const minPx = Math.max(0, Math.floor((worldCenterX - halfSpanX + worldConstants.maxWorldExtent) / metersPerPixel));
        const maxPx = Math.min(texSize - 1, Math.ceil((worldCenterX + halfSpanX + worldConstants.maxWorldExtent) / metersPerPixel) - 1);
        const minPz = Math.max(0, Math.floor((worldCenterZ - halfSpanZ + worldConstants.maxWorldExtent) / metersPerPixel));
        const maxPz = Math.min(texSize - 1, Math.ceil((worldCenterZ + halfSpanZ + worldConstants.maxWorldExtent) / metersPerPixel) - 1);

        const theta = p.rotStep * (Math.PI / 2);
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const isElevated = p.pieceId === "rampUp" || p.pieceId === "rampDown" || p.pieceId === "overpassBridge";

        for (let py = minPz; py <= maxPz; py++) {
          const wz = -worldConstants.maxWorldExtent + (py + 0.5) * metersPerPixel;
          const dz = wz - worldCenterZ;

          for (let px = minPx; px <= maxPx; px++) {
            const wx = -worldConstants.maxWorldExtent + (px + 0.5) * metersPerPixel;
            const dx = wx - worldCenterX;
            const outIdx = (py * texSize + px) * 4;

            if (p.pieceId === "empty") {
              // draw subtle plaza grid border along cell boundary
              const onBorder = Math.abs(dx) > HALF_TILE_M - metersPerPixel * 1.1 || Math.abs(dz) > HALF_TILE_M - metersPerPixel * 1.1;
              if (onBorder) {
                data[outIdx] = 18;
                data[outIdx + 1] = 28;
                data[outIdx + 2] = 38;
              } else if (Math.abs(dx) < 16 && Math.abs(dz) < 16) {
                data[outIdx] = 14;
                data[outIdx + 1] = 22;
                data[outIdx + 2] = 30;
              }
              continue;
            }

            // rotate world delta inversely into piece local coordinates
            const lx = dx * cosT - dz * sinT;
            const lz = dx * sinT + dz * cosT;

            if (isLocalPointOnRoad(p.pieceId, lx, lz)) {
              if (isElevated) {
                data[outIdx] = 255;
                data[outIdx + 1] = 195;
                data[outIdx + 2] = 45;
              } else {
                data[outIdx] = 0;
                data[outIdx + 1] = 215;
                data[outIdx + 2] = 245;
              }
            }
          }
        }
      }
    }
  }

  const texture = new THREE.DataTexture(data, texSize, texSize, THREE.RGBAFormat);
  texture.flipY = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
};
