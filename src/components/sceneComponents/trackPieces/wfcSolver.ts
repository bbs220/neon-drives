import { worldConstants } from "../../../constants/worldConstants";
import {
  DIR_DELTAS,
  OPPOSITE_DIR,
  SINGLE_TILE_STATES,
  STATE_COMPAT_MASKS,
  WFC_INFILL_MASK,
  findExactSingleState,
  findGroundStateForMask,
  getChicaneFootprint,
  getCurve2x2Footprint,
  getStatesMatchingEdge,
  type typeCardinalDir,
  type typePieceId,
  type typeSocketType,
} from "./trackSockets";

// resolved piece instance positioned in chunk local coordinates
export type typeSolvedPlacement = {
  id: string;
  pieceId: typePieceId;
  row: number;
  col: number;
  spanRows: 1 | 2;
  spanCols: 1 | 2;
  rotStep: 0 | 1 | 2 | 3;
  localX: number;
  localZ: number;
  isMacroSpine: boolean;
};

// cell socket summary for solver validation and debugging
export type typeSolvedGridCell = {
  row: number;
  col: number;
  pieceId: typePieceId;
  rotStep: 0 | 1 | 2 | 3;
  sockets: Partial<Record<typeCardinalDir, typeSocketType>>;
  isMacroAnchor: boolean;
};

// solver output payload containing render placements, grid metadata, and diagnostics
export type typeSolvedChunk = {
  chunkX: number;
  chunkZ: number;
  seed: number;
  placements: typeSolvedPlacement[];
  grid: typeSolvedGridCell[][];
  portals: {
    north: number | null;
    east: number | null;
    south: number | null;
    west: number | null;
  };
  validation: {
    valid: boolean;
    errors: string[];
    macroCells: number;
    wfcCells: number;
    backtracks: number;
    restarts: number;
  };
};

