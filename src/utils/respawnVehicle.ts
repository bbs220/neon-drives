import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { respawnValues } from "../constants/vehicleConstants";
import { worldConstants } from "../constants/worldConstants";
import { getSpawnPose, type typeRespawnVehicle } from "./deadEndSpawns";

export type { typeRespawnVehicle };

// strictly type the incoming parameters directly from the global store
type typeRespawnVehicleFunc = {
  vehicleType: typeRespawnVehicle;
  vehicleBody: RapierRigidBody;
  mode?: "drive" | "garage";
  resetToSpawn?: boolean;
};

// initialize reusable objects outside the function to prevent garbage collection stutters
const spawnEuler = new THREE.Euler();
const spawnQuat = new THREE.Quaternion();
const SAFE_RESPAWN_BOUND = worldConstants.maxWorldExtent - 32;

// clamp outward horizontal velocity when airborne craft reach world border
export const clampVelocityAtWorldBounds = (
  pos: { x: number; z: number },
  vel: { x: number; y: number; z: number },
) => {
  const limit = worldConstants.maxWorldExtent - 8;
  if (pos.x > limit && vel.x > 0) vel.x = 0;
  if (pos.x < -limit && vel.x < 0) vel.x = 0;
  if (pos.z > limit && vel.z > 0) vel.z = 0;
  if (pos.z < -limit && vel.z < 0) vel.z = 0;
};

// helper function to completely reset vehicle physics state using centralized constants
const respawnVehicle = ({
  vehicleType,
  vehicleBody,
  mode = "drive",
  resetToSpawn = false,
}: typeRespawnVehicleFunc) => {
  // extract the target respawn data resolved for active city seed or garage
  const spawnData = getSpawnPose(vehicleType, mode);

  // fatal error failsafe just in case a bad vehicle type gets passed
  if (!spawnData) return;

  // extract current position to keep manual respawns nearby while clamping to bounded world
  const currentPos = vehicleBody.translation();
  const outOfWorld =
    Math.abs(currentPos.x) > worldConstants.maxWorldExtent ||
    Math.abs(currentPos.z) > worldConstants.maxWorldExtent;
  const fellIntoVoid = currentPos.y < respawnValues.universalRespawnLimit;

  const targetX =
    resetToSpawn || (mode === "drive" && fellIntoVoid && outOfWorld)
      ? spawnData.position[0]
      : mode === "garage"
        ? spawnData.position[0]
        : THREE.MathUtils.clamp(currentPos.x, -SAFE_RESPAWN_BOUND, SAFE_RESPAWN_BOUND);
  const targetZ =
    resetToSpawn || (mode === "drive" && fellIntoVoid && outOfWorld)
      ? spawnData.position[2]
      : mode === "garage"
        ? spawnData.position[2]
        : THREE.MathUtils.clamp(currentPos.z, -SAFE_RESPAWN_BOUND, SAFE_RESPAWN_BOUND);

  // reset position clamped inside bounded world at safe elevation
  vehicleBody.setTranslation(
    { x: targetX, y: spawnData.position[1], z: targetZ },
    true,
  );

  // convert the easy to read euler array into a quaternion for the physics engine
  spawnEuler.set(
    spawnData.rotation[0],
    spawnData.rotation[1],
    spawnData.rotation[2],
    "YXZ",
  );
  spawnQuat.setFromEuler(spawnEuler);

  // apply the converted quaternion using a flat object to prevent rust aliasing errors
  vehicleBody.setRotation(
    { x: spawnQuat.x, y: spawnQuat.y, z: spawnQuat.z, w: spawnQuat.w },
    true,
  );

  // completely zero out all residual momentum so the vehicle settles cleanly
  vehicleBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  vehicleBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
};

export default respawnVehicle;
