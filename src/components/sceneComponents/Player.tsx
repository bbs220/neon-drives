import { forwardRef, useRef, useEffect, useState, useMemo } from "react";
import * as THREE from "three";
import {
  RigidBody,
  CapsuleCollider,
  type RapierRigidBody,
} from "@react-three/rapier";
import type { Collider } from "@dimforge/rapier3d-compat";
import { useGLTF, useAnimations } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { GLTF } from "three-stdlib";
import { useTweakpane } from "../../hooks/useTweakpane";
import { unwrapParam } from "../../utils/unwrapParam";
import { playerConstants } from "../../constants/vehicleConstants";
import { getSpawnPose } from "../../utils/deadEndSpawns";
import { useAllVehicleInput } from "../../hooks/useAllVehicleInput";
import { usePlayerCreator } from "../../hooks/usePlayerCreator";
import {
  useVehicleStore,
  ENTITY_ID,
  CONTROL_STATE,
} from "../../stores/useVehicleStore";
import mountFrag from "./shaders/mountFrag.glsl";
import mountVert from "./shaders/mountVert.glsl";

// action names exported from blender
type ActionName =
  | "Cheering"
  | "Clapping"
  | "CrossJumps"
  | "DancingTwerk"
  | "Driving"
  | "EnteringCar"
  | "Excited"
  | "ExitingCar"
  | "Falling"
  | "FastRun"
  | "Idle"
  | "Jump"
  | "KipUp"
  | "LayingIdle"
  | "LeftTurn"
  | "RightTurn"
  | "Sitting"
  | "Walking";

// create a strict interface extending three animation clip
interface GLTFAction extends THREE.AnimationClip {
  name: ActionName;
}

// extend gltf result to include skinned meshes and typed animations
type GLTFResult = GLTF & {
  nodes: {
    base: THREE.SkinnedMesh;
    stripes: THREE.SkinnedMesh;
    mixamorigHips: THREE.Bone;
  };
  materials: {
    Albedo: THREE.MeshPhysicalMaterial;
    EmmissiveParts: THREE.MeshStandardMaterial;
  };
  animations: GLTFAction[];
};

