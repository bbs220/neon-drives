import { useAfterPhysicsStep, useRapier } from "@react-three/rapier";
import { type RefObject, useRef } from "react";
import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import type { typeAllVehicleControls } from "./useAllVehicleInput";
import {
  useVehicleStore,
  CONTROL_STATE,
  ENTITY_ID,
} from "../stores/useVehicleStore";
import respawnVehicle, { clampVelocityAtWorldBounds } from "../utils/respawnVehicle";
import { unwrapParam } from "../utils/unwrapParam";
import { respawnValues } from "../constants/vehicleConstants";

type TweakpaneParam<T> = {
  value: T;
  min?: number;
  max?: number;
  label?: string;
};

// UPDATED: Tuning parameters now reflect absolute speeds and angles, not forces.
export type typeHelicopterTuning = {
  verticalSpeed: number | TweakpaneParam<number>;
  forwardSpeed: number | TweakpaneParam<number>;
  strafeSpeed: number | TweakpaneParam<number>;
  yawSpeed: number | TweakpaneParam<number>;
  maxPitch: number | TweakpaneParam<number>; // in degrees
  maxRoll: number | TweakpaneParam<number>; // in degrees
  smoothing: number | TweakpaneParam<number>; // how fast the chassis snaps to target angles
  rotorSpeed: number | TweakpaneParam<number>;
  altitudeLimit: number | TweakpaneParam<number>;
};

// initialize reusable three js objects
const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const targetEuler = new THREE.Euler();
const targetQuat = new THREE.Quaternion();
const yawQuat = new THREE.Quaternion();
const moveDir = new THREE.Vector3();
const globalUp = new THREE.Vector3(0, 1, 0);
const localSeatOffset = new THREE.Vector3();
const worldSeat = new THREE.Vector3();
const seatRotationOffset = new THREE.Quaternion().setFromAxisAngle(
  globalUp,
  Math.PI,
);
const finalSeatQuat = new THREE.Quaternion();
const seatRot: [number, number, number, number] = [0, 0, 0, 1];
const heliRot: [number, number, number, number] = [0, 0, 0, 1];
const heliPos: [number, number, number] = [0, 0, 0];
const heliSeatPos: [number, number, number] = [0, 0, 0];