// fast deterministic seeded prng
const mulberry32 = (seedInput: number) => {
  let a = seedInput >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// hash signed integer coordinates into unsigned thirty two bit seed
const hashCoords = (a: number, b: number, c: number, d: number): number => {
  let h = 2166136261;
  h = Math.imul(h ^ (a | 0), 16777619);
  h = Math.imul(h ^ (b | 0), 16777619);
  h = Math.imul(h ^ (c | 0), 16777619);
  h = Math.imul(h ^ (d | 0), 16777619);
  return h >>> 0;
};

// deterministic chunk border portal slot matching identically across neighboring chunks
export const getEdgePortalIndex = (
  edgeX: number,
  edgeZ: number,
  isHorizontal: boolean,
  seed: number,
): number => {
  const h = hashCoords(edgeX, edgeZ, isHorizontal ? 101 : 202, seed);
  // keep border crossings in middle band one through six for clean edge transitions
  return 1 + (h % 6);
};

// map ninety degree turn corner cell to aligned two by two curve footprint
const resolveCurve2x2ForTurn = (
  r: number,
  c: number,
  dirA: typeCardinalDir,
  dirB: typeCardinalDir,
): {
  topLeftRow: number;
  topLeftCol: number;
  rotStep: 0 | 1 | 2 | 3;
  wingCells: [number, number][];
} | null => {
  const has = (d1: typeCardinalDir, d2: typeCardinalDir) =>
    (dirA === d1 && dirB === d2) || (dirA === d2 && dirB === d1);

  if (has(1, 2)) {
    return {
      topLeftRow: r,
      topLeftCol: c,
      rotStep: 0,
      wingCells: [
        [r + 1, c],
        [r, c + 1],
      ],
    };
  }
  if (has(0, 1)) {
    return {
      topLeftRow: r - 1,
      topLeftCol: c,
      rotStep: 1,
      wingCells: [
        [r - 1, c],
        [r, c + 1],
      ],
    };
  }
  if (has(0, 3)) {
    return {
      topLeftRow: r - 1,
      topLeftCol: c - 1,
      rotStep: 2,
      wingCells: [
        [r - 1, c],
        [r, c - 1],
      ],
    };
  }
  if (has(2, 3)) {
    return {
      topLeftRow: r,
      topLeftCol: c - 1,
      rotStep: 3,
      wingCells: [
        [r + 1, c],
        [r, c - 1],
      ],
    };
  }
  return null;
};

// count active bits inside thirty two bit integer mask
const popCount = (n: number): number => {
  let x = n - ((n >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

// compute shannon entropy for weighted superposition bitmask
const computeEntropy = (mask: number): number => {
  let sumW = 0;
  let sumWLogW = 0;
  for (let i = 0; i < SINGLE_TILE_STATES.length; i++) {
    if ((mask & (1 << i)) === 0) continue;
    const w = SINGLE_TILE_STATES[i].weight;
    if (w <= 0) continue;
    sumW += w;
    sumWLogW += w * Math.log(w);
  }
  if (sumW <= 0) return 0;
  return Math.log(sumW) - sumWLogW / sumW;
};

// choose weighted random state index from bitmask
const pickWeightedState = (mask: number, rng: () => number): number => {
  let total = 0;
  for (let i = 0; i < SINGLE_TILE_STATES.length; i++) {
    if ((mask & (1 << i)) !== 0) {
      total += Math.max(0.01, SINGLE_TILE_STATES[i].weight);
    }
  }
  let target = rng() * total;
  let lastIdx = -1;
  for (let i = 0; i < SINGLE_TILE_STATES.length; i++) {
    if ((mask & (1 << i)) === 0) continue;
    lastIdx = i;
    target -= Math.max(0.01, SINGLE_TILE_STATES[i].weight);
    if (target <= 0) return i;
  }
  return lastIdx;
};

// validate solved chunk grid socket compatibility and compound continuity
export const validateSolvedChunk = (
  grid: typeSolvedGridCell[][],
  portals: typeSolvedChunk["portals"],
): string[] => {
  const N = grid.length;
  const errors: string[] = [];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const cell = grid[r][c];
      // verify boundary edge expectations match chunk portals
      if (r === 0 && cell.sockets[0] !== (c === portals.north ? "ROAD" : "EMPTY")) {
        errors.push(`border north mismatch at (${r},${c}): ${cell.sockets[0]}`);
      }
      if (r === N - 1 && cell.sockets[2] !== (c === portals.south ? "ROAD" : "EMPTY")) {
        errors.push(`border south mismatch at (${r},${c}): ${cell.sockets[2]}`);
      }
      if (c === 0 && cell.sockets[3] !== (r === portals.west ? "ROAD" : "EMPTY")) {
        errors.push(`border west mismatch at (${r},${c}): ${cell.sockets[3]}`);
      }
      if (c === N - 1 && cell.sockets[1] !== (r === portals.east ? "ROAD" : "EMPTY")) {
        errors.push(`border east mismatch at (${r},${c}): ${cell.sockets[1]}`);
      }

      // verify interior neighbor socket pairs match symmetrically
      const checkDirs: typeCardinalDir[] = [1, 2];
      for (const dir of checkDirs) {
        const nr = r + DIR_DELTAS[dir].dr;
        const nc = c + DIR_DELTAS[dir].dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        const sA = cell.sockets[dir];
        const sB = grid[nr][nc].sockets[OPPOSITE_DIR[dir]];
        if (sA !== undefined && sB !== undefined && sA !== sB) {
          errors.push(`edge mismatch (${r},${c})[${dir}]=${sA} vs (${nr},${nc})=${sB}`);
        }
      }
    }
  }

  return errors;
};

// run four stage macro graph plus wfc ac three solver on an eight by eight chunk
export const solveTrackChunk = (
  chunkX: number,
  chunkZ: number,
  seed: number,
  maxChunkRadius = worldConstants.maxChunkRadius,
): typeSolvedChunk => {
  const N = worldConstants.wfc.subdivisionsPerChunk;
  const blockSize = worldConstants.wfc.blockSize;
  const halfChunk = worldConstants.chunkSize / 2;

  const portals: typeSolvedChunk["portals"] = {
    north: chunkZ > -maxChunkRadius ? getEdgePortalIndex(chunkX, chunkZ, true, seed) : null,
    south: chunkZ < maxChunkRadius ? getEdgePortalIndex(chunkX, chunkZ + 1, true, seed) : null,
    west: chunkX > -maxChunkRadius ? getEdgePortalIndex(chunkX, chunkZ, false, seed) : null,
    east: chunkX < maxChunkRadius ? getEdgePortalIndex(chunkX + 1, chunkZ, false, seed) : null,
  };

  let bestResult: typeSolvedChunk | null = null;
  const maxRestarts = 4;

  for (let restart = 0; restart < maxRestarts; restart++) {
    const rng = mulberry32(hashCoords(chunkX, chunkZ, seed, 9001 + restart * 77));

    // stage one build macro road bitmask connecting portals with momentum turns
    const roadMask: boolean[][][] = Array.from({ length: N }, () =>
      Array.from({ length: N }, () => [false, false, false, false]),
    );
    const isMacroPath: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
    const macroWalkCells: [number, number][] = [];

    const connectEdge = (r0: number, c0: number, r1: number, c1: number) => {
      const dr = r1 - r0;
      const dc = c1 - c0;
      let d0: typeCardinalDir = 0;
      if (dr === -1) d0 = 0;
      else if (dc === 1) d0 = 1;
      else if (dr === 1) d0 = 2;
      else if (dc === -1) d0 = 3;
      roadMask[r0][c0][d0] = true;
      roadMask[r1][c1][OPPOSITE_DIR[d0]] = true;
      isMacroPath[r0][c0] = true;
      isMacroPath[r1][c1] = true;
    };

    const carveStraightStep = (
      r0: number,
      c0: number,
      r1: number,
      c1: number,
      horizFirst: boolean,
    ) => {
      let cr = r0;
      let cc = c0;
      macroWalkCells.push([cr, cc]);
      const moveHoriz = () => {
        while (cc !== c1) {
          const step = c1 > cc ? 1 : -1;
          connectEdge(cr, cc, cr, cc + step);
          cc += step;
          macroWalkCells.push([cr, cc]);
        }
      };
      const moveVert = () => {
        while (cr !== r1) {
          const step = r1 > cr ? 1 : -1;
          connectEdge(cr, cc, cr + step, cc);
          cr += step;
          macroWalkCells.push([cr, cc]);
        }
      };
      if (horizFirst) {
        moveHoriz();
        moveVert();
      } else {
        moveVert();
        moveHoriz();
      }
    };

    const { north, east, south, west } = portals;

    if (north !== null && south !== null) {
      const turnRow = 2 + Math.floor(rng() * 4);
      roadMask[0][north][0] = true;
      isMacroPath[0][north] = true;
      carveStraightStep(0, north, turnRow, south, false);
      carveStraightStep(turnRow, south, N - 1, south, false);
      roadMask[N - 1][south][2] = true;
    }

    if (west !== null && east !== null) {
      const turnCol = 2 + Math.floor(rng() * 4);
      roadMask[west][0][3] = true;
      isMacroPath[west][0] = true;
      carveStraightStep(west, 0, east, turnCol, true);
      carveStraightStep(east, turnCol, east, N - 1, true);
      roadMask[east][N - 1][1] = true;
    }

    // route boundary beltways and rim spurs cleanly inside bounded world perimeters
    if (north === null && south !== null && west !== null && east !== null) {
      roadMask[N - 1][south][2] = true;
      isMacroPath[N - 1][south] = true;
      const meetRow = Math.min(east, west);
      carveStraightStep(N - 1, south, meetRow, south, false);
    } else if (south === null && north !== null && west !== null && east !== null) {
      roadMask[0][north][0] = true;
      isMacroPath[0][north] = true;
      const meetRow = Math.max(east, west);
      carveStraightStep(0, north, meetRow, north, false);
    } else if (west === null && east !== null && north !== null && south !== null) {
      roadMask[east][N - 1][1] = true;
      isMacroPath[east][N - 1] = true;
      const meetCol = Math.max(north, south);
      carveStraightStep(east, N - 1, east, meetCol, true);
    } else if (east === null && west !== null && north !== null && south !== null) {
      roadMask[west][0][3] = true;
      isMacroPath[west][0] = true;
      const meetCol = Math.min(north, south);
      carveStraightStep(west, 0, west, meetCol, true);
    }

    // connect two open corner portals smoothly around world corners
    if (north === null && south !== null && west === null && east !== null) {
      roadMask[N - 1][south][2] = true;
      roadMask[east][N - 1][1] = true;
      isMacroPath[N - 1][south] = true;
      isMacroPath[east][N - 1] = true;
      carveStraightStep(N - 1, south, east, N - 1, false);
    } else if (north === null && south !== null && east === null && west !== null) {
      roadMask[N - 1][south][2] = true;
      roadMask[west][0][3] = true;
      isMacroPath[N - 1][south] = true;
      isMacroPath[west][0] = true;
      carveStraightStep(N - 1, south, west, 0, false);
    } else if (south === null && north !== null && west === null && east !== null) {
      roadMask[0][north][0] = true;
      roadMask[east][N - 1][1] = true;
      isMacroPath[0][north] = true;
      isMacroPath[east][N - 1] = true;
      carveStraightStep(0, north, east, N - 1, false);
    } else if (south === null && north !== null && east === null && west !== null) {
      roadMask[0][north][0] = true;
      roadMask[west][0][3] = true;
      isMacroPath[0][north] = true;
      isMacroPath[west][0] = true;
      carveStraightStep(0, north, west, 0, false);
    }

    const pathNS = macroWalkCells;

    // stage two reserve compound two by two curves, chicanes, and grade separated overpasses
    const occupied: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
    const lockedSingleState: number[][] = Array.from({ length: N }, () => Array(N).fill(-1));
    const fixedEdgeMasks: number[][] = Array.from({ length: N }, () => Array(N).fill(WFC_INFILL_MASK));
    const compoundAnchors: {
      pieceId: "curve2x2" | "chicane";
      rotStep: 0 | 1 | 2 | 3;
      topLeftRow: number;
      topLeftCol: number;
    }[] = [];

    const applyEdgeConstraint = (rr: number, cc: number, dir: typeCardinalDir, socket: typeSocketType) => {
      if (rr < 0 || rr >= N || cc < 0 || cc >= N) return;
      fixedEdgeMasks[rr][cc] &= getStatesMatchingEdge(dir, socket, true);
    };

    // seal chunk boundaries cleanly to matching portal sockets
    for (let i = 0; i < N; i++) {
      applyEdgeConstraint(0, i, 0, i === portals.north ? "ROAD" : "EMPTY");
      applyEdgeConstraint(N - 1, i, 2, i === portals.south ? "ROAD" : "EMPTY");
      applyEdgeConstraint(i, 0, 3, i === portals.west ? "ROAD" : "EMPTY");
      applyEdgeConstraint(i, N - 1, 1, i === portals.east ? "ROAD" : "EMPTY");
    }

    // attempt upgrade of clean four way crossings into ramp up, overpass bridge, ramp down
    for (let cr = 1; cr < N - 1; cr++) {
      for (let cc = 1; cc < N - 1; cc++) {
        const m = roadMask[cr][cc];
        const isFourWay = m[0] && m[1] && m[2] && m[3];
        if (!isFourWay || occupied[cr][cc]) continue;

        const northStraight =
          roadMask[cr - 1][cc][0] && roadMask[cr - 1][cc][2] && !roadMask[cr - 1][cc][1] && !roadMask[cr - 1][cc][3];
        const southStraight =
          roadMask[cr + 1][cc][0] && roadMask[cr + 1][cc][2] && !roadMask[cr + 1][cc][1] && !roadMask[cr + 1][cc][3];

        if (northStraight && southStraight && !occupied[cr - 1][cc] && !occupied[cr + 1][cc] && rng() < 0.75) {
          const sBridge = findExactSingleState("overpassBridge", ["SKY8M", "ROAD", "SKY8M", "ROAD"]);
          const sUp = findExactSingleState("rampUp", ["SKY8M", "EMPTY", "ROAD", "EMPTY"]);
          const sDown = findExactSingleState("rampDown", ["ROAD", "EMPTY", "SKY8M", "EMPTY"]);
          if (sBridge && sUp && sDown) {
            lockedSingleState[cr][cc] = sBridge.index;
            lockedSingleState[cr + 1][cc] = sUp.index;
            lockedSingleState[cr - 1][cc] = sDown.index;
            occupied[cr][cc] = true;
            occupied[cr + 1][cc] = true;
            occupied[cr - 1][cc] = true;
          }
        }
      }
    }

    // attempt upgrade of isolated ninety degree macro bends into sweeping two by two curves
    for (const [tr, tc] of pathNS) {
      if (tr <= 0 || tr >= N - 1 || tc <= 0 || tc >= N - 1) continue;
      if (occupied[tr][tc]) continue;
      const m = roadMask[tr][tc];
      const activeDirs: typeCardinalDir[] = [];
      for (let d = 0; d < 4; d++) {
        if (m[d]) activeDirs.push(d as typeCardinalDir);
      }
      if (activeDirs.length !== 2) continue;
      if (OPPOSITE_DIR[activeDirs[0]] === activeDirs[1]) continue;

      const candidate = resolveCurve2x2ForTurn(tr, tc, activeDirs[0], activeDirs[1]);
      if (!candidate) continue;

      const { topLeftRow, topLeftCol, rotStep, wingCells } = candidate;
      if (topLeftRow < 0 || topLeftRow + 1 >= N || topLeftCol < 0 || topLeftCol + 1 >= N) continue;

      const footprint = getCurve2x2Footprint(rotStep);
      let canReserve = true;
      for (const cellDef of footprint) {
        const rr = topLeftRow + cellDef.dr;
        const cc = topLeftCol + cellDef.dc;
        if (occupied[rr][cc]) {
          canReserve = false;
          break;
        }
        const isWingOrCorner =
          (rr === tr && cc === tc) ||
          wingCells.some(([wr0, wc0]) => wr0 === rr && wc0 === cc);
        if (!isWingOrCorner && isMacroPath[rr][cc]) {
          canReserve = false;
          break;
        }
        // ensure wing cells carry exact straight sockets without extra crossing arms
        if (isWingOrCorner && !(rr === tr && cc === tc)) {
          const mWing = roadMask[rr][cc];
          for (let d = 0; d < 4; d++) {
            const exp = cellDef.exposedSockets[d as typeCardinalDir];
            if (exp !== undefined && (exp === "ROAD") !== mWing[d]) {
              canReserve = false;
              break;
            }
          }
          if (!canReserve) break;
        }
        // check exposed sockets match fixed grid boundary portals
        for (const dirKey of Object.keys(cellDef.exposedSockets)) {
          const dir = Number(dirKey) as typeCardinalDir;
          const req = cellDef.exposedSockets[dir]!;
          if (rr === 0 && dir === 0 && req !== (cc === portals.north ? "ROAD" : "EMPTY")) canReserve = false;
          if (rr === N - 1 && dir === 2 && req !== (cc === portals.south ? "ROAD" : "EMPTY")) canReserve = false;
          if (cc === 0 && dir === 3 && req !== (rr === portals.west ? "ROAD" : "EMPTY")) canReserve = false;
          if (cc === N - 1 && dir === 1 && req !== (rr === portals.east ? "ROAD" : "EMPTY")) canReserve = false;
        }
        if (!canReserve) break;
      }

      if (!canReserve) continue;

      compoundAnchors.push({ pieceId: "curve2x2", rotStep, topLeftRow, topLeftCol });
      for (const cellDef of footprint) {
        const rr = topLeftRow + cellDef.dr;
        const cc = topLeftCol + cellDef.dc;
        occupied[rr][cc] = true;
        // enforce neighbor edge sockets around reserved curve footprint
        for (const dirKey of Object.keys(cellDef.exposedSockets)) {
          const dir = Number(dirKey) as typeCardinalDir;
          const expSocket = cellDef.exposedSockets[dir]!;
          const nr = rr + DIR_DELTAS[dir].dr;
          const nc = cc + DIR_DELTAS[dir].dc;
          applyEdgeConstraint(nr, nc, OPPOSITE_DIR[dir], expSocket);
        }
      }
    }

    // upgrade clean two cell straight stretches into one by two chicanes
    for (let cr = 1; cr < N - 2; cr++) {
      for (let cc = 1; cc < N - 1; cc++) {
        if (occupied[cr][cc] || occupied[cr + 1][cc]) continue;
        const m0 = roadMask[cr][cc];
        const m1 = roadMask[cr + 1][cc];
        const isPureNS0 = m0[0] && m0[2] && !m0[1] && !m0[3];
        const isPureNS1 = m1[0] && m1[2] && !m1[1] && !m1[3];
        if (isPureNS0 && isPureNS1 && rng() < 0.45) {
          compoundAnchors.push({ pieceId: "chicane", rotStep: 0, topLeftRow: cr, topLeftCol: cc });
          occupied[cr][cc] = true;
          occupied[cr + 1][cc] = true;
          const fp = getChicaneFootprint(0);
          for (const cd of fp) {
            for (const dk of Object.keys(cd.exposedSockets)) {
              const d = Number(dk) as typeCardinalDir;
              applyEdgeConstraint(
                cr + cd.dr + DIR_DELTAS[d].dr,
                cc + cd.dc + DIR_DELTAS[d].dc,
                OPPOSITE_DIR[d],
                cd.exposedSockets[d]!,
              );
            }
          }
        }
      }
    }

    // lock remaining non compound macro road cells cleanly matching roadMask
    for (let mr = 0; mr < N; mr++) {
      for (let mc = 0; mc < N; mc++) {
        if (occupied[mr][mc] || !isMacroPath[mr][mc]) continue;
        const m = roadMask[mr][mc];
        const st = findGroundStateForMask(m[0], m[1], m[2], m[3]);
        // ensure locked macro tile preserves any previously forced empty boundary or neighbor edge
        if ((fixedEdgeMasks[mr][mc] & (1 << st.index)) !== 0) {
          lockedSingleState[mr][mc] = st.index;
          occupied[mr][mc] = true;
        } else {
          // constrain all required macro road arms cleanly so wfc bridges seamlessly
          for (let d = 0; d < 4; d++) {
            if (m[d]) applyEdgeConstraint(mr, mc, d as typeCardinalDir, "ROAD");
          }
        }
      }
    }

    // stage three build wave matrix and propagate locked macro constraints via ac three
    const wave = new Int32Array(N * N);
    const idx = (rr: number, cc: number) => rr * N + cc;

    for (let rr = 0; rr < N; rr++) {
      for (let cc = 0; cc < N; cc++) {
        if (lockedSingleState[rr][cc] >= 0) {
          wave[idx(rr, cc)] = 1 << lockedSingleState[rr][cc];
        } else if (occupied[rr][cc]) {
          // compound cell placeholder resolved by compound anchor
          wave[idx(rr, cc)] = -1;
        } else {
          wave[idx(rr, cc)] = fixedEdgeMasks[rr][cc];
        }
      }
    }

    const propagate = (stateWave: Int32Array): boolean => {
      const queue: number[] = [];
      for (let i = 0; i < N * N; i++) {
        if (stateWave[i] !== -1) queue.push(i);
      }

      while (queue.length > 0) {
        const curIdx = queue.pop()!;
        const cr = Math.floor(curIdx / N);
        const cc = curIdx % N;
        const curMask = stateWave[curIdx];
        if (curMask === -1) continue;
        if (curMask === 0) return false;

        for (let d = 0; d < 4; d++) {
          const dir = d as typeCardinalDir;
          const nr = cr + DIR_DELTAS[dir].dr;
          const nc = cc + DIR_DELTAS[dir].dc;
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;

          const nIdx = idx(nr, nc);
          const nMask = stateWave[nIdx];
          if (nMask === -1) continue;

          // compute union of neighbor states compatible with curMask
          let allowedNeighbor = 0;
          for (let s = 0; s < SINGLE_TILE_STATES.length; s++) {
            if ((curMask & (1 << s)) !== 0) {
              allowedNeighbor |= STATE_COMPAT_MASKS[s][dir];
            }
          }

          const nextNeighborMask = nMask & allowedNeighbor;
          if (nextNeighborMask === 0) return false;
          if (nextNeighborMask !== nMask) {
            stateWave[nIdx] = nextNeighborMask;
            queue.push(nIdx);
          }
        }
      }
      return true;
    };

    // stage four minimum entropy collapse loop with stack backtracking
    let backtracks = 0;
    const undoStack: { wave: Int32Array; cellIdx: number; triedBit: number }[] = [];

    let solved = propagate(wave);
    while (backtracks <= 64) {
      if (!solved) {
        const last = undoStack.pop();
        if (!last) break;
        backtracks++;
        wave.set(last.wave);
        wave[last.cellIdx] &= ~last.triedBit;
        if (wave[last.cellIdx] === 0) {
          solved = false;
          continue;
        }
        solved = propagate(wave);
        continue;
      }

      // find uncollapsed single cell with minimum shannon entropy
      let bestCell = -1;
      let bestEntropy = Infinity;
      for (let i = 0; i < N * N; i++) {
        const m = wave[i];
        if (m === -1) continue;
        const count = popCount(m);
        if (count <= 1) continue;
        const ent = computeEntropy(m) + rng() * 0.0001;
        if (ent < bestEntropy) {
          bestEntropy = ent;
          bestCell = i;
        }
      }

      if (bestCell === -1) break;

      const snapshot = new Int32Array(wave);
      const chosenState = pickWeightedState(wave[bestCell], rng);
      const chosenBit = 1 << chosenState;
      if (undoStack.length < 24) {
        undoStack.push({ wave: snapshot, cellIdx: bestCell, triedBit: chosenBit });
      }
      wave[bestCell] = chosenBit;
      solved = propagate(wave);
    }

    if (!solved) continue;

    // materialize solved placements and grid verification metadata
    const placements: typeSolvedPlacement[] = [];
    const grid: typeSolvedGridCell[][] = Array.from({ length: N }, (_, rr) =>
      Array.from({ length: N }, (_, cc) => ({
        row: rr,
        col: cc,
        pieceId: "empty" as typePieceId,
        rotStep: 0 as const,
        sockets: {},
        isMacroAnchor: false,
      })),
    );

    let macroCells = 0;
    let wfcCells = 0;

    for (const anchor of compoundAnchors) {
      const footprint =
        anchor.pieceId === "curve2x2"
          ? getCurve2x2Footprint(anchor.rotStep)
          : getChicaneFootprint(anchor.rotStep);

      const isHorizChicane = anchor.pieceId === "chicane" && (anchor.rotStep === 1 || anchor.rotStep === 3);
      const spanRows: 1 | 2 = anchor.pieceId === "curve2x2" ? 2 : isHorizChicane ? 1 : 2;
      const spanCols: 1 | 2 = anchor.pieceId === "curve2x2" ? 2 : isHorizChicane ? 2 : 1;

      placements.push({
        id: `${anchor.pieceId}_${anchor.topLeftRow}_${anchor.topLeftCol}`,
        pieceId: anchor.pieceId,
        row: anchor.topLeftRow,
        col: anchor.topLeftCol,
        spanRows,
        spanCols,
        rotStep: anchor.rotStep,
        localX: -halfChunk + (anchor.topLeftCol + spanCols * 0.5) * blockSize,
        localZ: -halfChunk + (anchor.topLeftRow + spanRows * 0.5) * blockSize,
        isMacroSpine: true,
      });

      for (const cd of footprint) {
        const rr = anchor.topLeftRow + cd.dr;
        const cc = anchor.topLeftCol + cd.dc;
        grid[rr][cc] = {
          row: rr,
          col: cc,
          pieceId: anchor.pieceId,
          rotStep: anchor.rotStep,
          sockets: { ...cd.exposedSockets },
          isMacroAnchor: true,
        };
        macroCells++;
      }
    }

    for (let rr = 0; rr < N; rr++) {
      for (let cc = 0; cc < N; cc++) {
        const mask = wave[idx(rr, cc)];
        if (mask === -1) continue;

        let chosenIdx = 0;
        for (let s = 0; s < SINGLE_TILE_STATES.length; s++) {
          if ((mask & (1 << s)) !== 0) {
            chosenIdx = s;
            break;
          }
        }
        const st = SINGLE_TILE_STATES[chosenIdx];
        const wasLocked = lockedSingleState[rr][cc] >= 0;
        if (wasLocked) macroCells++;
        else wfcCells++;

        placements.push({
          id: `${st.pieceId}_${rr}_${cc}`,
          pieceId: st.pieceId,
          row: rr,
          col: cc,
          spanRows: 1,
          spanCols: 1,
          rotStep: st.rotStep,
          localX: -halfChunk + (cc + 0.5) * blockSize,
          localZ: -halfChunk + (rr + 0.5) * blockSize,
          isMacroSpine: wasLocked,
        });

        grid[rr][cc] = {
          row: rr,
          col: cc,
          pieceId: st.pieceId,
          rotStep: st.rotStep,
          sockets: {
            0: st.sockets[0],
            1: st.sockets[1],
            2: st.sockets[2],
            3: st.sockets[3],
          },
          isMacroAnchor: wasLocked,
        };
      }
    }

    const errors = validateSolvedChunk(grid, portals);
    bestResult = {
      chunkX,
      chunkZ,
      seed,
      placements,
      grid,
      portals,
      validation: {
        valid: errors.length === 0,
        errors,
        macroCells,
        wfcCells,
        backtracks,
        restarts: restart,
      },
    };
    if (errors.length === 0) return bestResult;
  }

  return bestResult!;
};