// main player component for walking around the world
const Player = forwardRef<THREE.Group>((_props, ref) => {
  // strict reference to the physics body so the hook can manipulate it
  const playerBodyRef = useRef<RapierRigidBody>(null);

  // strict reference to the physical collider so we can disable it when mounted
  const colliderRef = useRef<Collider>(null);

  // dedicated reference purely for spinning the visual mesh independent of physics
  const visualRef = useRef<THREE.Group>(null);
  const holoMeshRef = useRef<THREE.Mesh>(null);

  // load the model and typed animations directly inside the player component
  const { nodes, materials, animations } = useGLTF(
    "/models/player01CompressedAnimated.glb",
  ) as unknown as GLTFResult;

  // initialize the animation hook bound to the visual ref
  const { actions } = useAnimations(animations, visualRef);

  // initialize global input listener to capture wasd and structural keys
  const controls = useAllVehicleInput();

  // subscribe to the active control state to know if we are mounted or on foot
  const activeControl = useVehicleStore((state) => state.active.control);
  const isMounted = activeControl !== CONTROL_STATE.PLAYER;

  // transition from 0.0 (on foot) to 1.0 (fully digitized into car)
  const holoProgress = useRef(0.0);

  const params = useTweakpane(
    { title: "⚙️ Vehicle Tuning", expanded: false },
    playerConstants.tuning,
  );

  // extract physical dimensions using type safe utility
  const capsuleHalfHeight = unwrapParam(params.capsuleHalfHeight, 0.7);
  const capsuleRadius = unwrapParam(params.capsuleRadius, 0.3);
  const playerMass = unwrapParam(params.playerMass, 70);

  // extract emission settings
  const emissionColor = unwrapParam(params.emissionColor, "#ffffff");
  const emissionStrength = unwrapParam(params.emissionStrength, 1);

  // extract debug booleans
  const debugBones = unwrapParam(params.debugBones, false);
  const debugMesh = unwrapParam(params.debugMesh, false);

  // state to hold the dynamically generated skeleton helper
  const [skeletonHelper, setSkeletonHelper] =
    useState<THREE.SkeletonHelper | null>(null);

  // attach the player physics hook and pass in the params and visual ref
  usePlayerCreator(playerBodyRef, visualRef, controls, params);

  // dynamically enable or disable the collider based on mounted state as the primary safeguard
  const holoMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color("#00f3ff") },
      },
      vertexShader: mountVert,
      fragmentShader: mountFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  }, []);

  useEffect(() => {
    if (isMounted) {
      colliderRef.current?.setEnabled(false);
    } else {
      colliderRef.current?.setEnabled(true);
    }
  }, [isMounted]);

  // animation controller
  // Keep track of the currently playing animation to handle crossfades
  const currentAnim = useRef<ActionName>("Idle");

  // safely play the idle animation on mount
  useEffect(() => {
    if (actions.Idle) {
      actions.Idle.reset().fadeIn(0.2).play();
    }
  }, [actions]);

  // high-performance loop to poll telemetry and switch animations
  useFrame((state, delta) => {
    if (isMounted) {
      // digitizing away (0 to 1) over ~0.66 seconds
      holoProgress.current = Math.min(1.0, holoProgress.current + delta * 1.5);
    } else {
      // materializing back (1 to 0)
      holoProgress.current = Math.max(0.0, holoProgress.current - delta * 1.5);
    }

    // sine wave creates a "flash": Peaks at 1.0 when halfway through the transition, 0 when solid or invisible
    const transitionPulse = Math.sin(holoProgress.current * Math.PI);

    if (holoMeshRef.current) {
      // only render the cylinder while actively transitioning to save performance
      holoMeshRef.current.visible = transitionPulse > 0.01;
    }

    holoMaterial.uniforms.uTime.value = state.clock.elapsedTime;
    holoMaterial.uniforms.uProgress.value = transitionPulse;

    // dissolve the player mesh
    const playerOpacity = 1.0 - holoProgress.current;
    const isSolid = playerOpacity > 0.99; // prevent transparency sorting bugs when fully on foot

    materials.Albedo.transparent = !isSolid;
    materials.Albedo.depthWrite = isSolid;
    materials.Albedo.opacity = playerOpacity;

    materials.EmmissiveParts.transparent = !isSolid;
    materials.EmmissiveParts.depthWrite = isSolid;
    materials.EmmissiveParts.opacity = playerOpacity;

    // telemetry & animation logic
    const telemetry = useVehicleStore.getState().telemetry[ENTITY_ID.PLAYER_1];
    if (!telemetry) return;

    const { speed, isGrounded } = telemetry;
    const currentY = playerBodyRef.current?.translation().y || 0;

    // derived animation state
    let nextAnim: ActionName = "Idle";

    if (isMounted) {
      nextAnim = "Driving"; // force driving animation when mounted in a vehicle
    } else if (!isGrounded) {
      if (currentY > 1.4) {
        nextAnim = "Falling"; // airborne above standard jump height triggers falling
      } else {
        nextAnim = "Jump"; // airborne overrides all ground movement
      }
    } else if (speed > 4.5) {
      nextAnim = "FastRun"; // greater than walkSpeed triggers sprint
    } else if (speed > 0.1) {
      nextAnim = "Walking"; // slight movement triggers walking
    }

    // If the required animation has changed, execute a smooth crossfade
    if (nextAnim !== currentAnim.current) {
      const prevAction = actions[currentAnim.current];
      const nextAction = actions[nextAnim];

      if (prevAction) {
        prevAction.fadeOut(0.2);
      }
      if (nextAction) {
        nextAction.reset().fadeIn(0.2).play();
      }

      currentAnim.current = nextAnim;
    }
  });

  // dynamically toggle wireframe directly on the shared materials
  useEffect(() => {
    materials.Albedo.wireframe = debugMesh;
    materials.EmmissiveParts.wireframe = debugMesh;

    // apply tweakpane emission settings to the stripes material
    materials.EmmissiveParts.emissive.set(emissionColor);
    materials.EmmissiveParts.emissiveIntensity = emissionStrength;

    materials.Albedo.needsUpdate = true;
    materials.EmmissiveParts.needsUpdate = true;
  }, [debugMesh, emissionColor, emissionStrength, materials]);

  // generate the skeleton helper targeting the root bone directly
  useEffect(() => {
    if (!debugBones) return;

    // pass the root hip bone so it traverses down the entire skeleton
    const helper = new THREE.SkeletonHelper(nodes.mixamorigHips);
    setSkeletonHelper(helper);

    // clean up memory when toggled off
    return () => {
      helper.dispose();
      setSkeletonHelper(null);
    };
  }, [debugBones, nodes.mixamorigHips]);

  const totalHeight = capsuleHalfHeight * 2 + capsuleRadius * 2;
  const initialSpawn = getSpawnPose("player", "drive");

  return (
    <group>
      {/* physics body with locked rotations and isolated respawn coordinates */}
      <RigidBody
        ref={playerBodyRef}
        type="kinematicPosition"
        colliders={false}
        mass={playerMass}
        canSleep={false}
        enabledRotations={[false, false, false]}
        position={initialSpawn.position}
        rotation={[0, 0, 0]}
      >
        {/* frictionless physical representation of the character */}
        <CapsuleCollider
          ref={colliderRef}
          args={[capsuleHalfHeight, capsuleRadius]}
          friction={0}
          collisionGroups={isMounted ? 0 : undefined}
        />

        {/* the outer group handles the camera targeting so the camera doesn't spin wildly */}
        <group ref={ref}>
          {/* the inner group handles the smooth visual rotation from the physics hook */}
          <group ref={visualRef} rotation={initialSpawn.rotation}>
            {/* shift the inline model down by capsule bounds so feet touch the floor */}
            <group
              position={[0, -(capsuleHalfHeight + capsuleRadius), 0]}
              rotation={[0, Math.PI, 0]}
              dispose={null}
            >
              {/* holographic scanner mesh */}
              <mesh
                ref={holoMeshRef}
                material={holoMaterial}
                position={[0, totalHeight / 2, 0]}
                visible={false}
              >
                <cylinderGeometry
                  args={[
                    capsuleRadius + 0.3,
                    capsuleRadius + 0.3,
                    totalHeight + 0.2,
                    24,
                    1,
                    true,
                  ]}
                />
              </mesh>

              <group name="Scene">
                {/* scale mixamo rigs down to match standard blender units */}
                <group name="Armature" scale={0.01}>
                  <skinnedMesh
                    name="base"
                    castShadow
                    receiveShadow
                    geometry={nodes.base.geometry}
                    material={materials.Albedo}
                    skeleton={nodes.base.skeleton}
                  />
                  <skinnedMesh
                    name="stripes"
                    castShadow
                    receiveShadow
                    geometry={nodes.stripes.geometry}
                    material={materials.EmmissiveParts}
                    skeleton={nodes.stripes.skeleton}
                  />
                  {/* inject the root bone primitive required for animations */}
                  <primitive object={nodes.mixamorigHips} />
                </group>
              </group>
            </group>
          </group>
        </group>
      </RigidBody>
      {/* prevents the double-transform trap so it maps perfectly 1:1 with the world */}
      {skeletonHelper && <primitive object={skeletonHelper} />}
    </group>
  );
});

// assign display name for react devtools compatibility
Player.displayName = "Player";

// preload the asset so it's ready before the component mounts
useGLTF.preload("/models/player01CompressedAnimated.glb");

export default Player;
