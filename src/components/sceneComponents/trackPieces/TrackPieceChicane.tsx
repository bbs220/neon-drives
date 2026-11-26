import { useMemo } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import { RigidBody } from "@react-three/rapier";
import { propSet } from "../../../utils/assetpaths";
import { type typeTrackPieceProps } from "./trackPieceTypes";
import {
  extractFenceParts,
  pushBevelKerbSegment,
  pushUpwardQuad,
  pushWallQuad,
  type typeFencePostTransform,
} from "./trackPieceUtils";

// evaluate smooth chicane centerline and perpendicular right normal vector
const sampleChicaneFrame = (t: number) => {
  const amp = 15.0;
  const pt = (u: number): [number, number] => [
    amp * Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u),
    64 - 128 * u,
  ];
  const dt = 0.0001;
  const [x0, z0] = pt(Math.max(0, t - dt));
  const [x1, z1] = pt(Math.min(1, t + dt));
  let tx = x1 - x0;
  let tz = z1 - z0;
  const len = Math.hypot(tx, tz);
  tx /= len;
  tz /= len;
  const rx = -tz;
  const rz = tx;
  const [x, z] = pt(t);
  return { x, z, tx, tz, rx, rz };
};

// one by two double apex chicane piece spanning sixty four by one hundred twenty eight meters
const TrackPieceChicane = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize swept chicane road, edge lines, centerline dashes, kerbs, walls, and fence posts
  const {
    roadGeo,
    edgeLineGeo,
    centerlineGeo,
    kerbGeo,
    barrierGeo,
    railingColliderGeo,
    railingPosts,
  } = useMemo(() => {
    const roadSegments = 48;
    const roadPos: number[] = [];
    const roadCol: number[] = [];
    const roadIdx: number[] = [];

    const linePos: number[] = [];
    const lineCol: number[] = [];
    const lineIdx: number[] = [];

    for (let i = 0; i < roadSegments; i++) {
      const f0 = sampleChicaneFrame(i / roadSegments);
      const f1 = sampleChicaneFrame((i + 1) / roadSegments);

      // swept asphalt surface across twenty four meter width
      pushUpwardQuad(
        roadPos,
        roadCol,
        roadIdx,
        [f0.x - 12 * f0.rx, 0.05, f0.z - 12 * f0.rz],
        [f0.x + 12 * f0.rx, 0.05, f0.z + 12 * f0.rz],
        [f1.x - 12 * f1.rx, 0.05, f1.z - 12 * f1.rz],
        [f1.x + 12 * f1.rx, 0.05, f1.z + 12 * f1.rz],
        [1, 1, 1],
      );

      // cyan solid lane striping on left and right edges
      pushUpwardQuad(
        linePos,
        lineCol,
        lineIdx,
        [f0.x - 11.7 * f0.rx, 0.06, f0.z - 11.7 * f0.rz],
        [f0.x - 11.3 * f0.rx, 0.06, f0.z - 11.3 * f0.rz],
        [f1.x - 11.7 * f1.rx, 0.06, f1.z - 11.7 * f1.rz],
        [f1.x - 11.3 * f1.rx, 0.06, f1.z - 11.3 * f1.rz],
        [1, 1, 1],
      );
      pushUpwardQuad(
        linePos,
        lineCol,
        lineIdx,
        [f0.x + 11.3 * f0.rx, 0.06, f0.z + 11.3 * f0.rz],
        [f0.x + 11.7 * f0.rx, 0.06, f0.z + 11.7 * f0.rz],
        [f1.x + 11.3 * f1.rx, 0.06, f1.z + 11.3 * f1.rz],
        [f1.x + 11.7 * f1.rx, 0.06, f1.z + 11.7 * f1.rz],
        [1, 1, 1],
      );
    }

    // swept yellow dashed centerline
    const cPos: number[] = [];
    const cCol: number[] = [];
    const cIdx: number[] = [];
    const numDashes = 12;
    const dashStep = 1 / numDashes;
    for (let i = 0; i < numDashes; i++) {
      const tStart = i * dashStep + dashStep * 0.15;
      const tEnd = tStart + dashStep * 0.7;
      for (let s = 0; s < 3; s++) {
        const f0 = sampleChicaneFrame(tStart + (s / 3) * (tEnd - tStart));
        const f1 = sampleChicaneFrame(tStart + ((s + 1) / 3) * (tEnd - tStart));
        pushUpwardQuad(
          cPos,
          cCol,
          cIdx,
          [f0.x - 0.2 * f0.rx, 0.065, f0.z - 0.2 * f0.rz],
          [f0.x + 0.2 * f0.rx, 0.065, f0.z + 0.2 * f0.rz],
          [f1.x - 0.2 * f1.rx, 0.065, f1.z - 0.2 * f1.rz],
          [f1.x + 0.2 * f1.rx, 0.065, f1.z + 0.2 * f1.rz],
          [1, 1, 1],
        );
      }
    }

    // continuous striped rumble kerbs along both curves
    const kerbPos: number[] = [];
    const kerbCol: number[] = [];
    const kerbIdx: number[] = [];
    const kerbTeeth = 32;
    for (let i = 0; i < kerbTeeth; i++) {
      const f0 = sampleChicaneFrame(i / kerbTeeth);
      const f1 = sampleChicaneFrame((i + 1) / kerbTeeth);
      const isCyan = i % 2 === 0;
      pushBevelKerbSegment(
        kerbPos,
        kerbCol,
        kerbIdx,
        [f0.x - 14.5 * f0.rx, f0.z - 14.5 * f0.rz],
        [f0.x - 12.0 * f0.rx, f0.z - 12.0 * f0.rz],
        [f1.x - 14.5 * f1.rx, f1.z - 14.5 * f1.rz],
        [f1.x - 12.0 * f1.rx, f1.z - 12.0 * f1.rz],
        isCyan,
      );
      pushBevelKerbSegment(
        kerbPos,
        kerbCol,
        kerbIdx,
        [f0.x + 14.5 * f0.rx, f0.z + 14.5 * f0.rz],
        [f0.x + 12.0 * f0.rx, f0.z + 12.0 * f0.rz],
        [f1.x + 14.5 * f1.rx, f1.z + 14.5 * f1.rz],
        [f1.x + 12.0 * f1.rx, f1.z + 12.0 * f1.rz],
        isCyan,
      );
    }

    // curved crash barriers and one meter holo colliders along outer apexes
    const makeWalls = (height: number) => {
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < roadSegments; i++) {
        const f0 = sampleChicaneFrame(i / roadSegments);
        const f1 = sampleChicaneFrame((i + 1) / roadSegments);
        const fMid = sampleChicaneFrame((i + 0.5) / roadSegments);
        pushWallQuad(
          pos,
          idx,
          [f0.x - 14.5 * f0.rx, f0.z - 14.5 * f0.rz],
          [f1.x - 14.5 * f1.rx, f1.z - 14.5 * f1.rz],
          height,
          fMid.rx,
          fMid.rz,
        );
        pushWallQuad(
          pos,
          idx,
          [f0.x + 14.5 * f0.rx, f0.z + 14.5 * f0.rz],
          [f1.x + 14.5 * f1.rx, f1.z + 14.5 * f1.rz],
          height,
          -fMid.rx,
          -fMid.rz,
        );
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };

    // fence posts aligned along every second kerb tooth
    const posts: typeFencePostTransform[] = [];
    const postCount = 16;
    for (let i = 0; i <= postCount; i++) {
      const f = sampleChicaneFrame(i / postCount);
      const yaw = Math.atan2(f.rx, f.rz);
      posts.push(
        { pos: [f.x - 14.5 * f.rx, 0.52, f.z - 14.5 * f.rz], rotY: yaw - Math.PI / 2 },
        { pos: [f.x + 14.5 * f.rx, 0.52, f.z + 14.5 * f.rz], rotY: yaw + Math.PI / 2 },
      );
    }

    const makeGeo = (p: number[], idx: number[], c?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      if (c) g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };

    return {
      roadGeo: makeGeo(roadPos, roadIdx),
      edgeLineGeo: makeGeo(linePos, lineIdx),
      centerlineGeo: makeGeo(cPos, cIdx),
      kerbGeo: makeGeo(kerbPos, kerbIdx, kerbCol),
      barrierGeo: makeWalls(0.8),
      railingColliderGeo: makeWalls(1.0),
      railingPosts: posts,
    };
  }, []);

  return (
    // container group for one by two chicane piece
    <group position={position} rotation={rotation}>
      {/* asphalt driving surface and physical kerb collision mesh */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        <mesh geometry={roadGeo} receiveShadow castShadow>
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* alternating border rumble kerbs */}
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

      {/* solid cyan edge striping */}
      <mesh geometry={edgeLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* emissive yellow dashed centerline */}
      <mesh geometry={centerlineGeo}>
        <meshBasicMaterial color="#ffea00" />
      </mesh>

      {/* ground foundation plate spanning one by two block footprint */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[64, 128]} />
        <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
      </mesh>
    </group>
  );
};

export default TrackPieceChicane;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
