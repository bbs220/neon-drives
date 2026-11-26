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

// modular dead end cul de sac piece
const TrackPieceDeadEnd = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  showBarriers = true,
}: typeTrackPieceProps) => {
  // load small fence prop for barrier posts
  const fenceGLTF = useGLTF(propSet.fenceSmall);
  const fenceParts = useMemo(() => extractFenceParts(fenceGLTF.scene), [fenceGLTF]);

  // memoize turnaround bulb geometry, mitered kerbs, barrier wall, and centerline
  const {
    edgeLineGeo,
    kerbGeo,
    barrierGeo,
    railingColliderGeo,
    centerTurnGeo,
    railingPosts,
    straightDashes,
    dashLen,
  } = useMemo(() => {
    const bulbCenterZ = -8;
    const bulbRadius = 20;
    const apexRadius = 22.5;
    // entry half width twelve meets radius twenty at z plus eight
    const seamZRoad = 8;
    const seamZApex = bulbCenterZ + Math.sqrt(apexRadius * apexRadius - 14.5 * 14.5);

    const aStart = Math.atan2(16, 12);
    const aEnd = -Math.PI - aStart;
    const aApexStart = Math.atan2(seamZApex - bulbCenterZ, 14.5);
    const aApexEnd = -Math.PI - aApexStart;

    const linePos: number[] = [];
    const lineCol: number[] = [];
    const lineIdx: number[] = [];

    // straight cyan edge lines on entry road
    pushUpwardQuad(linePos, lineCol, lineIdx, [11.3, 0.06, 32], [11.7, 0.06, 32], [11.3, 0.06, seamZRoad], [11.7, 0.06, seamZRoad], [1, 1, 1]);
    pushUpwardQuad(linePos, lineCol, lineIdx, [-11.7, 0.06, 32], [-11.3, 0.06, 32], [-11.7, 0.06, seamZRoad], [-11.3, 0.06, seamZRoad], [1, 1, 1]);

    // curved cyan edge line tracing turnaround bulb
    const arcSegments = 48;
    for (let i = 0; i < arcSegments; i++) {
      const a0 = aStart + (i / arcSegments) * (aEnd - aStart);
      const a1 = aStart + ((i + 1) / arcSegments) * (aEnd - aStart);
      pushUpwardQuad(
        linePos,
        lineCol,
        lineIdx,
        [19.7 * Math.cos(a0), 0.06, bulbCenterZ + 19.7 * Math.sin(a0)],
        [19.3 * Math.cos(a0), 0.06, bulbCenterZ + 19.3 * Math.sin(a0)],
        [19.7 * Math.cos(a1), 0.06, bulbCenterZ + 19.7 * Math.sin(a1)],
        [19.3 * Math.cos(a1), 0.06, bulbCenterZ + 19.3 * Math.sin(a1)],
        [1, 1, 1],
      );
    }

    // continuous striped kerbs wrapping straight entry and turnaround bulb
    const kerbPos: number[] = [];
    const kerbCol: number[] = [];
    const kerbIdx: number[] = [];

    const entryTeeth = 6;
    for (let i = 0; i < entryTeeth; i++) {
      const t0 = i / entryTeeth;
      const t1 = (i + 1) / entryTeeth;
      const zr0 = 32 - t0 * (32 - seamZRoad);
      const zr1 = 32 - t1 * (32 - seamZRoad);
      const za0 = 32 - t0 * (32 - seamZApex);
      const za1 = 32 - t1 * (32 - seamZApex);

      pushBevelKerbSegment(kerbPos, kerbCol, kerbIdx, [14.5, za0], [12.0, zr0], [14.5, za1], [12.0, zr1], i % 2 === 0);
      pushBevelKerbSegment(kerbPos, kerbCol, kerbIdx, [-14.5, za0], [-12.0, zr0], [-14.5, za1], [-12.0, zr1], i % 2 === 0);
    }

    const bulbTeeth = 24;
    for (let i = 0; i < bulbTeeth; i++) {
      const t0 = i / bulbTeeth;
      const t1 = (i + 1) / bulbTeeth;
      const ar0 = aStart + t0 * (aEnd - aStart);
      const ar1 = aStart + t1 * (aEnd - aStart);
      const aa0 = aApexStart + t0 * (aApexEnd - aApexStart);
      const aa1 = aApexStart + t1 * (aApexEnd - aApexStart);

      pushBevelKerbSegment(
        kerbPos,
        kerbCol,
        kerbIdx,
        [apexRadius * Math.cos(aa0), bulbCenterZ + apexRadius * Math.sin(aa0)],
        [bulbRadius * Math.cos(ar0), bulbCenterZ + bulbRadius * Math.sin(ar0)],
        [apexRadius * Math.cos(aa1), bulbCenterZ + apexRadius * Math.sin(aa1)],
        [bulbRadius * Math.cos(ar1), bulbCenterZ + bulbRadius * Math.sin(ar1)],
        (entryTeeth + i) % 2 === 0,
      );
    }

    // wall and collider geometry surrounding straight entry and bulb
    const makeEnclosureWall = (height: number) => {
      const pos: number[] = [];
      const idx: number[] = [];
      pushWallQuad(pos, idx, [14.5, 32], [14.5, seamZApex], height, -1, 0);
      pushWallQuad(pos, idx, [-14.5, 32], [-14.5, seamZApex], height, 1, 0);
      for (let i = 0; i < arcSegments; i++) {
        const a0 = aApexStart + (i / arcSegments) * (aApexEnd - aApexStart);
        const a1 = aApexStart + ((i + 1) / arcSegments) * (aApexEnd - aApexStart);
        const aMid = (a0 + a1) * 0.5;
        pushWallQuad(
          pos,
          idx,
          [apexRadius * Math.cos(a0), bulbCenterZ + apexRadius * Math.sin(a0)],
          [apexRadius * Math.cos(a1), bulbCenterZ + apexRadius * Math.sin(a1)],
          height,
          -Math.cos(aMid),
          -Math.sin(aMid),
        );
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };

    // dashed yellow turnaround guidance arc inside the bulb
    const cPos: number[] = [];
    const cCol: number[] = [];
    const cIdx: number[] = [];
    const turnDashes = 8;
    const turnSpan = Math.PI * 1.4;
    const turnStart = Math.PI * 0.2;
    const turnStep = turnSpan / turnDashes;
    for (let i = 0; i < turnDashes; i++) {
      const t0 = turnStart + i * turnStep + turnStep * 0.15;
      const t1 = t0 + turnStep * 0.7;
      for (let s = 0; s < 3; s++) {
        const s0 = t0 + (s / 3) * (t1 - t0);
        const s1 = t0 + ((s + 1) / 3) * (t1 - t0);
        pushUpwardQuad(
          cPos,
          cCol,
          cIdx,
          [10.2 * Math.cos(s0), 0.065, bulbCenterZ - 10.2 * Math.sin(s0)],
          [9.8 * Math.cos(s0), 0.065, bulbCenterZ - 9.8 * Math.sin(s0)],
          [10.2 * Math.cos(s1), 0.065, bulbCenterZ - 10.2 * Math.sin(s1)],
          [9.8 * Math.cos(s1), 0.065, bulbCenterZ - 9.8 * Math.sin(s1)],
          [1, 1, 1],
        );
      }
    }

    // fence posts spaced evenly along entry walls and turnaround perimeter
    const posts: typeFencePostTransform[] = [];
    for (let i = 0; i <= 3; i++) {
      const zPos = 32 - (i / 3) * (32 - seamZApex);
      posts.push({ pos: [14.5, 0.52, zPos], rotY: Math.PI });
      posts.push({ pos: [-14.5, 0.52, zPos], rotY: 0 });
    }
    const bulbPosts = 12;
    for (let i = 1; i < bulbPosts; i++) {
      const a = aApexStart + (i / bulbPosts) * (aApexEnd - aApexStart);
      posts.push({
        pos: [apexRadius * Math.cos(a), 0.52, bulbCenterZ + apexRadius * Math.sin(a)],
        rotY: -a,
      });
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
      edgeLineGeo: makeGeo(linePos, lineIdx),
      kerbGeo: makeGeo(kerbPos, kerbIdx, kerbCol),
      barrierGeo: makeEnclosureWall(0.8),
      railingColliderGeo: makeEnclosureWall(1.0),
      centerTurnGeo: makeGeo(cPos, cIdx),
      railingPosts: posts,
      straightDashes: [5.33, 16, 26.67],
      dashLen: (64 / 6) * 0.7,
    };
  }, []);

  return (
    // container group for dead end piece
    <group position={position} rotation={rotation}>
      {/* asphalt surface with physical friction */}
      <RigidBody type="fixed" colliders="trimesh" friction={0.9}>
        {/* entry road segment */}
        <mesh position={[0, 0, 20]} receiveShadow castShadow>
          <boxGeometry args={[24, 0.1, 24]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* circular turning bulb */}
        <mesh position={[0, -0.001, -8]} receiveShadow castShadow>
          <cylinderGeometry args={[20, 20, 0.1, 48]} />
          <meshStandardMaterial color="#141418" roughness={0.82} metalness={0.15} />
        </mesh>

        {/* alternating turnaround rumble kerbs */}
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

      {/* safety barrier surrounding the terminus */}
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
      <mesh geometry={edgeLineGeo}>
        <meshBasicMaterial color="#00f3ff" />
      </mesh>

      {/* dashed yellow centerline leading into the bulb */}
      {straightDashes.map((zPos, idx) => (
        <mesh key={idx} position={[0, 0.065, zPos]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.4, dashLen]} />
          <meshBasicMaterial color="#ffea00" />
        </mesh>
      ))}
      <mesh geometry={centerTurnGeo}>
        <meshBasicMaterial color="#ffea00" />
      </mesh>

      {/* ground foundation plate */}
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[64, 64]} />
        <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
      </mesh>
    </group>
  );
};

export default TrackPieceDeadEnd;

// preload fence prop for barrier posts
useGLTF.preload(propSet.fenceSmall);
