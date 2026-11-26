import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import {
  buildQuadrantGeometries,
  extractFenceParts,
  pushBevelKerbSegment,
  pushWallQuad,
  type typeFencePostTransform,
} from "./trackPieceUtils";

// modular t junction piece connecting north east and south
const TrackPieceTJunction = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize corner fillets, west closed border, centerlines, and fence posts
  const {
    filletRoadGeo,
    edgeLineGeo,
    kerbGeo,
    westKerbGeo,
    barrierGeo,
    railingColliderGeo,
    railingPosts,
    nsDashes,
    ewDashes,
    dashLen,
  } = useMemo(() => {
    const eastCorners = buildQuadrantGeometries([
      [1, -1],
      [1, 1],
    ]);

    // build continuous west closed rumble kerb matching straight rhythm
    const wkPos: number[] = [];
    const wkCol: number[] = [];
    const wkIdx: number[] = [];
    const westTeeth = 16;
    const step = 64 / westTeeth;
    for (let i = 0; i < westTeeth; i++) {
      const z0 = -32 + i * step;
      const z1 = -32 + (i + 1) * step;
      pushBevelKerbSegment(
        wkPos,
        wkCol,
        wkIdx,
        [-14.5, z0],
        [-12.0, z0],
        [-14.5, z1],
        [-12.0, z1],
        i % 2 === 0,
      );
    }
    const wkGeo = new THREE.BufferGeometry();
    wkGeo.setAttribute("position", new THREE.Float32BufferAttribute(wkPos, 3));
    wkGeo.setAttribute("color", new THREE.Float32BufferAttribute(wkCol, 3));
    wkGeo.setIndex(wkIdx);
    wkGeo.computeVertexNormals();

    // combine east corner barriers with closed west barrier wall
    const wPos = Array.from(eastCorners.barrierGeo.getAttribute("position").array);
    const wIdx = Array.from(eastCorners.barrierGeo.getIndex()!.array);
    pushWallQuad(wPos, wIdx, [-14.5, -32], [-14.5, 32], 0.8, 1, 0);
    const combinedWall = new THREE.BufferGeometry();
    combinedWall.setAttribute("position", new THREE.Float32BufferAttribute(wPos, 3));
    combinedWall.setIndex(wIdx);
    combinedWall.computeVertexNormals();

    const cPos = Array.from(eastCorners.railingColliderGeo.getAttribute("position").array);
    const cIdx = Array.from(eastCorners.railingColliderGeo.getIndex()!.array);
    pushWallQuad(cPos, cIdx, [-14.5, -32], [-14.5, 32], 1.0, 1, 0);
    const combinedCol = new THREE.BufferGeometry();
    combinedCol.setAttribute("position", new THREE.Float32BufferAttribute(cPos, 3));
    combinedCol.setIndex(cIdx);
    combinedCol.computeVertexNormals();

    // append west border posts
    const allPosts: typeFencePostTransform[] = [...eastCorners.posts];
    for (let i = 0; i <= 8; i++) {
      allPosts.push({ pos: [-14.5, 0.52, -32 + i * 8], rotY: 0 });
    }

    const dashLength = (64 / 6) * 0.7;

    return {
      filletRoadGeo: eastCorners.filletRoadGeo,
      edgeLineGeo: eastCorners.edgeLineGeo,
      kerbGeo: eastCorners.kerbGeo,
      westKerbGeo: wkGeo,
      barrierGeo: combinedWall,
      railingColliderGeo: combinedCol,
      railingPosts: allPosts,
      nsDashes: [-26.67, -16, 16, 26.67],
      ewDashes: [16, 26.67],
      dashLen: dashLength,
    };
  }, []);

  return (
    // container group for t junction piece
    <group position={position} rotation={rotation}>
      {/* asphalt surface with physical friction */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        {/* north south continuous road artery */}
        <mesh position={[0, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[24, 0.1, 64]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* east branching road stem */}
        <mesh position={[22, 0, 0]} receiveShadow castShadow>
          <boxGeometry args={[20, 0.1, 24]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* curved corner fillet asphalt */}
        <mesh geometry={filletRoadGeo} receiveShadow castShadow>
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* alternating border rumble kerbs */}
        <mesh geometry={kerbGeo} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh geometry={westKerbGeo} castShadow receiveShadow>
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
        <planeGeometry args={[0.4, 64]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh geometry={edgeLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* north south dashed centerline */}
      {nsDashes.map((zPos, idx) => (
        <mesh key={idx} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, dashLen]} />
          <meshBasicMaterial color="#ffea00" />
        </mesh>
      ))}

      {/* east stem dashed centerline */}
      {ewDashes.map((xPos, idx) => (
        <mesh
          key={idx}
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

export default TrackPieceTJunction;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
