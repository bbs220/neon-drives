import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// helper to build curved annular strip geometry for single cell corner
const createCornerStrip = (
  rInner: number,
  rOuter: number,
  yPos: number,
  segments = 36,
) => {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * (Math.PI / 2);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);

    positions.push(32 - rInner * cosA, yPos, 32 - rInner * sinA);
    uvs.push(0, t);
    positions.push(32 - rOuter * cosA, yPos, 32 - rOuter * sinA);
    uvs.push(1, t);

    if (i < segments) {
      const v0 = i * 2;
      const v1 = i * 2 + 1;
      const v2 = (i + 1) * 2;
      const v3 = (i + 1) * 2 + 1;
      indices.push(v0, v2, v1);
      indices.push(v1, v2, v3);
    }
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

// one by one tight street corner piece spanning sixty four meters
const TrackPieceCorner = ({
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

  // memoize all procedural geometries for the tight corner turn
  const {
    roadGeo,
    innerLineGeo,
    outerLineGeo,
    centerlineGeo,
    innerKerbGeo,
    outerKerbGeo,
    barrierGeo,
    railingColliderGeo,
    railingPosts,
  } = useMemo(() => {
    // asphalt driving surface
    const road = createCornerStrip(20, 44, 0.05, 36);

    // edge lane boundary lines
    const innerLine = createCornerStrip(20.3, 20.7, 0.06, 36);
    const outerLine = createCornerStrip(43.3, 43.7, 0.06, 36);

    // dashed center line geometry
    const centerGeo = new THREE.BufferGeometry();
    const cPositions: number[] = [];
    const cIndices: number[] = [];
    const numDashes = 5;
    const totalAngle = Math.PI / 2;
    const step = totalAngle / numDashes;
    let vOffset = 0;

    for (let i = 0; i < numDashes; i++) {
      const aStart = i * step + step * 0.15;
      const aEnd = aStart + step * 0.7;
      const segmentsPerDash = 3;

      for (let s = 0; s <= segmentsPerDash; s++) {
        const t = s / segmentsPerDash;
        const curA = aStart + t * (aEnd - aStart);
        const cosA = Math.cos(curA);
        const sinA = Math.sin(curA);

        cPositions.push(32 - 31.8 * cosA, 0.065, 32 - 31.8 * sinA);
        cPositions.push(32 - 32.2 * cosA, 0.065, 32 - 32.2 * sinA);

        if (s < segmentsPerDash) {
          const v0 = vOffset + s * 2;
          const v1 = vOffset + s * 2 + 1;
          const v2 = vOffset + (s + 1) * 2;
          const v3 = vOffset + (s + 1) * 2 + 1;
          cIndices.push(v0, v2, v1);
          cIndices.push(v1, v2, v3);
        }
      }
      vOffset += (segmentsPerDash + 1) * 2;
    }

    centerGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(cPositions, 3),
    );
    centerGeo.setIndex(cIndices);
    centerGeo.computeVertexNormals();

    // inner apex rumble kerb with elevated beveled teeth
    const kerb = new THREE.BufferGeometry();
    const kPos: number[] = [];
    const kColors: number[] = [];
    const kIndices: number[] = [];
    const kerbTeeth = 12;
    const kerbStep = totalAngle / kerbTeeth;

    for (let i = 0; i < kerbTeeth; i++) {
      const a0 = i * kerbStep;
      const a1 = (i + 1) * kerbStep;
      const isCyan = i % 2 === 0;
      const r = isCyan ? 0.0 : 1.0;
      const g = isCyan ? 0.95 : 0.0;
      const b = 1.0;

      const baseIdx = kPos.length / 3;
      kPos.push(32 - 17.5 * Math.cos(a0), 0.44, 32 - 17.5 * Math.sin(a0));
      kPos.push(32 - 20.0 * Math.cos(a0), 0.06, 32 - 20.0 * Math.sin(a0));
      kPos.push(32 - 17.5 * Math.cos(a1), 0.44, 32 - 17.5 * Math.sin(a1));
      kPos.push(32 - 20.0 * Math.cos(a1), 0.06, 32 - 20.0 * Math.sin(a1));

      for (let c = 0; c < 4; c++) {
        kColors.push(r, g, b);
      }

      kIndices.push(baseIdx, baseIdx + 2, baseIdx + 1);
      kIndices.push(baseIdx + 1, baseIdx + 2, baseIdx + 3);

      const backBaseIdx = kPos.length / 3;
      kPos.push(32 - 17.5 * Math.cos(a0), 0.44, 32 - 17.5 * Math.sin(a0));
      kPos.push(32 - 17.5 * Math.cos(a0), 0.0, 32 - 17.5 * Math.sin(a0));
      kPos.push(32 - 17.5 * Math.cos(a1), 0.44, 32 - 17.5 * Math.sin(a1));
      kPos.push(32 - 17.5 * Math.cos(a1), 0.0, 32 - 17.5 * Math.sin(a1));

      for (let c = 0; c < 4; c++) {
        kColors.push(r * 0.7, g * 0.7, b * 0.7);
      }

      kIndices.push(backBaseIdx, backBaseIdx + 1, backBaseIdx + 2);
      kIndices.push(backBaseIdx + 1, backBaseIdx + 3, backBaseIdx + 2);
    }

    kerb.setAttribute("position", new THREE.Float32BufferAttribute(kPos, 3));
    kerb.setAttribute("color", new THREE.Float32BufferAttribute(kColors, 3));
    kerb.setIndex(kIndices);
    kerb.computeVertexNormals();

    // outer apex rumble kerb with elevated beveled teeth
    const outKerb = new THREE.BufferGeometry();
    const okPos: number[] = [];
    const okColors: number[] = [];
    const okIndices: number[] = [];

    for (let i = 0; i < kerbTeeth; i++) {
      const a0 = i * kerbStep;
      const a1 = (i + 1) * kerbStep;
      const isCyan = i % 2 === 0;
      const r = isCyan ? 0.0 : 1.0;
      const g = isCyan ? 0.95 : 0.0;
      const b = 1.0;

      const baseIdx = okPos.length / 3;
      okPos.push(32 - 46.5 * Math.cos(a0), 0.44, 32 - 46.5 * Math.sin(a0));
      okPos.push(32 - 44.0 * Math.cos(a0), 0.06, 32 - 44.0 * Math.sin(a0));
      okPos.push(32 - 46.5 * Math.cos(a1), 0.44, 32 - 46.5 * Math.sin(a1));
      okPos.push(32 - 44.0 * Math.cos(a1), 0.06, 32 - 44.0 * Math.sin(a1));

      for (let c = 0; c < 4; c++) {
        okColors.push(r, g, b);
      }

      okIndices.push(baseIdx, baseIdx + 1, baseIdx + 2);
      okIndices.push(baseIdx + 1, baseIdx + 3, baseIdx + 2);

      const backBaseIdx = okPos.length / 3;
      okPos.push(32 - 46.5 * Math.cos(a0), 0.44, 32 - 46.5 * Math.sin(a0));
      okPos.push(32 - 46.5 * Math.cos(a0), 0.0, 32 - 46.5 * Math.sin(a0));
      okPos.push(32 - 46.5 * Math.cos(a1), 0.44, 32 - 46.5 * Math.sin(a1));
      okPos.push(32 - 46.5 * Math.cos(a1), 0.0, 32 - 46.5 * Math.sin(a1));

      for (let c = 0; c < 4; c++) {
        okColors.push(r * 0.7, g * 0.7, b * 0.7);
      }

      okIndices.push(backBaseIdx, backBaseIdx + 2, backBaseIdx + 1);
      okIndices.push(backBaseIdx + 1, backBaseIdx + 2, backBaseIdx + 3);
    }

    outKerb.setAttribute("position", new THREE.Float32BufferAttribute(okPos, 3));
    outKerb.setAttribute("color", new THREE.Float32BufferAttribute(okColors, 3));
    outKerb.setIndex(okIndices);
    outKerb.computeVertexNormals();

    // outer crash barrier wall
    const wallGeo = new THREE.BufferGeometry();
    const wPos: number[] = [];
    const wIndices: number[] = [];
    const wallSegments = 36;

    const addCurvedWall = (
      targetPos: number[],
      targetIndices: number[],
      radius: number,
      height: number,
      flipNormal: boolean,
    ) => {
      const offset = targetPos.length / 3;
      for (let i = 0; i <= wallSegments; i++) {
        const t = i / wallSegments;
        const a = t * totalAngle;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);

        targetPos.push(32 - radius * cosA, 0.0, 32 - radius * sinA);
        targetPos.push(32 - radius * cosA, height, 32 - radius * sinA);

        if (i < wallSegments) {
          const v0 = offset + i * 2;
          const v1 = offset + i * 2 + 1;
          const v2 = offset + (i + 1) * 2;
          const v3 = offset + (i + 1) * 2 + 1;
          if (flipNormal) {
            targetIndices.push(v0, v2, v1);
            targetIndices.push(v1, v2, v3);
          } else {
            targetIndices.push(v0, v1, v2);
            targetIndices.push(v1, v3, v2);
          }
        }
      }
    };

    addCurvedWall(wPos, wIndices, 46.5, 0.8, false);
    addCurvedWall(wPos, wIndices, 17.5, 0.8, true);

    wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wPos, 3));
    wallGeo.setIndex(wIndices);
    wallGeo.computeVertexNormals();

    // tall railing collider wall spanning one meter
    const colGeo = new THREE.BufferGeometry();
    const colPos: number[] = [];
    const colIndices: number[] = [];

    addCurvedWall(colPos, colIndices, 46.5, 1.0, false);
    addCurvedWall(colPos, colIndices, 17.5, 1.0, true);

    colGeo.setAttribute("position", new THREE.Float32BufferAttribute(colPos, 3));
    colGeo.setIndex(colIndices);
    colGeo.computeVertexNormals();

    // vertical support posts along both kerb borders
    const posts: { pos: [number, number, number]; rotY: number }[] = [];
    const postCount = 6;
    for (let i = 0; i <= postCount; i++) {
      const a = (i / postCount) * totalAngle;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      posts.push({
        pos: [32 - 46.5 * cosA, 0.52, 32 - 46.5 * sinA],
        rotY: -a,
      });
      posts.push({
        pos: [32 - 17.5 * cosA, 0.52, 32 - 17.5 * sinA],
        rotY: -a,
      });
    }

    return {
      roadGeo: road,
      innerLineGeo: innerLine,
      outerLineGeo: outerLine,
      centerlineGeo: centerGeo,
      innerKerbGeo: kerb,
      outerKerbGeo: outKerb,
      barrierGeo: wallGeo,
      railingColliderGeo: colGeo,
      railingPosts: posts,
    };
  }, []);

  return (
    // container group for single cell corner track piece
    <group position={position} rotation={rotation}>
      {/* asphalt road surface and physical collision mesh */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        <mesh geometry={roadGeo} receiveShadow castShadow>
          <meshStandardMaterial
            color="#141418"
            roughness={0.82}
            metalness={0.15}
          />
        </mesh>

        {/* alternating apex rumble kerbs */}
        <mesh geometry={innerKerbGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>
        <mesh geometry={outerKerbGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            roughness={0.4}
            metalness={0.2}
          />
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

      {/* solid outer and inner edge striping */}
      <mesh geometry={innerLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh geometry={outerLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* emissive yellow dashed centerline */}
      <mesh geometry={centerlineGeo}>
        <meshBasicMaterial color="#ffea00" />
      </mesh>

      {/* corner foundation floor plates with dark synthwave styling */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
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

export default TrackPieceCorner;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
