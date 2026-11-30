uniform vec2 uResolution;
uniform vec2 uPlayerPos;
uniform float uAspect;
uniform float uMapZoom;
uniform float uPitch;
uniform float uLookAhead;
uniform float uActiveYaw;
uniform float uEdgeIconScale;

uniform sampler2D uIconTexture;
uniform sampler2D uPlayerTex;
uniform sampler2D uCarTex;
uniform sampler2D uPlaneTex;
uniform sampler2D uHeliTex;
uniform sampler2D uWorldMapTex;
uniform float uWorldExtent;

uniform vec2 uCharPos;
uniform vec2 uCarPos;
uniform vec2 uCar2Pos;
uniform vec2 uCar3Pos;
uniform vec2 uCar4Pos;
uniform vec2 uPlanePos;
uniform vec2 uHeliPos;

uniform float uCharYaw;
uniform float uCarYaw;
uniform float uCar2Yaw;
uniform float uCar3Yaw;
uniform float uCar4Yaw;
uniform float uPlaneYaw;
uniform float uHeliYaw;

uniform int uActiveEntity;

varying vec2 vUv;

mat2 rotate2d(float angle) {
    return mat2(cos(angle),-sin(angle),sin(angle),cos(angle));
}

vec4 stampIcon(vec4 baseColor,vec2 uv,vec2 playerWorldPos,vec2 entityWorldPos,sampler2D tex,float mapZoom,float scale,float radius,float pitch,float aspect,float entityYaw,float cameraYaw,vec2 margin,float lookAhead,float edgeIconScale) {
    vec2 offsetWorld = entityWorldPos - playerWorldPos;
    vec2 unrotatedMapUv = offsetWorld / vec2(mapZoom,-mapZoom);

    // cameraYaw here is now the active vehicle yaw
    // perfectly tracks the edge icons alongside the rotating map
    vec2 mapUv = rotate2d(cameraYaw) * unrotatedMapUv;

    vec2 entityScreenUv;
    float denom = max(0.001,1.0 + mapUv.y * pitch);
    entityScreenUv.y = mapUv.y / denom;
    entityScreenUv.x = mapUv.x * (1.0 - entityScreenUv.y * pitch);
    entityScreenUv.x *= aspect;

    vec2 entityPhys = vec2(entityScreenUv.x,entityScreenUv.y - lookAhead);

    vec2 bounds = vec2((0.5 - margin.x) * aspect,0.5 - margin.y);
    vec2 absPhys = abs(entityPhys);
    float maxDist = max(absPhys.x / bounds.x,absPhys.y / bounds.y);
    float isClamped = step(1.0,maxDist);

    entityPhys = mix(entityPhys,entityPhys / maxDist,isClamped);

    float currentRadius = radius * mix(1.0,edgeIconScale,isClamped);
    float currentScale = scale * mix(1.0,edgeIconScale,isClamped);

    vec2 pixelPhys = uv - 0.5;
    pixelPhys.x *= aspect;

    vec2 diff = pixelPhys - entityPhys;
    float isBg = 1.0 - smoothstep(currentRadius - 0.005,currentRadius,length(diff));

    vec2 iconUv = (diff / currentScale);
    iconUv = rotate2d(entityYaw - cameraYaw) * iconUv;
    iconUv += 0.5;

    float inIconBounds = step(0.0,iconUv.x) * step(iconUv.x,1.0) * step(0.0,iconUv.y) * step(iconUv.y,1.0);
    vec4 iconTex = texture2D(tex,iconUv);

    float iconAlpha = max(isBg,iconTex.a * inIconBounds);
    vec3 iconRGB = mix(vec3(1.0),iconTex.rgb,iconTex.a * inIconBounds);

    vec3 blendedRGB = mix(baseColor.rgb,iconRGB,iconAlpha);
    float blendedAlpha = max(baseColor.a,iconAlpha);

    return vec4(blendedRGB,blendedAlpha);
}

