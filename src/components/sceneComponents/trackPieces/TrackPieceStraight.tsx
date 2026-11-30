import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import FencePostsInstanced from "./FencePostsInstanced";
import { TRACK_GROUND_TOP_Y } from "./trackPieceUtils";

// helper to build straight rumble kerb sloping down to touch ground
const createStraightKerb = (
  xRoad: number,
  xApex: number,
  isRight: boolean,
  length = 64,
  teeth = 16,
) => {
  const geo = new THREE.BufferGeometry();
  const pos: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const halfLen = length / 2;
  const step = length / teeth;
  const skirtBottomY = TRACK_GROUND_TOP_Y - 0.04;

  for (let i = 0; i < teeth; i++) {
    const z0 = -halfLen + i * step;
    const z1 = -halfLen + (i + 1) * step;
    const isCyan = i % 2 === 0;
    const r = isCyan ? 0.0 : 1.0;
    const g = isCyan ? 0.95 : 0.0;
    const b = 1.0;

    // top banked bevel face sloping down from road edge to ground
    const baseIdx = pos.length / 3;
    pos.push(xApex, TRACK_GROUND_TOP_Y, z0);
    pos.push(xRoad, 0.055, z0);
    pos.push(xApex, TRACK_GROUND_TOP_Y, z1);
    pos.push(xRoad, 0.055, z1);

    for (let c = 0; c < 4; c++) {
      colors.push(r, g, b);
    }

    if (isRight) {
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
      indices.push(baseIdx + 1, baseIdx + 3, baseIdx + 2);
    } else {
      indices.push(baseIdx, baseIdx + 2, baseIdx + 1);
      indices.push(baseIdx + 1, baseIdx + 2, baseIdx + 3);
    }

    // shallow outer skirt anchored underneath ground contact edge
    const backIdx = pos.length / 3;
    pos.push(xApex, TRACK_GROUND_TOP_Y, z0);
    pos.push(xApex, skirtBottomY, z0);
    pos.push(xApex, TRACK_GROUND_TOP_Y, z1);
    pos.push(xApex, skirtBottomY, z1);

    for (let c = 0; c < 4; c++) {
      colors.push(r * 0.7, g * 0.7, b * 0.7);
    }

    if (isRight) {
      indices.push(backIdx, backIdx + 2, backIdx + 1);
      indices.push(backIdx + 1, backIdx + 2, backIdx + 3);
    } else {
      indices.push(backIdx, backIdx + 1, backIdx + 2);
      indices.push(backIdx + 1, backIdx + 3, backIdx + 2);
    }
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

// one by one straight road piece spanning sixty four meters
const TrackPieceStraight = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);

  // extract renderable meshes from loaded fence prop
  const fenceParts = useMemo(() => {
    const parts: {
      geometry: THREE.BufferGeometry;
      material: THREE.Material | THREE.Material[];
    }[] = [];
    fenceGLTF.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        parts.push({
          geometry: mesh.geometry,
          material: mesh.material,
        });
      }
    });
    return parts;
  }, [fenceGLTF]);

  // memoize all procedural geometries for the straight section
  const {
    leftKerbGeo,
    rightKerbGeo,
    dashPositions,
    dashLength,
    railingPosts,
  } = useMemo(() => {
    const leftKerb = createStraightKerb(-12.0, -14.5, false, 64, 16);
    const rightKerb = createStraightKerb(12.0, 14.5, true, 64, 16);

    // dashed centerline positions matching curve rhythm
    const numDashes = 6;
    const step = 64 / numDashes;
    const dashLen = step * 0.7;
    const dashes: number[] = [];
    for (let i = 0; i < numDashes; i++) {
      dashes.push(-32 + (i + 0.5) * step);
    }

    // vertical fence posts aligned with every second kerb tooth
    const postY = 0.52 + TRACK_GROUND_TOP_Y;
    const posts: { pos: [number, number, number]; rotY: number }[] = [];
    const postCount = 8;
    const postStep = 64 / postCount;
    for (let i = 0; i <= postCount; i++) {
      const zPos = -32 + i * postStep;
      posts.push({
        pos: [14.5, postY, zPos],
        rotY: Math.PI,
      });
      posts.push({
        pos: [-14.5, postY, zPos],
        rotY: 0,
      });
    }

    return {
      leftKerbGeo: leftKerb,
      rightKerbGeo: rightKerb,
      dashPositions: dashes,
      dashLength: dashLen,
      railingPosts: posts,
    };
  }, []);

  return (
    // container group for the straight track piece
    <group position={position} rotation={rotation}>
      {/* asphalt road surface and physical kerb collision mesh */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        <mesh position={[0, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[24, 0.1, 64]} />
          <meshStandardMaterial
            color="#141418"
            roughness={0.82}
            metalness={0.15}
          />
        </mesh>

        {/* alternating border rumble kerbs */}
        <mesh geometry={leftKerbGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>
        <mesh geometry={rightKerbGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>
      </RigidBody>

      {/* vertical railing support posts */}
      {showBarriers && (
        <FencePostsInstanced fenceParts={fenceParts} posts={railingPosts} />
      )}

      {/* solid outer and inner edge striping */}
      <mesh position={[-11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.4, 64]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh position={[11.5, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.4, 64]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* emissive yellow dashed centerline */}
      {dashPositions.map((zPos, idx) => (
        <mesh
          key={idx}
          position={[0, 0.065, zPos]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.4, dashLength]} />
          <meshBasicMaterial color="#ffea00" />
        </mesh>
      ))}

      {/* ground foundation plate with subtle dark synthwave styling */}
      <mesh position={[0, TRACK_GROUND_TOP_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[64, 64]} />
        <meshStandardMaterial
          color="#07070a"
          roughness={0.95}
          metalness={0.05}
        />
      </mesh>
    </group>
  );
};

export default TrackPieceStraight;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
