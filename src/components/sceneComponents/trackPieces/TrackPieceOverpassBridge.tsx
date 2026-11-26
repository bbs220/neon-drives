import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import {
  buildStraightDeckGeometries,
  extractFenceParts,
} from "./trackPieceUtils";

// one by one multi level overpass bridge crossing ground east west road
const TrackPieceOverpassBridge = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  const deckElevation = 8;

  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize deck kerbs, barrier walls, colliders, dashes, and support pillar positions
  const {
    kerbGeo,
    barrierGeo,
    railingColliderGeo,
    dashPositions,
    dashLength,
    railingPosts,
    pillarPositions,
  } = useMemo(() => {
    const deck = buildStraightDeckGeometries(64, 16, 8);
    const pillars: [number, number, number][] = [
      [-17, 3.8, -17],
      [17, 3.8, -17],
      [-17, 3.8, 17],
      [17, 3.8, 17],
    ];
    return { ...deck, pillarPositions: pillars };
  }, []);

  return (
    // container group for overpass bridge piece
    <group position={position} rotation={rotation}>
      {/* lower east west ground road passing underneath bridge */}
      <group rotation={[0, Math.PI / 2, 0]}>
        <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
          <mesh position={[0, 0, 0]} receiveShadow castShadow>
            <boxGeometry args={[24, 0.1, 64]} />
            <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
          </mesh>

          <mesh geometry={kerbGeo} castShadow receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.4} metalness={0.2} />
          </mesh>
        </RigidBody>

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

        {showBarriers &&
          railingPosts.map((post, idx) => (
            <group
              key={`low_${idx}`}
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

        {/* lower road edge striping and centerline */}
        <mesh position={[-11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, 64]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>
        <mesh position={[11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, 64]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>
        {dashPositions.map((zPos, idx) => (
          <mesh key={`low_d_${idx}`} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.4, dashLength]} />
            <meshBasicMaterial color="#ffea00" />
          </mesh>
        ))}
      </group>

      {/* elevated north south bridge deck spanning eight meters high */}
      <group position={[0, deckElevation, 0]}>
        <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
          <mesh position={[0, 0, 0]} receiveShadow castShadow>
            <boxGeometry args={[24, 0.1, 64]} />
            <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
          </mesh>

          <mesh geometry={kerbGeo} castShadow receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.4} metalness={0.2} />
          </mesh>
        </RigidBody>

        {/* structural steel underside bridge slab */}
        <RigidBody type="fixed" colliders="cuboid" friction={0.5}>
          <mesh position={[0, -0.35, 0]} receiveShadow castShadow>
            <boxGeometry args={[29, 0.6, 64]} />
            <meshStandardMaterial color="#161922" roughness={0.6} metalness={0.75} />
          </mesh>
        </RigidBody>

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

        {showBarriers &&
          railingPosts.map((post, idx) => (
            <group
              key={`high_${idx}`}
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

        {/* elevated road edge striping and centerline */}
        <mesh position={[-11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, 64]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>
        <mesh position={[11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, 64]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>
        {dashPositions.map((zPos, idx) => (
          <mesh key={`high_d_${idx}`} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.4, dashLength]} />
            <meshBasicMaterial color="#ffea00" />
          </mesh>
        ))}
      </group>

      {/* corner structural support pylons clear of both roadways */}
      <RigidBody type="fixed" colliders="cuboid" friction={0.5}>
        {pillarPositions.map((pPos, idx) => (
          <mesh key={idx} position={pPos} castShadow receiveShadow>
            <boxGeometry args={[2.2, 7.6, 2.2]} />
            <meshStandardMaterial color="#1b1e26" roughness={0.55} metalness={0.7} />
          </mesh>
        ))}
        {/* transverse steel support girders beneath elevated deck */}
        <mesh position={[0, 7.25, -17]} castShadow receiveShadow>
          <boxGeometry args={[36, 0.7, 1.8]} />
          <meshStandardMaterial color="#161922" roughness={0.6} metalness={0.75} />
        </mesh>
        <mesh position={[0, 7.25, 17]} castShadow receiveShadow>
          <boxGeometry args={[36, 0.7, 1.8]} />
          <meshStandardMaterial color="#161922" roughness={0.6} metalness={0.75} />
        </mesh>
      </RigidBody>

      {/* ground foundation plate */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[64, 64]} />
        <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
      </mesh>
    </group>
  );
};

export default TrackPieceOverpassBridge;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
