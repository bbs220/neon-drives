import { type RefObject, useEffect, useRef } from "react";
import type { RapierRigidBody } from "@react-three/rapier";
import { useCityStore } from "../stores/useCityStore";
import respawnVehicle, { type typeRespawnVehicle } from "../utils/respawnVehicle";

// relocate drive mode bodies into the active seed dead end circle after city regeneration
export const useCitySpawnReset = (
  bodyRef: RefObject<RapierRigidBody | null>,
  vehicleType: typeRespawnVehicle,
  spawnMode: "drive" | "garage",
) => {
  const version = useCityStore((state) => state.version);
  const prevVersionRef = useRef(version);

  useEffect(() => {
    if (prevVersionRef.current === version) return;
    prevVersionRef.current = version;

    if (spawnMode !== "drive" || !bodyRef.current) return;

    respawnVehicle({
      vehicleType,
      vehicleBody: bodyRef.current,
      mode: "drive",
      resetToSpawn: true,
    });
  }, [bodyRef, spawnMode, vehicleType, version]);
};
