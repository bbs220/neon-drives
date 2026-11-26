import { RigidBody } from "@react-three/rapier";
import { type typeTrackPieceProps } from "./trackPieceTypes";

// modular empty lot or plaza piece spanning sixty four meters
const TrackPieceEmpty = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: typeTrackPieceProps) => {
  return (
    // container group for empty lot piece
    <group position={position} rotation={rotation}>
      {/* driveable plaza foundation collider */}
      <RigidBody type="fixed" colliders="cuboid" friction={0.9}>
        <mesh position={[0, -0.01, 0]} receiveShadow>
          <boxGeometry args={[64, 0.02, 64]} />
          <meshStandardMaterial color="#07070a" roughness={0.95} metalness={0.05} />
        </mesh>
      </RigidBody>

      {/* recessed dark synthwave plaza deck */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[58, 58]} />
        <meshStandardMaterial color="#0d0e14" roughness={0.9} metalness={0.08} />
      </mesh>

      {/* metallic perimeter frame trim */}
      <mesh position={[0, 0.02, -29.5]} receiveShadow>
        <boxGeometry args={[60, 0.04, 1]} />
        <meshStandardMaterial color="#1f232b" roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[0, 0.02, 29.5]} receiveShadow>
        <boxGeometry args={[60, 0.04, 1]} />
        <meshStandardMaterial color="#1f232b" roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[-29.5, 0.02, 0]} receiveShadow>
        <boxGeometry args={[1, 0.04, 58]} />
        <meshStandardMaterial color="#1f232b" roughness={0.5} metalness={0.8} />
      </mesh>
      <mesh position={[29.5, 0.02, 0]} receiveShadow>
        <boxGeometry args={[1, 0.04, 58]} />
        <meshStandardMaterial color="#1f232b" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* subtle cyan perimeter inset striping */}
      <mesh position={[0, 0.03, -28.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[57.8, 0.25]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh position={[0, 0.03, 28.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[57.8, 0.25]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh position={[-28.8, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.25, 57.8]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
      <mesh position={[28.8, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.25, 57.8]} />
        <meshBasicMaterial color="#00f3ff" />
      </mesh>
    </group>
  );
};

export default TrackPieceEmpty;
