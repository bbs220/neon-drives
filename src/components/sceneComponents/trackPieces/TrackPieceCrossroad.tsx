import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import { buildQuadrantGeometries, extractFenceParts } from "./trackPieceUtils";

// modular four way crossroad intersection piece
const TrackPieceCrossroad = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize all four corner fillets, kerbs, barriers, and fence posts
  const {
    filletRoadGeo,
    edgeLineGeo,
    kerbGeo,
    barrierGeo,
    railingColliderGeo,
    posts,
    armDashes,
    dashLen,
  } = useMemo(() => {
    const geom = buildQuadrantGeometries([
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ]);

    return {
      ...geom,
      armDashes: [-26.67, -16, 16, 26.67],
      dashLen: (64 / 6) * 0.7,
    };
  }, []);

  return (
    // container group for crossroad piece
    <group position={position} rotation={rotation}>
      {/* asphalt surface with physical friction */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        {/* north south avenue */}
        <mesh position={[0, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[24, 0.1, 64]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* east west cross avenue wings */}
        <mesh position={[-22, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[20, 0.1, 24]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>
        <mesh position={[22, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[20, 0.1, 24]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* rounded corner fillet asphalt patches */}
        <mesh geometry={filletRoadGeo} receiveShadow castShadow>
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* four quadrant striped rumble kerbs */}
        <mesh geometry={kerbGeo} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.4} metalness={0.2} />
        </mesh>
      </RigidBody>

      {/* physical railing collision wall */}
      {showBarriers && (
        <RigidBody type="fixed" colliders="trimesh" friction={0.15} restitution={0.15}>
          <mesh geometry={railingColliderGeo}>
            <meshStandardMaterial
              color="#00f3ff"
              transparent
              opacity={0.08}
              roughness={0.2}
              metalness={0.8}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </RigidBody>
      )}

      {/* lower solid crash barrier wall */}
      {showBarriers && (
        <mesh geometry={barrierGeo} receiveShadow castShadow>
          <meshStandardMaterial
            color="#1f232b"
            roughness={0.5}
            metalness={0.8}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* vertical railing support posts */}
      {showBarriers &&
        posts.map((post, idx) => (
          <group
            key={idx}
            position={post.pos}
            rotation={[0, post.rotY, 0]}
            scale={[1.4, 1.0, 1.4]}
          >
            {fenceParts.map((part, pIdx) => (
              <mesh
                key={pIdx}
                geometry={part.geometry}
                material={part.material}
                castShadow
                receiveShadow
              />
            ))}
          </group>
        ))}

      {/* solid cyan edge boundary striping */}
      <mesh geometry={edgeLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* dashed centerlines leading into intersection */}
      {armDashes.map((zPos, idx) => (
        <mesh key={`ns_${idx}`} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, dashLen]} />
          <meshBasicMaterial color="#ffea00" />
        </mesh>
      ))}

      {armDashes.map((xPos, idx) => (
        <mesh
          key={`ew_${idx}`}
          position={[xPos, 0.065, 0]}
          rotation={[-Math.PI / 2, 0, Math.PI / 2]}
        >
          <planeGeometry args={[0.4, dashLen]} />
          <meshBasicMaterial color="#ffea00" />
        </mesh>
      ))}

      {/* ground foundation plate */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[64, 64]} />
        <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
      </mesh>
    </group>
  );
};

export default TrackPieceCrossroad;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
