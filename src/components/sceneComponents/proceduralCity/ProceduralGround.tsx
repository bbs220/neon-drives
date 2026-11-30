import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { worldConstants } from "../../../constants/worldConstants";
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
