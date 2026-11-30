import { useEffect } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { worldConstants } from "../../../constants/worldConstants";
import { useTweakpane } from "../../../hooks/useTweakpane";
import {
  GROUND_GRID_DEFAULT_PARAMS,
  updateGroundGridMaterial,
  type typeGroundGridParams,
} from "../trackPieces/groundGridMaterial";
import type { typeActiveChunk } from "./worker/chunk.worker";

type GroundTileProps = {
  chunkX: number;
  chunkZ: number;
};

const GroundTile = ({ chunkX, chunkZ }: GroundTileProps) => {
  const posX = chunkX * worldConstants.chunkSize;
  const posZ = chunkZ * worldConstants.chunkSize;

  // dynamically pull halfCell so Ground and Roads stay aligned
  const halfChunk = worldConstants.chunkSize / 2;
  const groundTopY =
    worldConstants.groundOffset + worldConstants.groundHeight / 2;

  return (
    <group position={[posX, 0, posZ]}>
      <RigidBody type="fixed" colliders={false} position={[0, 0, 0]}>
        {/* solid floor collider underneath surface to prevent drop through */}
        <CuboidCollider
          args={[halfChunk, 0.5, halfChunk]}
          position={[0, groundTopY - 0.5, 0]}
          friction={2}
        />
      </RigidBody>
    </group>
  );
};

type typeGroundProps = {
  activeChunks: typeActiveChunk[];
};

const ProceduralGround = ({ activeChunks }: typeGroundProps) => {
  // ground grid shader controls synced globally to piece base meshes
  const gridParams = useTweakpane(
    { title: "📔 Ground Grid", expanded: false },
    {
      gridSize: {
        value: GROUND_GRID_DEFAULT_PARAMS.gridSize,
        min: 16.0,
        max: 128.0,
        step: 16,
      },
      subGridSize: {
        value: GROUND_GRID_DEFAULT_PARAMS.subGridSize,
        min: 4.0,
        max: 32.0,
        step: 4,
      },
      crossSize: {
        value: GROUND_GRID_DEFAULT_PARAMS.crossSize,
        min: 0.01,
        max: 0.5,
      },
      crossOpacity: {
        value: GROUND_GRID_DEFAULT_PARAMS.crossOpacity,
        min: 0.0,
        max: 1.0,
      },
      gridThickness: {
        value: GROUND_GRID_DEFAULT_PARAMS.gridThickness,
        min: 0.1,
        max: 5.0,
        step: 0.1,
      },
      lineColor: { value: GROUND_GRID_DEFAULT_PARAMS.lineColor },
      crossColor: { value: GROUND_GRID_DEFAULT_PARAMS.crossColor },
      bgColor: { value: GROUND_GRID_DEFAULT_PARAMS.bgColor },
    },
  );

  useEffect(() => {
    updateGroundGridMaterial(gridParams as typeGroundGridParams);
  }, [gridParams]);

  return (
    <group>
      {activeChunks.map((c) => (
        <GroundTile
          key={`island_chunk_${c.chunkX}_${c.chunkZ}`}
          chunkX={c.chunkX}
          chunkZ={c.chunkZ}
        />
      ))}
    </group>
  );
};

export default ProceduralGround;
