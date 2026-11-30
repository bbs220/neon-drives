import { useEffect, useRef, useMemo } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useUIStore } from "../stores/useUIStore";
import { useAllVehicleInput } from "../hooks/useAllVehicleInput";
import { sceneConstants } from "../constants/vehicleConstants";
import {
  useVehicleStore,
  ENTITY_ID,
  CONTROL_STATE,
} from "../stores/useVehicleStore";
import { useCityStore } from "../stores/useCityStore";
import { useTweakpane } from "../hooks/useTweakpane";
import { iconsBank } from "../utils/assetpaths";
import mapFrag from "./sceneComponents/shaders/mapFrag.glsl";
import mapVert from "./sceneComponents/shaders/mapVert.glsl";
import screenQuadFrag from "./sceneComponents/shaders/screenQuadFrag.glsl";
import screenQuadVert from "./sceneComponents/shaders/screenQuadVert.glsl";
import { worldConstants } from "../constants/worldConstants";
import { createWfcMinimapTexture } from "../utils/wfcMinimapTexture";
import { minimapState } from "../utils/minimapState";

type ProceduralMapParams = {
  fullMapZoom: number;
  miniMapZoom: number;
  zoomLerpSpeed: number;
  speedZoomMult: number;
  carMinZoom: number;
  carMaxZoom: number;
  heliMinZoom: number;
  heliMaxZoom: number;
  planeMinZoom: number;
  planeMaxZoom: number;
  edgeIconScale: number;
};


