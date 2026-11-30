uniform vec2 uResolution;
uniform vec2 uPlayerPos;
uniform vec2 uMapCenter;
uniform float uAspect;
uniform float uMapZoom;
uniform float uPitch;
uniform float uLookAhead;
uniform float uActiveYaw;
uniform float uMapYaw;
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

vec4 stampIcon(vec4 baseColor,vec2 uv,vec2 mapCenterWorldPos,vec2 entityWorldPos,sampler2D tex,float mapZoom,float scale,float radius,float pitch,float aspect,float entityYaw,float mapYaw,vec2 margin,float lookAhead,float edgeIconScale) {
    vec2 offsetWorld = entityWorldPos - mapCenterWorldPos;
    vec2 unrotatedMapUv = offsetWorld / vec2(mapZoom,-mapZoom);

    // mapYaw rotates all markers into alignment with the current map orientation
    vec2 mapUv = rotate2d(mapYaw) * unrotatedMapUv;

    vec2 entityScreenUv;
    float denom = 1.0 + mapUv.y * pitch;
    if (denom > 0.05) {
        entityScreenUv.y = mapUv.y / denom;
        entityScreenUv.x = mapUv.x * (1.0 - entityScreenUv.y * pitch);
    } else {
        entityScreenUv.y = -2.0;
        entityScreenUv.x = mapUv.x;
    }
    entityScreenUv.x *= aspect;

    vec2 entityPhys = vec2(entityScreenUv.x,entityScreenUv.y - lookAhead);

    vec2 bounds = vec2((0.5 - margin.x) * aspect,0.5 - margin.y);
    vec2 absPhys = abs(entityPhys);
    float maxDist = max(absPhys.x / bounds.x,absPhys.y / bounds.y);
    float isClamped = step(1.0,maxDist);

    entityPhys = mix(entityPhys,entityPhys / max(maxDist,1.0),isClamped);

    float currentRadius = radius * mix(1.0,edgeIconScale,isClamped);
    float currentScale = scale * mix(1.0,edgeIconScale,isClamped);

    vec2 pixelPhys = uv - 0.5;
    pixelPhys.x *= aspect;

    vec2 diff = pixelPhys - entityPhys;
    float isBg = 1.0 - smoothstep(currentRadius - 0.005,currentRadius,length(diff));

    vec2 iconUv = (diff / currentScale);
    iconUv = rotate2d(entityYaw - mapYaw) * iconUv;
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
    float activeYaw = uActiveYaw;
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

    // negative mapYaw rotates the map oppositely when following active vehicle or stays north up on full map
    vec2 rotatedMapUv = rotate2d(-uMapYaw) * mapUv;
    vec2 worldPos = uMapCenter + rotatedMapUv * vec2(uMapZoom,-uMapZoom);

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

    float iconScale = max(0.028,0.04 * (1500.0 / uMapZoom));
    float bgRadius = iconScale * 0.55;

    // draw inactive entities first so active player or vehicle marker renders cleanly on top
    if (uActiveEntity != 0) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uCharPos,uPlayerTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCharYaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 1) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uCarPos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCarYaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 4) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uCar2Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar2Yaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 5) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uCar3Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar3Yaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 6) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uCar4Pos,uCarTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uCar4Yaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 2) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uPlanePos,uPlaneTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uPlaneYaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }
    if (uActiveEntity != 3) {
        finalColor = stampIcon(finalColor,vUv,uMapCenter,uHeliPos,uHeliTex,uMapZoom,iconScale,bgRadius,uPitch,uAspect,uHeliYaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);
    }

    // stamp active entity dynamically relative to uMapCenter so full map mode tracks its true world location
    finalColor = stampIcon(finalColor,vUv,uMapCenter,uPlayerPos,uIconTexture,uMapZoom,iconScale,bgRadius,uPitch,uAspect,activeYaw,uMapYaw,margin,uLookAhead,uEdgeIconScale);

    gl_FragColor = finalColor;
}
