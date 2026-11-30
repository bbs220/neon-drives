import * as THREE from "three";
import gridFrag from "../shaders/gridFrag.glsl";
import gridVert from "../shaders/gridVert.glsl";

export type typeGroundGridParams = {
  bgColor: string;
  lineColor: string;
  crossColor: string;
  gridSize: number;
  subGridSize: number;
  crossSize: number;
  crossOpacity: number;
  gridThickness: number;
};

export const GROUND_GRID_DEFAULT_PARAMS: typeGroundGridParams = {
  gridSize: 64.0,
  subGridSize: 16.0,
  crossSize: 0.08,
  crossOpacity: 0.2,
  gridThickness: 0.1,
  lineColor: "#666666",
  crossColor: "#00f3ff",
  bgColor: "#050505",
};

// shared ground grid shader material supporting both instanced and standard meshes
export const groundGridMaterial = new THREE.ShaderMaterial({
  vertexShader: gridVert,
  fragmentShader: gridFrag,
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uBgColor: { value: new THREE.Color(GROUND_GRID_DEFAULT_PARAMS.bgColor) },
      uLineColor: {
        value: new THREE.Color(GROUND_GRID_DEFAULT_PARAMS.lineColor).multiplyScalar(2),
      },
      uCrossColor: {
        value: new THREE.Color(GROUND_GRID_DEFAULT_PARAMS.crossColor).multiplyScalar(2),
      },
      uGridSize: { value: GROUND_GRID_DEFAULT_PARAMS.gridSize },
      uSubGridSize: { value: GROUND_GRID_DEFAULT_PARAMS.subGridSize },
      uCrossSize: { value: GROUND_GRID_DEFAULT_PARAMS.crossSize },
      uCrossOpacity: { value: GROUND_GRID_DEFAULT_PARAMS.crossOpacity },
      uGridThickness: { value: GROUND_GRID_DEFAULT_PARAMS.gridThickness },
    },
  ]),
  fog: true,
});

// synchronize live tweakpane values onto the shared ground grid uniforms
export const updateGroundGridMaterial = (params: typeGroundGridParams) => {
  const uniforms = groundGridMaterial.uniforms;
  uniforms.uGridSize.value = params.gridSize;
  uniforms.uSubGridSize.value = params.subGridSize;
  uniforms.uCrossSize.value = params.crossSize;
  uniforms.uCrossOpacity.value = params.crossOpacity;
  uniforms.uGridThickness.value = params.gridThickness;
  uniforms.uBgColor.value.set(params.bgColor);
  uniforms.uLineColor.value.set(params.lineColor).multiplyScalar(2);
  uniforms.uCrossColor.value.set(params.crossColor).multiplyScalar(2);
};