export const MiniMapFBO = () => {
  const citySeed = useCityStore((state) => state.seed);
  const cityVersion = useCityStore((state) => state.version);

  const dummyQ = useMemo(() => new THREE.Quaternion(), []);
  const dummyE = useMemo(() => new THREE.Euler(0, 0, 0, "YXZ"), []);

  const mapMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const screenMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const expandBlendRef = useRef(0);
  const miniZoomRef = useRef(680);
  const miniPitchRef = useRef(0);
  const miniLookAheadRef = useRef(0);

  const icons = useMemo(() => {
    const loader = new THREE.TextureLoader();
    return Object.fromEntries(
      Object.entries(iconsBank).map(([key, path]) => [
        key,
        loader.load(path as string),
      ]),
    );
  }, []);

  // rasterize bounded wfc track layout texture whenever city seed or version updates
  const worldMapTexture = useMemo(() => {
    void cityVersion;
    return createWfcMinimapTexture(citySeed);
  }, [citySeed, cityVersion]);

  useEffect(() => {
    return () => {
      worldMapTexture.dispose();
    };
  }, [worldMapTexture]);

  const params: ProceduralMapParams = useTweakpane(
    { title: "🗺️ Minimap", expanded: false },
    {
      miniMapZoom: { value: 680, min: 50, max: 5000, label: "walk zoom" },
      fullMapZoom: { value: 2640, min: 50, max: 10000, label: "full map zoom" },
      zoomLerpSpeed: { value: 0.1, min: 0.01, max: 1, label: "zoom speed" },
      speedZoomMult: { value: 8.0, min: 1, max: 50, label: "speed mult" },
      carMinZoom: { value: 680, min: 50, max: 5000, label: "car min z" },
      carMaxZoom: { value: 1000, min: 50, max: 10000, label: "car max z" },
      heliMinZoom: { value: 680, min: 50, max: 8000, label: "heli min z" },
      heliMaxZoom: { value: 1000, min: 50, max: 15000, label: "heli max z" },
      planeMinZoom: { value: 680, min: 50, max: 10000, label: "plane min z" },
      planeMaxZoom: { value: 1000, min: 50, max: 20000, label: "plane max z" },
      edgeIconScale: {
        value: 0.8,
        min: 0.1,
        max: 1.0,
        label: "edge icon scale",
      },
    },
  );

  const uniforms = useMemo(
    () => ({
      uResolution: { value: new THREE.Vector2(0, 0) },
      uPlayerPos: { value: new THREE.Vector2(0, 0) },
      uMapCenter: { value: new THREE.Vector2(0, 0) },
      uAspect: { value: 1.0 },
      uMapZoom: { value: 4000.0 },
      uPitch: { value: 0.0 },
      uLookAhead: { value: 0.0 },
      uActiveYaw: { value: 0.0 },
      uMapYaw: { value: 0.0 },
      uEdgeIconScale: { value: 0.65 },
      uWorldMapTex: { value: worldMapTexture },
      uWorldExtent: { value: worldConstants.maxWorldExtent },
      uIconTexture: { value: icons.playerRadar },
      uPlayerTex: { value: icons.playerRadar },
      uCarTex: { value: icons.carRadar },
      uPlaneTex: { value: icons.planeRadar },
      uHeliTex: { value: icons.helicopterRadar },
      uCharPos: { value: new THREE.Vector2(0, 0) },
      uCarPos: { value: new THREE.Vector2(0, 0) },
      uCar2Pos: { value: new THREE.Vector2(0, 0) },
      uCar3Pos: { value: new THREE.Vector2(0, 0) },
      uCar4Pos: { value: new THREE.Vector2(0, 0) },
      uPlanePos: { value: new THREE.Vector2(0, 0) },
      uHeliPos: { value: new THREE.Vector2(0, 0) },
      uCharYaw: { value: 0.0 },
      uCarYaw: { value: 0.0 },
      uCar2Yaw: { value: 0.0 },
      uCar3Yaw: { value: 0.0 },
      uCar4Yaw: { value: 0.0 },
      uPlaneYaw: { value: 0.0 },
      uHeliYaw: { value: 0.0 },
      uActiveEntity: { value: 0 },
    }),
    [icons, worldMapTexture],
  );

  const offscreenScene = useMemo(() => new THREE.Scene(), []);
  const offscreenCamera = useMemo(
    () => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    [],
  );

  useEffect(() => {
    const mat = new THREE.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      vertexShader: mapVert,
      fragmentShader: mapFrag,
    });
    mapMaterialRef.current = mat;

    const geo = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geo, mat);
    offscreenScene.add(mesh);

    return () => {
      offscreenScene.remove(mesh);
      geo.dispose();
      mat.dispose();
      mapMaterialRef.current = null;
    };
  }, [offscreenScene, uniforms]);

  const fbo = useMemo(
    () =>
      new THREE.WebGLRenderTarget(240, 240, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      fbo.dispose();
    };
  }, [fbo]);

  const screenScene = useMemo(() => new THREE.Scene(), []);
  const screenCamera = useMemo(
    () => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    [],
  );

  useEffect(() => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTexture: { value: fbo.texture },
        uResolution: { value: new THREE.Vector2(240, 240) },
        uRadius: { value: 16.0 },
      },
      vertexShader: screenQuadVert,
      fragmentShader: screenQuadFrag,
      depthWrite: false,
      depthTest: false,
      transparent: true,
    });
    screenMaterialRef.current = mat;

    const geo = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geo, mat);
    screenScene.add(mesh);

    return () => {
      screenScene.remove(mesh);
      geo.dispose();
      mat.dispose();
      screenMaterialRef.current = null;
    };
  }, [screenScene, fbo]);

  useFrame((state, delta) => {
    const showMap = useUIStore.getState().showMap;
    if (!showMap) return;

    const wrapper = minimapState.wrapperElement;
    if (!wrapper) return;

    const rect = wrapper.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const mapMat = mapMaterialRef.current;
    const screenMat = screenMaterialRef.current;
    if (!mapMat || !screenMat) return;

    const gl = state.gl;
    const dpr = gl.getPixelRatio();

    const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
    const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
    const pixelLeft = Math.round(rect.left * dpr);
    const pixelBottom = Math.round((window.innerHeight - rect.bottom) * dpr);

    if (fbo.width !== pixelWidth || fbo.height !== pixelHeight) {
      fbo.setSize(pixelWidth, pixelHeight);
    }

    mapMat.uniforms.uResolution.value.set(pixelWidth, pixelHeight);
    mapMat.uniforms.uAspect.value = pixelWidth / pixelHeight;
    mapMat.uniforms.uEdgeIconScale.value = params.edgeIconScale;

    dummyE.setFromQuaternion(state.camera.quaternion, "YXZ");
    mapMat.uniforms.uActiveYaw.value = dummyE.y;

    const { active, telemetry } = useVehicleStore.getState();
    const currentTelemetry = telemetry[active.entity];

    const getYaw = (rot: [number, number, number, number]) => {
      dummyQ.set(rot[0], rot[1], rot[2], rot[3]);
      dummyE.setFromQuaternion(dummyQ, "YXZ");
      return dummyE.y;
    };

    let activeYaw = dummyE.y;
    let currentSpeed = 0;

    if (currentTelemetry) {
      activeYaw = getYaw(currentTelemetry.rotation);

      if ("speed" in currentTelemetry) {
        currentSpeed = currentTelemetry.speed;
      } else if ("airspeed" in currentTelemetry) {
        currentSpeed = currentTelemetry.airspeed;
      }
    }

    const dt = Math.min(delta, 0.05);
    const expandDamp = 1 - Math.exp(-14 * dt);
    const targetExpand = minimapState.isExpanded ? 1 : 0;
    expandBlendRef.current = THREE.MathUtils.lerp(
      expandBlendRef.current,
      targetExpand,
      expandDamp,
    );
    const tExpand = expandBlendRef.current;

    const lerpSpeed = params.zoomLerpSpeed as number;
    const shortestToZero = Math.atan2(
      Math.sin(-activeYaw),
      Math.cos(-activeYaw),
    );
    const currentMapYaw = activeYaw + shortestToZero * tExpand;
    mapMat.uniforms.uMapYaw.value = currentMapYaw;

    // north indicator logic
    // orbits the N marker around the border natively based on current map orientation
    if (minimapState.northElement) {
      const nx = Math.sin(currentMapYaw);
      const ny = -Math.cos(currentMapYaw);
      const max = Math.max(Math.abs(nx), Math.abs(ny));

      minimapState.northElement.style.left = `calc(50% + ${(nx / max) * 50}% - ${(nx / max) * 12}px)`;
      minimapState.northElement.style.top = `calc(50% + ${(ny / max) * 50}% - ${(ny / max) * 12}px)`;
    }

    let miniTargetZoom = params.miniMapZoom;
    if (
      active.entity === ENTITY_ID.CAR_1 ||
      active.entity === ENTITY_ID.CAR_2 ||
      active.entity === ENTITY_ID.CAR_3 ||
      active.entity === ENTITY_ID.CAR_4
    ) {
      miniTargetZoom = THREE.MathUtils.clamp(
        params.carMinZoom + currentSpeed * params.speedZoomMult,
        params.carMinZoom,
        params.carMaxZoom,
      );
    } else if (active.entity === ENTITY_ID.HELI_1) {
      miniTargetZoom = THREE.MathUtils.clamp(
        params.heliMinZoom + currentSpeed * params.speedZoomMult,
        params.heliMinZoom,
        params.heliMaxZoom,
      );
    } else if (active.entity === ENTITY_ID.PLANE_1) {
      miniTargetZoom = THREE.MathUtils.clamp(
        params.planeMinZoom + currentSpeed * params.speedZoomMult,
        params.planeMinZoom,
        params.planeMaxZoom,
      );
    }

    miniZoomRef.current = THREE.MathUtils.lerp(
      miniZoomRef.current,
      miniTargetZoom,
      lerpSpeed,
    );

    const miniInvZoom = 1 / Math.max(1, miniZoomRef.current);
    const fullInvZoom = 1 / Math.max(1, params.fullMapZoom);
    const blendedInvZoom = THREE.MathUtils.lerp(
      miniInvZoom,
      fullInvZoom,
      tExpand,
    );
    mapMat.uniforms.uMapZoom.value = 1 / blendedInvZoom;

    const targetMiniPitch =
      active.control === CONTROL_STATE.PLAYER ? 0.0 : 0.6;
    const targetMiniLookAhead =
      active.control === CONTROL_STATE.PLAYER ? 0.0 : 0.15;

    miniPitchRef.current = THREE.MathUtils.lerp(
      miniPitchRef.current,
      targetMiniPitch,
      lerpSpeed,
    );
    miniLookAheadRef.current = THREE.MathUtils.lerp(
      miniLookAheadRef.current,
      targetMiniLookAhead,
      lerpSpeed,
    );

    mapMat.uniforms.uPitch.value = miniPitchRef.current * (1 - tExpand);
    mapMat.uniforms.uLookAhead.value =
      miniLookAheadRef.current * (1 - tExpand);

    if (active.entity === ENTITY_ID.CAR_1) {
      mapMat.uniforms.uActiveEntity.value = 1;
      mapMat.uniforms.uIconTexture.value = icons.carRadar;
    } else if (active.entity === ENTITY_ID.CAR_2) {
      mapMat.uniforms.uActiveEntity.value = 4;
      mapMat.uniforms.uIconTexture.value = icons.carRadar;
    } else if (active.entity === ENTITY_ID.CAR_3) {
      mapMat.uniforms.uActiveEntity.value = 5;
      mapMat.uniforms.uIconTexture.value = icons.carRadar;
    } else if (active.entity === ENTITY_ID.CAR_4) {
      mapMat.uniforms.uActiveEntity.value = 6;
      mapMat.uniforms.uIconTexture.value = icons.carRadar;
    } else if (active.entity === ENTITY_ID.HELI_1) {
      mapMat.uniforms.uActiveEntity.value = 3;
      mapMat.uniforms.uIconTexture.value = icons.helicopterRadar;
    } else if (active.entity === ENTITY_ID.PLANE_1) {
      mapMat.uniforms.uActiveEntity.value = 2;
      mapMat.uniforms.uIconTexture.value = icons.planeRadar;
    } else {
      mapMat.uniforms.uActiveEntity.value = 0;
      mapMat.uniforms.uIconTexture.value = icons.playerRadar;
    }

    if (currentTelemetry) {
      const px = currentTelemetry.position[0];
      const pz = currentTelemetry.position[2];
      mapMat.uniforms.uPlayerPos.value.set(px, pz);
      const centerWeight = (miniInvZoom * (1 - tExpand)) / blendedInvZoom;
      mapMat.uniforms.uMapCenter.value.set(
        px * centerWeight,
        pz * centerWeight,
      );
    }

    const pTel = telemetry[ENTITY_ID.PLAYER_1];
    const cTel = telemetry[ENTITY_ID.CAR_1];
    const c2Tel = telemetry[ENTITY_ID.CAR_2];
    const c3Tel = telemetry[ENTITY_ID.CAR_3];
    const c4Tel = telemetry[ENTITY_ID.CAR_4];
    const plTel = telemetry[ENTITY_ID.PLANE_1];
    const hTel = telemetry[ENTITY_ID.HELI_1];

    if (pTel) {
      mapMat.uniforms.uCharPos.value.set(
        pTel.position[0],
        pTel.position[2],
      );
      mapMat.uniforms.uCharYaw.value = getYaw(pTel.rotation);
    }
    if (cTel) {
      mapMat.uniforms.uCarPos.value.set(
        cTel.position[0],
        cTel.position[2],
      );
      mapMat.uniforms.uCarYaw.value = getYaw(cTel.rotation);
    }
    if (c2Tel) {
      mapMat.uniforms.uCar2Pos.value.set(
        c2Tel.position[0],
        c2Tel.position[2],
      );
      mapMat.uniforms.uCar2Yaw.value = getYaw(c2Tel.rotation);
    }
    if (c3Tel) {
      mapMat.uniforms.uCar3Pos.value.set(
        c3Tel.position[0],
        c3Tel.position[2],
      );
      mapMat.uniforms.uCar3Yaw.value = getYaw(c3Tel.rotation);
    }
    if (c4Tel) {
      mapMat.uniforms.uCar4Pos.value.set(
        c4Tel.position[0],
        c4Tel.position[2],
      );
      mapMat.uniforms.uCar4Yaw.value = getYaw(c4Tel.rotation);
    }
    if (plTel) {
      mapMat.uniforms.uPlanePos.value.set(
        plTel.position[0],
        plTel.position[2],
      );
      mapMat.uniforms.uPlaneYaw.value = getYaw(plTel.rotation);
    }
    if (hTel) {
      mapMat.uniforms.uHeliPos.value.set(
        hTel.position[0],
        hTel.position[2],
      );
      mapMat.uniforms.uHeliYaw.value = getYaw(hTel.rotation);
    }

    // render minimap to offscreen target
    const prevRenderTarget = gl.getRenderTarget();
    gl.setRenderTarget(fbo);
    gl.clear();
    gl.render(offscreenScene, offscreenCamera);
    gl.setRenderTarget(prevRenderTarget);

    screenMat.uniforms.uResolution.value.set(rect.width, rect.height);
    screenMat.uniforms.uRadius.value = 16.0;

    // blit fbo texture to screen quad
    const prevAutoClear = gl.autoClear;
    gl.autoClear = false;
    gl.clearDepth();

    gl.setScissorTest(true);
    gl.setScissor(pixelLeft, pixelBottom, pixelWidth, pixelHeight);
    gl.setViewport(pixelLeft, pixelBottom, pixelWidth, pixelHeight);

    gl.render(screenScene, screenCamera);

    gl.setScissorTest(false);
    gl.setViewport(0, 0, gl.domElement.width, gl.domElement.height);
    gl.autoClear = prevAutoClear;
  }, 2);

  return null;
};