export const useVehicleHelicopterCreator = (
  chassisRef: RefObject<RapierRigidBody | null>,
  mainRotorRef: RefObject<THREE.Group | null>,
  tailRotorRef: RefObject<THREE.Group | null>,
  controlsRef: RefObject<typeAllVehicleControls>,
  tuning: typeHelicopterTuning,
) => {
  const { world } = useRapier();

  const rpmRef = useRef(0);
  const collectiveRef = useRef(0);

  useAfterPhysicsStep(() => {
    if (!chassisRef.current || !controlsRef.current) return;

    const { active } = useVehicleStore.getState();

    const controls =
      active.control === CONTROL_STATE.HELICOPTER
        ? controlsRef.current
        : {
            forward: false,
            backward: false,
            left: false,
            right: false,
            brake: false,
            boost: false,
            yawLeft: false,
            yawRight: false,
            respawn: false,
          };

    const chassis = chassisRef.current;

    if (
      controls.respawn ||
      chassis.translation().y < respawnValues.universalRespawnLimit
    ) {
      respawnVehicle({
        vehicleType: "helicopter01",
        vehicleBody: chassis,
        mode: "drive",
      });
      rpmRef.current = 0;
      collectiveRef.current = 0;
      return;
    }

    const pos = chassis.translation();
    const rot = chassis.rotation();
    const delta = world.timestep;

    // extract dynamic tweakpane values
    const verticalSpeedVal = unwrapParam(tuning.verticalSpeed, 15);
    const forwardSpeedVal = unwrapParam(tuning.forwardSpeed, 40);
    const strafeSpeedVal = unwrapParam(tuning.strafeSpeed, 25);
    const yawSpeedVal = unwrapParam(tuning.yawSpeed, 2.5);
    const maxPitchRad = unwrapParam(tuning.maxPitch, 25) * (Math.PI / 180);
    const maxRollRad = unwrapParam(tuning.maxRoll, 25) * (Math.PI / 180);
    const smoothingVal = unwrapParam(tuning.smoothing, 5);
    const rotorSpeedVal = unwrapParam(tuning.rotorSpeed, 20);
    const altitudeLimitVal = unwrapParam(tuning.altitudeLimit, 200);

    quaternion.set(rot.x, rot.y, rot.z, rot.w);
    euler.setFromQuaternion(quaternion, "YXZ");

    const targetRpm = active.control === CONTROL_STATE.HELICOPTER ? 1 : 0;
    rpmRef.current = THREE.MathUtils.lerp(
      rpmRef.current,
      targetRpm,
      delta * 0.5,
    );

    let targetCollective = 0;
    if (controls.boost) targetCollective = 1;
    if (controls.brake) targetCollective = -1;
    collectiveRef.current = THREE.MathUtils.lerp(
      collectiveRef.current,
      targetCollective,
      delta * 4,
    );

    const extraRotorSpeed = pos.y >= 100 ? 30 : pos.y >= 10 ? 20 : 0;
    const finalRotorSpeed = rotorSpeedVal + extraRotorSpeed;

    if (mainRotorRef.current)
      mainRotorRef.current.rotateY(finalRotorSpeed * rpmRef.current * delta);
    if (tailRotorRef.current)
      tailRotorRef.current.rotateX(finalRotorSpeed * rpmRef.current * delta);

    if (rpmRef.current > 0.1) {
      // lock all cyclic and pedal controls at low altitudes to prevent ground spins and sliding
      const controlsLocked = pos.y < 10; // altitude limit

      // raw Input Mapping, factoring in the control locks
      const pitchInput = controlsLocked
        ? 0
        : controls.forward
          ? -1
          : controls.backward
            ? 1
            : 0; // -1 leans forward
      const rollInput = controlsLocked
        ? 0
        : controls.left
          ? 1
          : controls.right
            ? -1
            : 0; // 1 leans left
      const yawInput = controlsLocked
        ? 0
        : controls.yawLeft
          ? 1
          : controls.yawRight
            ? -1
            : 0;

      let verticalInput = collectiveRef.current;
      if (pos.y > altitudeLimitVal && verticalInput > 0) verticalInput = 0;

      // calculate Absolute Yaw
      // extract current yaw and simply add to it, ignoring angular momentum
      const targetYaw = euler.y + yawInput * yawSpeedVal * delta;

      // calculate Target Rotation (Pitch and Roll)
      // we directly set the visual lean based on input, creating an instant, snappy response
      const targetPitch = pitchInput * maxPitchRad;
      const targetRoll = rollInput * maxRollRad;

      targetEuler.set(targetPitch, targetYaw, targetRoll, "YXZ");
      targetQuat.setFromEuler(targetEuler);

      // clerp current rotation towards target to prevent instantaneous snapping
      quaternion.slerp(targetQuat, smoothingVal * delta);
      chassis.setRotation(quaternion, true);

      // calculate Absolute Linear Velocity
      // calculate movement relative to the YAW, ignoring pitch and roll so the helicopter doesn't lose altitude when leaning
      moveDir.set(
        -rollInput * strafeSpeedVal, // strafe X
        verticalInput * verticalSpeedVal, // vertical Y
        pitchInput * forwardSpeedVal, // forward Z
      );

      // apply the yaw rotation to the movement vector so W always moves "forward" relative to where the camera/heli is looking
      yawQuat.setFromAxisAngle(globalUp, targetYaw);
      moveDir.applyQuaternion(yawQuat);

      // multiply by RPM so movement completely dies if the engine is off
      moveDir.multiplyScalar(rpmRef.current);

      // smooth inertia
      // get the current physical velocity of the chassis
      const currentRapierVel = chassis.linvel();
      const currentVel = new THREE.Vector3(
        currentRapierVel.x,
        currentRapierVel.y,
        currentRapierVel.z,
      );

      // lerp the current velocity toward the target input velocity (moveDir)
      // the 2.5 multiplier dictates how "heavy" the helicopter feels when accelerating/decelerating
      currentVel.lerp(moveDir, delta * 2.5);

      // prevent flying past bounded world horizontal limits
      clampVelocityAtWorldBounds(pos, currentVel);

      // override rapier dynamics
      // setting linear velocity directly ignores mass and gravity entirely
      chassis.setLinvel(currentVel, true);

      // zeroing out angular velocity kills any physics-induced spinning from collisions
      chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    } else {
      // engine is off, let normal gravity take over but kill rotation
      chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    const linvel = chassis.linvel();
    const currentSpeed = Math.sqrt(
      linvel.x * linvel.x + linvel.y * linvel.y + linvel.z * linvel.z,
    );

    localSeatOffset.set(0, -0.6, -5).applyQuaternion(quaternion);
    worldSeat.set(pos.x, pos.y, pos.z).add(localSeatOffset);
    finalSeatQuat.copy(quaternion).multiply(seatRotationOffset);

    seatRot[0] = finalSeatQuat.x;
    seatRot[1] = finalSeatQuat.y;
    seatRot[2] = finalSeatQuat.z;
    seatRot[3] = finalSeatQuat.w;

    heliRot[0] = quaternion.x;
    heliRot[1] = quaternion.y;
    heliRot[2] = quaternion.z;
    heliRot[3] = quaternion.w;

    heliPos[0] = pos.x;
    heliPos[1] = pos.y;
    heliPos[2] = pos.z;

    heliSeatPos[0] = worldSeat.x;
    heliSeatPos[1] = worldSeat.y;
    heliSeatPos[2] = worldSeat.z;

    // calculate normalized warp factor for helicopter top forward velocity
    const warpFactor =
      forwardSpeedVal > 0
        ? THREE.MathUtils.clamp(
            (currentSpeed - forwardSpeedVal * 0.85) / (forwardSpeedVal * 0.15),
            0,
            1,
          )
        : 0;

    useVehicleStore.getState().updateTelemetry(ENTITY_ID.HELI_1, {
      airspeed: Math.round(currentSpeed * 3.6),
      rotorRpm: rpmRef.current,
      warpFactor,
      altitude: Math.round(pos.y),
      collective: collectiveRef.current,
      pitch: euler.x,
      roll: euler.z,
      yaw: euler.y,
      position: heliPos,
      rotation: heliRot,
      seatPosition: heliSeatPos,
      seatRotation: seatRot,
    });
  });
};
