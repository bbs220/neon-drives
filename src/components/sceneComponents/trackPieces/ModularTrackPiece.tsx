import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { CuboidCollider, RigidBody, TrimeshCollider } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import FencePostsInstanced from "./FencePostsInstanced";
import {
  getTrackPieceBundle,
  trackSharedMaterials,
  type typeRoadPieceId,
} from "./trackPieceGeometries";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import { extractFenceParts } from "./trackPieceUtils";

type typeModularTrackPieceProps = typeTrackPieceProps & {
  pieceId: typeRoadPieceId;
};

// shared single piece renderer using premerged geometries for previewer and standalone usage
const ModularTrackPiece = ({
  pieceId,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeModularTrackPieceProps) => {
  const bundle = useMemo(() => getTrackPieceBundle(pieceId), [pieceId]);
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  return (
    <group position={position} rotation={rotation}>
      {/* static road and kerb physics colliders */}
      <RigidBody type="fixed" colliders={false} friction={0.9}>
        <TrimeshCollider args={[bundle.roadCollider.vertices, bundle.roadCollider.indices]} />
        {bundle.supportCollider && (
          <TrimeshCollider
            args={[bundle.supportCollider.vertices, bundle.supportCollider.indices]}
            friction={0.5}
          />
        )}
        {bundle.structureCuboids.map((cub, idx) => (
          <CuboidCollider
            key={idx}
            args={cub.halfExtents}
            position={cub.position}
            friction={0.5}
          />
        ))}
      </RigidBody>

      {/* premerged visual submeshes grouped by material */}
      <mesh
        geometry={bundle.asphaltGeo}
        material={trackSharedMaterials.asphalt}
        receiveShadow
        castShadow
      />
      <mesh
        geometry={bundle.kerbGeo}
        material={trackSharedMaterials.kerb}
        receiveShadow
        castShadow
      />
      <mesh geometry={bundle.cyanGeo} material={trackSharedMaterials.cyan} />
      <mesh geometry={bundle.yellowGeo} material={trackSharedMaterials.yellow} />
      <mesh
        geometry={bundle.foundationGeo}
        material={trackSharedMaterials.foundation}
        receiveShadow
      />

      {bundle.supportGeo && (
        <mesh
          geometry={bundle.supportGeo}
          material={trackSharedMaterials.rampSupport}
          receiveShadow
          castShadow
        />
      )}
      {bundle.steelGeo && (
        <mesh
          geometry={bundle.steelGeo}
          material={trackSharedMaterials.bridgeSteel}
          receiveShadow
          castShadow
        />
      )}
      {bundle.pillarGeo && (
        <mesh
          geometry={bundle.pillarGeo}
          material={trackSharedMaterials.bridgePillar}
          receiveShadow
          castShadow
        />
      )}

      {showBarriers && (
        <FencePostsInstanced fenceParts={fenceParts} matrices={bundle.postLocalMatrices} />
      )}
    </group>
  );
};

export default ModularTrackPiece;

useGLTF.preload(propSet.fenceSmall);