const LEGEND_WIDTH_PX = 216;

const MiniMap = () => {
  const showMap = useUIStore((state) => state.showMap);
  const controlsRef = useAllVehicleInput();

  const outerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const northRef = useRef<HTMLDivElement>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);

  const prevMapKeyRef = useRef(false);

  const playerDistRef = useRef<HTMLSpanElement>(null);
  const carDistRef = useRef<HTMLSpanElement>(null);
  const car2DistRef = useRef<HTMLSpanElement>(null);
  const car3DistRef = useRef<HTMLSpanElement>(null);
  const car4DistRef = useRef<HTMLSpanElement>(null);
  const planeDistRef = useRef<HTMLSpanElement>(null);
  const heliDistRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    minimapState.wrapperElement = wrapperRef.current;
    return () => {
      minimapState.wrapperElement = null;
    };
  }, []);

  useEffect(() => {
    minimapState.northElement = northRef.current;
    return () => {
      minimapState.northElement = null;
    };
  }, []);

  useGSAP(
    () => {
      if (!outerRef.current) return;

      const buildTimeline = () => {
        tl.current?.kill();

        const mapSizePx = Math.max(
          260,
          Math.round(
            Math.min(
              window.innerHeight * 0.78,
              window.innerWidth * 0.9 - LEGEND_WIDTH_PX,
            ),
          ),
        );

        const timeline = gsap.timeline({ paused: true });

        timeline.to(
          outerRef.current,
          {
            width: mapSizePx + LEGEND_WIDTH_PX,
            height: mapSizePx,
            right: "50%",
            top: "47.5%",
            xPercent: 50,
            yPercent: -50,
            pointerEvents: "auto",
            duration: 0.35,
            ease: "power3.inOut",
          },
          0,
        );

        if (legendRef.current) {
          timeline.to(
            legendRef.current,
            {
              opacity: 1,
              duration: 0.2,
              ease: "power2.out",
            },
            0.15,
          );
        }

        if (minimapState.isExpanded) {
          timeline.progress(1);
        }
        tl.current = timeline;
      };

      minimapState.isExpanded = false;
      buildTimeline();
      window.addEventListener("resize", buildTimeline);
      return () => {
        window.removeEventListener("resize", buildTimeline);
      };
    },
    { scope: outerRef, dependencies: [showMap] },
  );

  useEffect(() => {
    if (!showMap) return;

    let animationFrameId: number;

    const checkInput = () => {
      animationFrameId = requestAnimationFrame(checkInput);
      const currentMapKey = controlsRef.current.map;

      if (currentMapKey && !prevMapKeyRef.current) {
        minimapState.isExpanded = !minimapState.isExpanded;

        if (minimapState.isExpanded) {
          tl.current?.play();
        } else {
          tl.current?.reverse();
        }
      }
      prevMapKeyRef.current = currentMapKey;

      if (minimapState.isExpanded) {
        const state = useVehicleStore.getState();
        const activeId = state.active.entity;
        const activeTel = state.telemetry[activeId];

        if (activeTel) {
          const tel = state.telemetry;

          const calcDist = (
            t1?: { position: [number, number, number] },
            t2?: { position: [number, number, number] },
          ) => {
            if (!t1 || !t2) return 0;
            return Math.round(
              Math.hypot(
                t1.position[0] - t2.position[0],
                t1.position[2] - t2.position[2],
              ),
            );
          };

          if (playerDistRef.current) {
            playerDistRef.current.innerText =
              activeId === ENTITY_ID.PLAYER_1
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.PLAYER_1])}m`;
          }
          if (carDistRef.current) {
            carDistRef.current.innerText =
              activeId === ENTITY_ID.CAR_1
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.CAR_1])}m`;
          }
          if (car2DistRef.current) {
            car2DistRef.current.innerText =
              activeId === ENTITY_ID.CAR_2
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.CAR_2])}m`;
          }
          if (car3DistRef.current) {
            car3DistRef.current.innerText =
              activeId === ENTITY_ID.CAR_3
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.CAR_3])}m`;
          }
          if (car4DistRef.current) {
            car4DistRef.current.innerText =
              activeId === ENTITY_ID.CAR_4
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.CAR_4])}m`;
          }
          if (planeDistRef.current) {
            planeDistRef.current.innerText =
              activeId === ENTITY_ID.PLANE_1
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.PLANE_1])}m`;
          }
          if (heliDistRef.current) {
            heliDistRef.current.innerText =
              activeId === ENTITY_ID.HELI_1
                ? "ACTIVE"
                : `${calcDist(activeTel, tel[ENTITY_ID.HELI_1])}m`;
          }
        }
      }
    };

    animationFrameId = requestAnimationFrame(checkInput);
    return () => cancelAnimationFrame(animationFrameId);
  }, [showMap, controlsRef]);

  return (
    <div
      ref={outerRef}
      className={`${showMap ? "block" : "hidden"} fixed ${
        sceneConstants.isDev ? "right-90" : "right-2"
      } top-2 z-14 size-60 pointer-events-none rounded-2xl border border-tron-cyan shadow-[0_0_15px_rgba(0,243,255,0.2)] overflow-hidden`}
    >
      {showMap && (
        <>
          <div
            ref={legendRef}
            style={{ width: `${LEGEND_WIDTH_PX}px` }}
            className="absolute top-0 left-0 bottom-0 opacity-0 pointer-events-none flex flex-col justify-start gap-5 bg-[#0a1016]/85 backdrop-blur-md border-r border-tron-cyan/25 p-3.5 text-xs text-white/80 font-telemetry z-10"
          >
            <div className="flex flex-col gap-2.5 w-full">
              <div className="text-tron-cyan font-bold tracking-widest mb-1 border-b border-tron-cyan/30 pb-2">
                ICONS
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.playerRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">User</span>
                </div>
                <span
                  ref={playerDistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.carRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Grid Runner</span>
                </div>
                <span
                  ref={carDistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.carRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Grid Cruiser</span>
                </div>
                <span
                  ref={car2DistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.carRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Grid Phantom</span>
                </div>
                <span
                  ref={car3DistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.carRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Grid Striker</span>
                </div>
                <span
                  ref={car4DistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.planeRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Aero Synth</span>
                </div>
                <span
                  ref={planeDistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>

              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(255,255,255,0.6)] p-0.5">
                    <img
                      src={iconsBank.helicopterRadar}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="uppercase">Neon Vortex</span>
                </div>
                <span
                  ref={heliDistRef}
                  className="text-[10px] text-tron-cyan opacity-80"
                />
              </div>
            </div>
          </div>

          <div
            ref={wrapperRef}
            className="absolute top-0 right-0 h-full aspect-square pointer-events-auto"
          >
            <div
              ref={northRef}
              className="absolute flex items-center justify-center w-5 h-5 text-[10px] font-bold text-black bg-white border border-tron-cyan rounded-full shadow-[0_0_10px_rgba(0,243,255,0.8)] z-20 pointer-events-none transition-transform duration-75"
              style={{
                transform: "translate(-50%, -50%)",
                left: "50%",
                top: "12px",
              }}
            >
              N
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MiniMap;
