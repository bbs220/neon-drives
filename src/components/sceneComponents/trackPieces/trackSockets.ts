// cardinal edge socket types connecting adjacent track cells
export type typeSocketType = "EMPTY" | "ROAD" | "SKY8M";

// cardinal direction index where north zero east one south two west three
export type typeCardinalDir = 0 | 1 | 2 | 3;

// all supported modular track piece identifiers
export type typePieceId =
  | "empty"
  | "straight"
  | "corner"
  | "tJunction"
  | "crossroad"
  | "deadEnd"
  | "rampUp"
  | "rampDown"
  | "overpassBridge"
  | "curve2x2"
  | "chicane";

// rotated single cell state stored in the wfc superposition bitmask
export type typeTileState = {
  index: number;
  pieceId: Exclude<typePieceId, "curve2x2" | "chicane">;
  rotStep: 0 | 1 | 2 | 3;
  sockets: readonly [typeSocketType, typeSocketType, typeSocketType, typeSocketType];
  weight: number;
};

// sub cell description inside a multi cell compound anchor footprint
export type typeCompoundCellDef = {
  dr: number;
  dc: number;
  exposedSockets: Partial<Record<typeCardinalDir, typeSocketType>>;
};

// direction coordinate deltas ordered north east south west
export const DIR_DELTAS: readonly { dr: number; dc: number }[] = [
  { dr: -1, dc: 0 },
  { dr: 0, dc: 1 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
];

// opposite cardinal direction lookup
export const OPPOSITE_DIR: readonly typeCardinalDir[] = [2, 3, 0, 1];

// rotate cardinal socket tuple counter clockwise around y axis by rotStep ninety degree increments
export const rotateSockets = (
  sockets: readonly [typeSocketType, typeSocketType, typeSocketType, typeSocketType],
  rotStep: 0 | 1 | 2 | 3,
): [typeSocketType, typeSocketType, typeSocketType, typeSocketType] => {
  let cur: [typeSocketType, typeSocketType, typeSocketType, typeSocketType] = [...sockets];
  for (let i = 0; i < rotStep; i++) {
    // rotating counter clockwise around positive y maps east to north south to east west to south north to west
    cur = [cur[1], cur[2], cur[3], cur[0]];
  }
  return cur;
};

// base unrotated single cell archetypes and wfc infill selection weights
const BASE_SINGLE_PIECES: readonly {
  pieceId: typeTileState["pieceId"];
  sockets: readonly [typeSocketType, typeSocketType, typeSocketType, typeSocketType];
  weight: number;
}[] = [
  { pieceId: "empty", sockets: ["EMPTY", "EMPTY", "EMPTY", "EMPTY"], weight: 22 },
  { pieceId: "straight", sockets: ["ROAD", "EMPTY", "ROAD", "EMPTY"], weight: 6 },
  { pieceId: "corner", sockets: ["EMPTY", "ROAD", "ROAD", "EMPTY"], weight: 3 },
  { pieceId: "tJunction", sockets: ["ROAD", "ROAD", "ROAD", "EMPTY"], weight: 1.5 },
  { pieceId: "crossroad", sockets: ["ROAD", "ROAD", "ROAD", "ROAD"], weight: 0.7 },
  { pieceId: "deadEnd", sockets: ["EMPTY", "EMPTY", "ROAD", "EMPTY"], weight: 0.25 },
  { pieceId: "rampUp", sockets: ["SKY8M", "EMPTY", "ROAD", "EMPTY"], weight: 0 },
  { pieceId: "rampDown", sockets: ["ROAD", "EMPTY", "SKY8M", "EMPTY"], weight: 0 },
  { pieceId: "overpassBridge", sockets: ["SKY8M", "ROAD", "SKY8M", "ROAD"], weight: 0 },
];

// deduplicated list of all valid rotated single cell states
export const SINGLE_TILE_STATES: readonly typeTileState[] = (() => {
  const states: typeTileState[] = [];
  const seen = new Set<string>();

  for (const base of BASE_SINGLE_PIECES) {
    const steps: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3];
    for (const rotStep of steps) {
      const rotated = rotateSockets(base.sockets, rotStep);
      const key = `${base.pieceId}:${rotated.join(",")}`;
      if (seen.has(key)) continue;
      seen.add(key);
      states.push({
        index: states.length,
        pieceId: base.pieceId,
        rotStep,
        sockets: rotated,
        weight: base.weight,
      });
    }
  }
  return states;
})();

// bitmask of states allowed to sit adjacent in each cardinal direction
export const STATE_COMPAT_MASKS: readonly [number, number, number, number][] = (() => {
  return SINGLE_TILE_STATES.map((state) => {
    const masks: [number, number, number, number] = [0, 0, 0, 0];
    const dirs: typeCardinalDir[] = [0, 1, 2, 3];
    for (const dir of dirs) {
      const opp = OPPOSITE_DIR[dir];
      const needSocket = state.sockets[dir];
      let mask = 0;
      for (const candidate of SINGLE_TILE_STATES) {
        if (candidate.sockets[opp] === needSocket) {
          mask |= 1 << candidate.index;
        }
      }
      masks[dir] = mask;
    }
    return masks;
  });
})();

// full bitmask covering all single cell states
export const ALL_STATES_MASK: number = (1 << SINGLE_TILE_STATES.length) - 1;