void main() {
    // rotation dynamically per active vehicle
    float activeYaw = 0.0;
    if (uActiveEntity == 0)
        activeYaw = uCharYaw;
    else if (uActiveEntity == 1)
        activeYaw = uCarYaw;
    else if (uActiveEntity == 2)
        activeYaw = uPlaneYaw;
    else if (uActiveEntity == 3)
        activeYaw = uHeliYaw;
    else if (uActiveEntity == 4)
        activeYaw = uCar2Yaw;
    else if (uActiveEntity == 5)
        activeYaw = uCar3Yaw;
    else if (uActiveEntity == 6)
        activeYaw = uCar4Yaw;

    vec2 margin = vec2(6.0) / uResolution;

    vec2 screenUv = vUv - 0.5;
    vec2 terrainUv = screenUv;
    terrainUv.y += uLookAhead;

    float perspectiveDepth = 1.0 - (terrainUv.y * uPitch);
    vec2 mapUv;
    mapUv.x = terrainUv.x / perspectiveDepth;
    mapUv.y = terrainUv.y / perspectiveDepth;
    mapUv.x *= uAspect;

    // negative activeYaw rotates the map oppositely so the vehicle always faces purely UP
    vec2 rotatedMapUv = rotate2d(-activeYaw) * mapUv;
    vec2 worldPos = uPlayerPos + rotatedMapUv * vec2(uMapZoom,-uMapZoom);

    // sample rasterized bounded wfc world texture and clamp outer world border
    vec3 mapColor = vec3(0.02,0.03,0.045);
    if (abs(worldPos.x) <= uWorldExtent && abs(worldPos.y) <= uWorldExtent) {
        vec2 worldUv = (worldPos + uWorldExtent) / (2.0 * uWorldExtent);
        mapColor = texture2D(uWorldMapTex,worldUv).rgb;
        float edgeDist = uWorldExtent - max(abs(worldPos.x),abs(worldPos.y));
        if (edgeDist < 10.0) {
            mapColor = mix(mapColor,vec3(0.0,0.95,1.0),0.75);
        }
    }

    float isInsideMap = step(margin.x,vUv.x) * step(vUv.x,1.0 - margin.x) *
        step(margin.y,vUv.y) * step(vUv.y,1.0 - margin.y);

    vec4 finalColor = vec4(mapColor,isInsideMap);

    float iconScale = 0.04 * (1500.0 / uMapZoom);
    float bgRadius = iconScale * 0.55;

    // activeYaw allows the offset coords to correctly trace the spinning border
    if (uActiveEntity != 0) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uCharPos,uPlayerTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCharYaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 1) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uCarPos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCarYaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 4) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uCar2Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar2Yaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 5) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uCar3Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar3Yaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 6) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uCar4Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar4Yaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 2) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uPlanePos,uPlaneTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uPlaneYaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 3) {
        finalColor = stampIcon(finalColor,vUv,uPlayerPos,uHeliPos,uHeliTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uHeliYaw,activeYaw,margin,uLookAhead,uEdgeIconScale);
    }

    vec2 playerPhys = vec2(0.0,-uLookAhead);
    vec2 pixelPhys = vUv - 0.5;
    pixelPhys.x *= uAspect;

    vec2 diff = pixelPhys - playerPhys;
    float isCenterBg = 1.0 - smoothstep(bgRadius - 0.005,bgRadius,length(diff));

    // map is rotating underneath us now, so the center icon does not need to mathematically rotate at all
    vec2 centerIconUv = (diff / iconScale);
    centerIconUv += 0.5;

    float inCenterBounds = step(0.0,centerIconUv.x) * step(centerIconUv.x,1.0) * step(0.0,centerIconUv.y) * step(centerIconUv.y,1.0);
    vec4 centerIconTex = texture2D(uIconTexture,centerIconUv);

    float centerAlpha = max(isCenterBg,centerIconTex.a * inCenterBounds);
    vec3 centerRGB = mix(vec3(1.0),centerIconTex.rgb,centerIconTex.a * inCenterBounds);

    finalColor.rgb = mix(finalColor.rgb,centerRGB,centerAlpha);
    finalColor.a = max(finalColor.a,centerAlpha);

    gl_FragColor = finalColor;
}