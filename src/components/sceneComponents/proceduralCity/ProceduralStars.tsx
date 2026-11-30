import { memo, useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { worldConstants } from "../../../constants/worldConstants";
import starsVert from "../shaders/starsVert.glsl";
import starsFrag from "../shaders/starsFrag.glsl";
import { useCityStore } from "../../../stores/useCityStore";
import { useTweakpane } from "../../../hooks/useTweakpane";

type ProceduralSkyProps = {
  activeChunks: Array<{ chunkX: number; chunkZ: number }>;
};

// sky config
const STARS_PER_CHUNK = 50;
const MIN_Y = 180;
const MAX_Y = 400;

// share one material globally
const sharedStarMaterial = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSize: { value: 20.0 },
      uIntensity: { value: 2.5 },
    },
  ]),
  vertexShader: starsVert,
  fragmentShader: starsFrag,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  fog: true,
});

// generate deterministic chunk stars into shared preallocated buffers
const fillChunkStars = (
  chunkX: number,
  chunkZ: number,
  globalSeed: number,
  chunkIndex: number,
  positions: Float32Array,
  offsets: Float32Array,
  colors: Float32Array,
) => {
  let seed = globalSeed + chunkX * 73856 + chunkZ * 19284;

  const rand = () => {
    seed += 1;
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  };

  const offsetX = chunkX * worldConstants.chunkSize;
  const offsetZ = chunkZ * worldConstants.chunkSize;
  const tempColor = new THREE.Color();
  const baseStar = chunkIndex * STARS_PER_CHUNK;

  for (let i = 0; i < STARS_PER_CHUNK; i++) {
    const starIdx = baseStar + i;
    const i3 = starIdx * 3;
    positions[i3] = offsetX + (rand() - 0.5) * worldConstants.chunkSize;
    positions[i3 + 1] = MIN_Y + Math.sqrt(rand()) * (MAX_Y - MIN_Y);
    positions[i3 + 2] = offsetZ + (rand() - 0.5) * worldConstants.chunkSize;

    offsets[starIdx] = rand() * Math.PI * 2;

    tempColor.setHSL(rand(), 0.7 + rand() * 0.3, 0.5 + rand() * 0.3);
    colors[i3] = tempColor.r;
    colors[i3 + 1] = tempColor.g;
    colors[i3 + 2] = tempColor.b;
  }
};

const ProceduralStars = ({ activeChunks }: ProceduralSkyProps) => {
  const globalSeed = useCityStore((state) => state.seed);

  const params = useTweakpane(
    { title: "☁️ Weather System", expanded: false },
    {
      enableStars: { value: true, label: "enable stars", folder: "Stars" },
    },
  );

  // merge all active sky chunks into a single points draw call
  const starBuffers = useMemo(() => {
    const totalStars = activeChunks.length * STARS_PER_CHUNK;
    const positions = new Float32Array(totalStars * 3);
    const offsets = new Float32Array(totalStars);
    const colors = new Float32Array(totalStars * 3);

    for (let cIdx = 0; cIdx < activeChunks.length; cIdx++) {
      const chunk = activeChunks[cIdx];
      fillChunkStars(
        chunk.chunkX,
        chunk.chunkZ,
        globalSeed,
        cIdx,
        positions,
        offsets,
        colors,
      );
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aTwinkleOffset", new THREE.BufferAttribute(offsets, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    return geo;
  }, [activeChunks, globalSeed]);

  useEffect(() => {
    return () => {
      starBuffers.dispose();
    };
  }, [starBuffers]);

  useFrame((state) => {
    sharedStarMaterial.uniforms.uTime.value = state.clock.elapsedTime;
  });

  if (activeChunks.length === 0) return null;

  return (
    <points
      visible={params.enableStars as boolean}
      geometry={starBuffers}
      material={sharedStarMaterial}
      frustumCulled={false}
    />
  );
};

export default memo(ProceduralStars);