// wfc infill allowed state bitmask excluding elevation ramps and bridges outside macro spine
export const WFC_INFILL_MASK: number = (() => {
  let mask = 0;
  for (const st of SINGLE_TILE_STATES) {
    if (st.weight > 0) {
      mask |= 1 << st.index;
    }
  }
  return mask;
})();

// return bitmask of states whose specified edge matches the target socket type
export const getStatesMatchingEdge = (
  dir: typeCardinalDir,
  socket: typeSocketType,
  groundOnly = true,
): number => {
  let mask = 0;
  for (const st of SINGLE_TILE_STATES) {
    if (groundOnly && st.weight <= 0) continue;
    if (st.sockets[dir] === socket) {
      mask |= 1 << st.index;
    }
  }
  return mask;
};

// resolve exact single cell state matching target piece id and four edge sockets
export const findExactSingleState = (
  pieceId: typeTileState["pieceId"],
  sockets: readonly [typeSocketType, typeSocketType, typeSocketType, typeSocketType],
): typeTileState | null => {
  for (const st of SINGLE_TILE_STATES) {
    if (
      st.pieceId === pieceId &&
      st.sockets[0] === sockets[0] &&
      st.sockets[1] === sockets[1] &&
      st.sockets[2] === sockets[2] &&
      st.sockets[3] === sockets[3]
    ) {
      return st;
    }
  }
  return null;
};

// resolve optimal ground road tile state from boolean cardinal road connectivity
export const findGroundStateForMask = (
  hasN: boolean,
  hasE: boolean,
  hasS: boolean,
  hasW: boolean,
): typeTileState => {
  const n: typeSocketType = hasN ? "ROAD" : "EMPTY";
  const e: typeSocketType = hasE ? "ROAD" : "EMPTY";
  const s: typeSocketType = hasS ? "ROAD" : "EMPTY";
  const w: typeSocketType = hasW ? "ROAD" : "EMPTY";
  for (const st of SINGLE_TILE_STATES) {
    if (
      st.weight > 0 &&
      st.sockets[0] === n &&
      st.sockets[1] === e &&
      st.sockets[2] === s &&
      st.sockets[3] === w
    ) {
      return st;
    }
  }
  return SINGLE_TILE_STATES[0];
};

// return occupied cells and exposed boundary sockets for two by two sweeping curve by rotation
export const getCurve2x2Footprint = (rotStep: 0 | 1 | 2 | 3): typeCompoundCellDef[] => {
  if (rotStep === 0) {
    return [
      { dr: 0, dc: 0, exposedSockets: { 0: "EMPTY", 3: "EMPTY" } },
      { dr: 0, dc: 1, exposedSockets: { 0: "EMPTY", 1: "ROAD" } },
      { dr: 1, dc: 0, exposedSockets: { 2: "ROAD", 3: "EMPTY" } },
      { dr: 1, dc: 1, exposedSockets: { 1: "EMPTY", 2: "EMPTY" } },
    ];
  }
  if (rotStep === 1) {
    return [
      { dr: 0, dc: 0, exposedSockets: { 0: "ROAD", 3: "EMPTY" } },
      { dr: 0, dc: 1, exposedSockets: { 0: "EMPTY", 1: "EMPTY" } },
      { dr: 1, dc: 0, exposedSockets: { 2: "EMPTY", 3: "EMPTY" } },
      { dr: 1, dc: 1, exposedSockets: { 1: "ROAD", 2: "EMPTY" } },
    ];
  }
  if (rotStep === 2) {
    return [
      { dr: 0, dc: 0, exposedSockets: { 0: "EMPTY", 3: "EMPTY" } },
      { dr: 0, dc: 1, exposedSockets: { 0: "ROAD", 1: "EMPTY" } },
      { dr: 1, dc: 0, exposedSockets: { 2: "EMPTY", 3: "ROAD" } },
      { dr: 1, dc: 1, exposedSockets: { 1: "EMPTY", 2: "EMPTY" } },
    ];
  }
  return [
    { dr: 0, dc: 0, exposedSockets: { 0: "EMPTY", 3: "ROAD" } },
    { dr: 0, dc: 1, exposedSockets: { 0: "EMPTY", 1: "EMPTY" } },
    { dr: 1, dc: 0, exposedSockets: { 2: "EMPTY", 3: "EMPTY" } },
    { dr: 1, dc: 1, exposedSockets: { 1: "EMPTY", 2: "ROAD" } },
  ];
};

// return occupied cells and exposed boundary sockets for one by two chicane by rotation
export const getChicaneFootprint = (rotStep: 0 | 1 | 2 | 3): typeCompoundCellDef[] => {
  if (rotStep === 0 || rotStep === 2) {
    return [
      { dr: 0, dc: 0, exposedSockets: { 0: "ROAD", 1: "EMPTY", 3: "EMPTY" } },
      { dr: 1, dc: 0, exposedSockets: { 1: "EMPTY", 2: "ROAD", 3: "EMPTY" } },
    ];
  }
  return [
    { dr: 0, dc: 0, exposedSockets: { 0: "EMPTY", 2: "EMPTY", 3: "ROAD" } },
    { dr: 0, dc: 1, exposedSockets: { 0: "EMPTY", 1: "ROAD", 2: "EMPTY" } },
  ];
};
