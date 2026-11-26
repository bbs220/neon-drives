import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import {
  buildRampSupportWedge,
  buildStraightDeckGeometries,
  extractFenceParts,
} from "./trackPieceUtils";

// modular jump launch ramp climbing eight meters with completely open crest
const TrackPieceRampUp = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  const rampElevation = 8;
  const rampLength = 64;
  const slopeAngle = Math.atan2(rampElevation, rampLength);
  const hypotenuse = Math.sqrt(rampElevation * rampElevation + rampLength * rampLength);

  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize sloped ramp deck kerbs, barrier walls, colliders, dashes, and support wedge
  const {
    kerbGeo,
    barrierGeo,
    railingColliderGeo,
    dashPositions,
    dashLength,
    railingPosts,
    supportGeo,
  } = useMemo(() => {
    const deck = buildStraightDeckGeometries(hypotenuse, 16, 8);
    const support = buildRampSupportWedge(true, rampElevation, rampLength);
    return { ...deck, supportGeo: support };
  }, [hypotenuse]);

  return (
    // container group for jump ramp piece
    <group position={position} rotation={rotation}>
      {/* tilted ramp driving deck with matching locked kerbs and barriers */}
      <group position={[0, rampElevation / 2, 0]} rotation={[slopeAngle, 0, 0]}>
        {/* inclined asphalt ramp road with open launch crest */}
        <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
          <mesh position={[0, 0, 0]} receiveShadow castShadow>
            <boxGeometry args={[24, 0.1, hypotenuse]} />
            <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
          </mesh>

          {/* alternating border rumble kerbs */}
          <mesh geometry={kerbGeo} castShadow receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.4} metalness={0.2} />
          </mesh>
        </RigidBody>

        {/* side guide barriers preventing lateral falls but open at peak */}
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
          railingPosts.map((post, idx) => (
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
        <mesh position={[-11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, hypotenuse]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>
        <mesh position={[11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, hypotenuse]} />
          <meshBasicMaterial color="#00f3ff" />
        </mesh>

        {/* emissive yellow dashed centerline */}
        {dashPositions.map((zPos, idx) => (
          <mesh key={idx} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.4, dashLength]} />
            <meshBasicMaterial color="#ffea00" />
          </mesh>
        ))}
      </group>

      {/* under ramp structural support wedge */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.5}>
        <mesh geometry={supportGeo} receiveShadow castShadow>
          <meshStandardMaterial
            color="#0b0d13"
            roughness={0.85}
            metalness={0.25}
            side={THREE.DoubleSide}
          />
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

export default TrackPieceRampUp;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
