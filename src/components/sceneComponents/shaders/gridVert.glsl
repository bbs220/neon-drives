varying vec3 vWorldPosition;
#include <fog_pars_vertex>

void main() {
  vec4 localPosition = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPosition = instanceMatrix * localPosition;
  #endif

  // calculate absolute world position
  vec4 worldPos = modelMatrix * localPosition;
  vWorldPosition = worldPos.xyz;

  // calculate model-view position strictly into a variable named 'mvPosition'
  // the fog_vertex chunk secretly requires this exact variable to calculate depth!
  vec4 mvPosition = viewMatrix * worldPos;

  // project to screen space
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
