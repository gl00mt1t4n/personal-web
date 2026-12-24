// WebGL2 / GLSL 300 es shader suite for SATZ v4

export const VERT_SRC = `#version 300 es
precision highp float;

out vec2 vUv;

const vec2 TRI_POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

void main() {
  vec2 pos = TRI_POS[gl_VertexID];
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const MODE_HEADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTypeTex;
uniform sampler2D uPrevTex;
uniform vec2 uResolution;
uniform float uTime;
uniform float uLoopPhase;
uniform float uBeatProgress;
uniform float uIntensity;
uniform float uDispersion;
uniform float uAudio;
uniform vec4 uPointer;
uniform float uPointerDown;
uniform vec3 uBg;
uniform vec3 uFg;
uniform vec3 uAccent;
uniform vec3 uAccent2;
uniform float uIsLight;
uniform float uSeed;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;
const float LOOP_SECONDS = 15.0;

float sat(float x) {
  return clamp(x, 0.0, 1.0);
}

vec3 sat3(vec3 v) {
  return clamp(v, 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * vnoise(p);
    p = rot * p * 2.02 + vec2(17.3, 9.2);
    amp *= 0.5;
  }
  return value;
}

float bayer8(vec2 cell) {
  uvec2 p = uvec2(floor(cell)) & uvec2(7u);
  uint x = p.x;
  uint y = p.y;
  uint m = 0u;
  m |= (((x ^ y) & 1u) << 5u) | ((y & 1u) << 4u);
  m |= ((((x >> 1u) ^ (y >> 1u)) & 1u) << 3u) | (((y >> 1u) & 1u) << 2u);
  m |= ((((x >> 2u) ^ (y >> 2u)) & 1u) << 1u) | ((y >> 2u) & 1u);
  return (float(m) + 0.5) / 64.0;
}

vec4 sampleTypeClamped(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  return texture(uTypeTex, uv);
}

float loopAngle() {
  return fract(uLoopPhase) * TWO_PI;
}
`;

const LIQUID = `${MODE_HEADER}
float fbm3(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    value += amp * vnoise(p);
    p = rot * p * 2.02 + vec2(17.3, 9.2);
    amp *= 0.5;
  }
  return value;
}

float liquidHeight(vec2 uv, float phase, vec2 aspect) {
  vec2 p = (uv - 0.5) * aspect;
  vec2 orbitA = vec2(cos(phase), sin(phase)) * 0.55;
  vec2 orbitB = vec2(cos(phase * 2.0 + 1.15), sin(phase * 2.0 + 1.15)) * 0.36;

  vec2 q = vec2(
    fbm3(p * 2.35 + orbitA),
    fbm3(p * 2.35 + vec2(5.2, 1.3) - orbitA)
  );
  vec2 r = vec2(
    fbm3(p * 3.05 + 1.75 * q + orbitB),
    fbm3(p * 3.05 + 1.75 * q + vec2(1.7, 9.2) - orbitB)
  );

  float field = fbm3(p * 2.65 + 1.60 * r);
  float swell = 0.16 * sin(p.x * 3.4 + phase) * cos(p.y * 2.9 - phase);
  float h = (field + swell) * (0.65 + 0.45 * uIntensity);

  // Sharp radial cursor ripple ring + focused optical glass dome
  vec2 dPtr = (uv - uPointer.xy) * aspect;
  float dist = length(dPtr);
  float ptrVel = clamp(length(uPointer.zw) * 6.0, 0.0, 1.4);
  float rippleEnv = exp(-dist * 5.2);
  float ripple = sin(dist * 36.0 - phase * 4.0) * (0.12 + 0.16 * uPointerDown + 0.12 * ptrVel + 0.08 * uAudio) * rippleEnv;
  float dome = 0.14 * (0.45 + 0.55 * uPointerDown) * exp(-dist * dist * 16.0);

  return h + ripple + dome;
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  float eps = 0.0038;
  float hC = liquidHeight(uv, phase, aspect);
  float hL = liquidHeight(uv - vec2(eps, 0.0), phase, aspect);
  float hR = liquidHeight(uv + vec2(eps, 0.0), phase, aspect);
  float hD = liquidHeight(uv - vec2(0.0, eps), phase, aspect);
  float hU = liquidHeight(uv + vec2(0.0, eps), phase, aspect);

  float dHdx = (hR - hL) / (2.0 * eps);
  float dHdy = (hU - hD) / (2.0 * eps);
  vec3 N = normalize(vec3(-dHdx * 0.13, -dHdy * 0.13, 0.35));
  vec3 V = vec3(0.0, 0.0, 1.0);

  // Attenuate refraction near top/bottom 10% margins so micro-metadata stays crisp
  float marginAtten = mix(0.25, 1.0, smoothstep(0.01, 0.11, uv.y) * smoothstep(0.01, 0.11, 1.0 - uv.y));

  // 3-channel Cauchy RGB chromatic refraction (sculptural optical glass, high legibility)
  float refrStrength = (0.015 + 0.022 * uIntensity + 0.009 * uAudio) * marginAtten;
  vec2 refr = N.xy * refrStrength;
  float dispSpread = 0.062 + 0.160 * uDispersion + 0.068 * uAudio;

  vec2 uvR = uv + refr * (1.0 + dispSpread);
  vec2 uvG = uv + refr;
  vec2 uvB = uv + refr * (1.0 - dispSpread);

  float heroR = sampleTypeClamped(uvR).r;
  float heroG = sampleTypeClamped(uvG).r;
  float heroB = sampleTypeClamped(uvB).r;

  float accentMask = sampleTypeClamped(uv + refr * 0.42).g;
  float metaMask = sampleTypeClamped(uv + refr * 0.10).b;

  // Optical glass lighting, Fresnel rim, and prismatic caustics
  vec3 L1 = normalize(vec3(0.42 * cos(phase) + 0.28, 0.62, 0.68));
  vec3 L2 = normalize(vec3(-0.52, -0.32 + 0.22 * sin(phase), 0.74));
  float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 56.0);
  float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 28.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

  float laplacian = abs(hL + hR + hD + hU - 4.0 * hC);
  float caustic = smoothstep(0.0008, 0.0068, laplacian) * (0.45 + 0.55 * uIntensity);
  vec3 prismCol = mix(uAccent, uAccent2, 0.5 + 0.5 * sin(hC * 9.0 + phase));

  // Subtle studio backdrop depth
  float bgRad = exp(-dot((uv - 0.5) * aspect, (uv - 0.5) * aspect) * 2.2);
  vec3 baseBg = uIsLight > 0.5
    ? mix(uBg * 0.965, uBg, bgRad)
    : mix(uBg * 0.88, uBg + prismCol * 0.055, bgRad);

  // Composite refracted hero type with razor-sharp Cauchy RGB fringes
  vec3 col = mix(baseBg, uFg, vec3(heroR, heroG, heroB));

  // Enrich chromatic dispersion fringes with crisp vermilion / ice-blue accents on edges
  float fringe = smoothstep(0.05, 0.85, abs(heroR - heroB));
  vec3 fringeTint = heroR > heroB ? uAccent : uAccent2;
  if (uIsLight > 0.5) {
    col = mix(col, fringeTint, fringe * 0.44);
  } else {
    col += fringeTint * fringe * 0.36;
  }

  // Crisp accent geometry & Geist Mono micro-metadata
  col = mix(col, uAccent, accentMask * 0.96);
  col = mix(col, mix(uFg, uAccent2, 0.20), metaMask * 0.94);

  // Add sleek white/vermilion/ice-blue Fresnel specular rim and prismatic caustic highlights
  if (uIsLight > 0.5) {
    col = mix(col, prismCol, caustic * 0.15 + fresnel * 0.14);
    col += vec3(1.0) * (spec1 * 0.28 + spec2 * 0.12);
  } else {
    col += prismCol * (caustic * 0.24 + fresnel * 0.32);
    col += mix(vec3(1.0), uAccent2, 0.28) * (spec1 * 0.62 + spec2 * 0.24);
  }

  fragColor = vec4(sat3(col), 1.0);
}
`;

const ECHO = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  // Smooth curl + directional slit-scan velocity field
  vec2 p = uv * 3.1 + vec2(cos(phase), sin(phase)) * 0.55;
  float n1 = fbm(p) - 0.5;
  float n2 = fbm(p + vec2(4.1, 7.9)) - 0.5;
  vec2 curlVel = vec2(n1, n2) * 0.011;

  float slitWave = sin(uv.y * 11.0 + phase * 2.0) * 0.55 + cos(uv.y * 23.0 - phase * 3.0) * 0.25;
  vec2 slitVel = vec2(
    0.0052 * slitWave + 0.0028 * cos(phase),
    0.0024 * sin(uv.x * 7.0 - phase * 2.0) + 0.0018
  );

  vec2 dPtr = (uv - uPointer.xy) * aspect;
  float ptrFalloff = exp(-dot(dPtr, dPtr) * 9.5);
  vec2 ptrBias = uPointer.zw * (0.28 + 0.36 * uPointerDown) * (0.35 + 0.65 * ptrFalloff);

  vec2 vel = (curlVel + slitVel) * (0.55 + 0.62 * uIntensity + 0.32 * uAudio) + ptrBias;
  float velLen = length(vel);
  if (velLen > 0.032) {
    vel = vel * (0.032 / velLen);
  }

  // Chromatic split advection of uPrevTex
  vec2 splitDir = normalize(vel + vec2(0.0001, 0.0));
  vec2 splitOff = (splitDir * 0.0026 + vec2(0.0016, 0.0)) * (0.35 + 0.85 * uDispersion);

  vec2 prevUvR = clamp(uv - vel - splitOff, vec2(0.001), vec2(0.999));
  vec2 prevUvG = clamp(uv - vel, vec2(0.001), vec2(0.999));
  vec2 prevUvB = clamp(uv - vel + splitOff, vec2(0.001), vec2(0.999));

  vec3 prevCol = vec3(
    texture(uPrevTex, prevUvR).r,
    texture(uPrevTex, prevUvG).g,
    texture(uPrevTex, prevUvB).b
  );

  // Tighten decay toward uBg so overlapping trails stay lush without blowing out to white
  float decay = mix(0.828, 0.858, sat(uIntensity));
  vec3 trail = mix(uBg, prevCol, decay);

  // Tint advected echo ribbon toward uAccent (magenta) and uAccent2 (cyan)
  float trailEnergy = sat(length(trail - uBg) * 1.45);
  vec3 spectralTint = mix(uAccent, uAccent2, 0.5 + 0.5 * sin(uv.y * 6.0 + uv.x * 2.5 + phase));
  if (uIsLight > 0.5) {
    trail = mix(trail, mix(uBg, spectralTint, 0.78), trailEnergy * 0.28);
  } else {
    float trailLuma = dot(trail, vec3(0.299, 0.587, 0.114));
    vec3 ribbonTarget = spectralTint * (0.52 + 0.34 * trailLuma);
    trail = mix(trail, ribbonTarget, trailEnergy * 0.30);
  }

  // Fresh crisp foreground typography, accent geometry, and metadata
  vec4 curr = sampleTypeClamped(uv);
  float heroAhead = sampleTypeClamped(uv + vel * 2.4).r;
  float heroBehind = sampleTypeClamped(uv - vel * 2.0).r;
  float leadingEdge = sat(curr.r - heroAhead);
  float wakeGlow = sat(heroBehind - curr.r);

  vec3 col = trail;

  // Luminous chromatic edge glow along moving letterform leading edges (capped to avoid white blowout)
  vec3 edgeCol = mix(uAccent, uAccent2, 0.5 + 0.5 * cos(uv.y * 8.0 - phase * 2.0));
  float edgeAmt = (leadingEdge * 0.85 + wakeGlow * 0.60) * (0.45 + 0.55 * uDispersion);
  if (uIsLight > 0.5) {
    col = mix(col, edgeCol, sat(edgeAmt * 0.70));
  } else {
    col = mix(col, max(col, edgeCol * 0.92), sat(edgeAmt * 0.72));
  }

  // Blend crisp fresh layers over the advected trail
  col = mix(col, uFg, curr.r);
  col = mix(col, uAccent, curr.g * 0.96);
  col = mix(col, mix(uFg, uAccent2, 0.20), curr.b * 0.94);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const TORUS = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  float phase = loopAngle();

  // Cursor tilt and analytical 3D cylinder geometry
  vec2 ptrOff = uPointer.xy - 0.5;
  float tiltX = ptrOff.x * (0.28 + 0.22 * uPointerDown);
  float tiltY = ptrOff.y * (0.18 + 0.16 * uPointerDown);

  float cx = uv.x - 0.5;
  float cy = uv.y - 0.5;

  float radius = 0.41 * (1.0 - 0.042 * cy * cy + 0.03 * cy * tiltY);
  float centerX = 0.014 * sin(uv.y * 3.0 + phase) * uIntensity + tiltX * 0.055;
  float xNorm = (cx - centerX) / radius;
  float absX = abs(xNorm);
  float cylMask = 1.0 - smoothstep(0.986, 1.004, absX);

  // Rich atmospheric backdrop outside cylinder
  float radDepth = exp(-dot(vec2(cx * 1.15, cy * 0.85), vec2(cx * 1.15, cy * 0.85)) * 2.6);
  float scanGridX = smoothstep(0.965, 1.0, abs(cos(uv.x * PI * 24.0)));
  float scanGridY = smoothstep(0.988, 1.0, abs(cos(uv.y * PI * 32.0)));
  float gridLine = max(scanGridX * 0.75, scanGridY * 0.45);

  float rimDist = max(absX - 1.0, 0.0);
  float grazingAura = exp(-rimDist * 13.5) * (0.50 + 0.50 * uIntensity);
  vec3 auraCol = mix(uAccent, uAccent2, smoothstep(-0.5, 0.5, cy));

  vec3 backdrop = uIsLight > 0.5
    ? mix(uBg * 0.94, uBg, radDepth)
    : mix(uBg * 0.78, uBg + uAccent * 0.055, radDepth);

  if (uIsLight > 0.5) {
    backdrop = mix(backdrop, uFg, gridLine * 0.065);
    backdrop = mix(backdrop, auraCol, grazingAura * 0.22);
  } else {
    backdrop += mix(uAccent, uFg, 0.35) * gridLine * 0.075;
    backdrop += auraCol * grazingAura * 0.36;
  }

  // Analytical 3D cylinder surface
  float xClamped = clamp(xNorm, -0.999, 0.999);
  float nx = xClamped;
  float nz = sqrt(max(1.0 - nx * nx, 0.0001));
  float ny = clamp(cy * 0.14 - tiltY * 0.24, -0.35, 0.35);
  vec3 N = normalize(vec3(nx, ny, nz));
  vec3 V = vec3(0.0, 0.0, 1.0);

  // Helical twist & seamless cylindrical UV wrap
  float theta = asin(xClamped);
  float twist = sin(uv.y * 3.8 + phase) * 0.55 * uIntensity + tiltX * 0.65;
  float wrapU = fract((theta / PI) * 0.92 + 0.5 + phase / TWO_PI + twist * 0.18);
  float wrapV = clamp(uv.y + (1.0 - nz) * cy * 0.085, 0.0, 1.0);

  // 3-channel chromatic micro-offset near grazing edges
  float grazing = 1.0 - nz;
  float caOff = (0.0018 + 0.0135 * grazing * grazing) * (0.40 + 0.85 * uDispersion + 0.25 * uAudio);

  float heroR = texture(uTypeTex, vec2(fract(wrapU + caOff), wrapV)).r;
  float heroG = texture(uTypeTex, vec2(wrapU, wrapV)).r;
  float heroB = texture(uTypeTex, vec2(fract(wrapU - caOff), wrapV)).r;
  vec4 centerTex = texture(uTypeTex, vec2(wrapU, wrapV));

  // Studio 3D lighting: Lambert diffuse + sharp specular + glowing Fresnel rim
  vec3 L1 = normalize(vec3(0.42 + 0.24 * cos(phase) - tiltX, 0.36, 0.82));
  vec3 L2 = normalize(vec3(-0.72, -0.22, 0.48));
  float diffuse = max(dot(N, L1), 0.0);
  float fill = max(dot(N, L2), 0.0);
  float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 46.0);
  float fresnel = pow(1.0 - nz, 3.2);

  float shade = 0.44 + 0.56 * diffuse + 0.14 * fill;
  vec3 cylBg = uIsLight > 0.5
    ? mix(uBg * 0.84, uBg * 1.02, shade)
    : mix(uBg * 0.62, uBg * 1.18, shade);

  vec3 cylCol = mix(cylBg, uFg, vec3(heroR, heroG, heroB));
  cylCol = mix(cylCol, uAccent, centerTex.g * 0.96);
  cylCol = mix(cylCol, mix(uFg, uAccent2, 0.24), centerTex.b * 0.90);

  // Modulate typography by 3D curvature shading
  cylCol *= mix(0.64, 1.04, shade);

  vec3 rimCol = mix(uAccent, uAccent2, 0.5 + 0.5 * nx);
  if (uIsLight > 0.5) {
    cylCol = mix(cylCol, rimCol, fresnel * 0.58);
    cylCol += vec3(1.0) * spec * 0.34;
  } else {
    cylCol += rimCol * fresnel * 0.92;
    cylCol += mix(vec3(1.0), uAccent2, 0.25) * spec * 0.56;
  }

  vec3 col = mix(backdrop, cylCol, cylMask);
  fragColor = vec4(sat3(col), 1.0);
}
`;

const FLUID = `${MODE_HEADER}
vec2 vortexDipole(vec2 uv, vec2 center, vec2 aspect, float strength, float radius) {
  vec2 d = (uv - center) * aspect;
  float r2 = dot(d, d);
  float falloff = exp(-r2 / (radius * radius));
  vec2 tang = vec2(-d.y, d.x);
  return (tang * strength * falloff) / aspect;
}

vec2 fluidDisplacement(vec2 uv, float phase, vec2 aspect) {
  // 3 orbiting analytical curl-vortex dipoles (loop-safe)
  vec2 c1 = vec2(0.50 + 0.24 * cos(phase), 0.52 + 0.22 * sin(phase));
  vec2 c2 = vec2(0.50 + 0.25 * cos(phase + 2.0943951), 0.48 + 0.23 * sin(phase * 2.0 + 1.0));
  vec2 c3 = vec2(0.50 + 0.21 * cos(-phase + 4.1887902), 0.50 + 0.25 * sin(-phase + 0.6));

  vec2 v = vortexDipole(uv, c1, aspect, 0.44, 0.26);
  v += vortexDipole(uv, c2, aspect, -0.40, 0.23);
  v += vortexDipole(uv, c3, aspect, 0.35, 0.21);

  // Rhythmic shear pulse
  float pulse = 0.5 + 0.5 * sin(phase * 3.0 + uv.y * 5.2);
  vec2 shear = vec2(
    sin(uv.y * 7.8 - phase * 2.0) * 0.022,
    cos(uv.x * 6.2 + phase * 2.0) * 0.014
  ) * (0.45 + 0.55 * pulse);

  // Strong cursor velocity smear + magnetic vortex pull
  vec2 dPtr = (uv - uPointer.xy) * aspect;
  float ptrFalloff = exp(-dot(dPtr, dPtr) * 10.5);
  vec2 ptrSmear = -uPointer.zw * (0.62 + 0.72 * uPointerDown) * ptrFalloff
    + vortexDipole(uv, uPointer.xy, aspect, 0.32 + 0.42 * uPointerDown, 0.20);

  return (v + shear) * (0.52 + 0.62 * uIntensity + 0.32 * uAudio) + ptrSmear;
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  float eps = 0.004;
  vec2 dC = fluidDisplacement(uv, phase, aspect);
  vec2 dX = fluidDisplacement(uv + vec2(eps, 0.0), phase, aspect);
  vec2 dY = fluidDisplacement(uv + vec2(0.0, eps), phase, aspect);

  // Displacement gradient magnitude for metallic shear edge detection
  float gradMag = (length(dX - dC) + length(dY - dC)) / eps;
  float shearFactor = smoothstep(0.28, 1.25, gradMag);

  vec2 wUv = uv - dC;
  vec2 splitDir = normalize(dC + vec2(0.0001, 0.0));
  float splitAmt = (0.0018 + length(dC) * 0.075) * (0.35 + 0.85 * uDispersion + 0.25 * uAudio);

  float heroR = sampleTypeClamped(wUv + splitDir * splitAmt).r;
  float heroG = sampleTypeClamped(wUv).r;
  float heroB = sampleTypeClamped(wUv - splitDir * splitAmt).r;

  float accentMask = sampleTypeClamped(uv - dC * 0.42).g;
  float metaMask = sampleTypeClamped(uv - dC * 0.14).b;

  // Subtle background fluid contour field
  float contour = smoothstep(0.65, 1.45, gradMag) * 0.06;
  vec3 baseBg = uIsLight > 0.5
    ? mix(uBg, uBg * 0.94, contour)
    : mix(uBg, uBg + uAccent2 * 0.12, contour);

  // Composite liquid-metal warped ink
  vec3 col = mix(baseBg, uFg, vec3(heroR, heroG, heroB));

  // Liquid-metal specular sheen across deformed ink body
  vec3 metalN = normalize(vec3((dX.x - dC.x) * 42.0, (dY.y - dC.y) * 42.0, 1.0));
  vec3 L = normalize(vec3(0.45 * cos(phase) + 0.30, 0.58, 0.72));
  float sheen = pow(max(dot(metalN, L), 0.0), 16.0) * heroG;
  if (uIsLight > 0.5) {
    col = mix(col, mix(uFg, vec3(0.42, 0.44, 0.48), 0.55), sheen * 0.38);
  } else {
    col += mix(vec3(1.0), uAccent2, 0.30) * sheen * 0.34;
  }

  // Razor-sharp metallic vermilion / accent2 edge highlights along sheared ink boundaries
  float inkEdge = 4.0 * heroG * (1.0 - heroG);
  float caEdge = abs(heroR - heroB);
  float shearRim = sat(inkEdge * (0.45 + 0.95 * shearFactor) + caEdge * 1.25);
  vec3 rimCol = mix(uAccent, uAccent2, smoothstep(0.35, 1.15, gradMag));

  if (uIsLight > 0.5) {
    col = mix(col, rimCol, sat(shearRim * 0.92));
  } else {
    col += rimCol * shearRim * 0.90;
  }

  // Crisp accent bars & metadata
  col = mix(col, uAccent, accentMask * 0.96);
  col = mix(col, mix(uFg, uAccent, 0.18), metaMask * 0.94);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const CRT = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  // Subtle optical barrel lens warp
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);
  float warpK = 0.085 + 0.045 * uIntensity;
  vec2 barrelUv = 0.5 + centered * (1.0 + warpK * r2);

  // Subtle cursor optical deflection
  vec2 dPtr = (barrelUv - uPointer.xy) * aspect;
  barrelUv += dPtr * 0.022 * (0.30 + 0.70 * uPointerDown) * exp(-dot(dPtr, dPtr) * 14.0);

  // Rotated precision circular halftone grid (~86 cells across)
  float cellsX = 86.0;
  vec2 gridScale = vec2(cellsX, cellsX * (uResolution.y / max(uResolution.x, 1.0)));
  mat2 rot = mat2(0.9659258, -0.2588190, 0.2588190, 0.9659258);
  mat2 invRot = mat2(0.9659258, 0.2588190, -0.2588190, 0.9659258);

  vec2 gPos = rot * ((barrelUv - 0.5) * gridScale);
  vec2 cellId = floor(gPos) + 0.5;
  vec2 cellLocal = fract(gPos) - 0.5;
  vec2 cellUv = (invRot * cellId) / gridScale + 0.5;

  // RGB phosphor subpixel offset
  float subOff = (0.0022 + 0.0038 * uDispersion) * (1.0 + 0.45 * r2);
  float valR = sampleTypeClamped(cellUv + vec2(subOff, 0.0)).r;
  float valG = sampleTypeClamped(cellUv).r;
  float valB = sampleTypeClamped(cellUv - vec2(subOff, 0.0)).r;

  float pulse = 0.92 + 0.14 * sin(cellUv.y * 14.0 - phase * 2.0 + cellUv.x * 4.5) + 0.16 * uAudio;
  float dist = length(cellLocal);
  float aa = 0.065;

  float radR = clamp(sqrt(max(valR, 0.0)) * 0.49 * pulse, 0.0, 0.56);
  float radG = clamp(sqrt(max(valG, 0.0)) * 0.49 * pulse, 0.0, 0.56);
  float radB = clamp(sqrt(max(valB, 0.0)) * 0.49 * pulse, 0.0, 0.56);

  vec3 dotRgb = vec3(
    1.0 - smoothstep(radR - aa, radR + aa, dist),
    1.0 - smoothstep(radG - aa, radG + aa, dist),
    1.0 - smoothstep(radB - aa, radB + aa, dist)
  );

  // Subtle continuous subpixel anchor so fine glyph edges remain razor-sharp
  vec4 exactTex = sampleTypeClamped(barrelUv);
  vec3 heroMask = mix(dotRgb, vec3(exactTex.r), 0.16);

  // Lightweight 9-tap phosphor bloom around bright glyphs
  vec2 stepUv = vec2(0.0072, 0.0072 * aspect.x);
  float bloomHero = 0.0;
  float bloomAccent = 0.0;
  for (int ix = -1; ix <= 1; ix++) {
    for (int iy = -1; iy <= 1; iy++) {
      float w = (ix == 0 && iy == 0) ? 0.24 : ((ix == 0 || iy == 0) ? 0.12 : 0.07);
      vec4 tap = sampleTypeClamped(barrelUv + vec2(float(ix), float(iy)) * stepUv);
      bloomHero += tap.r * w;
      bloomAccent += tap.g * w;
    }
  }

  vec3 col = mix(uBg, uFg, heroMask);
  col = mix(col, uAccent, exactTex.g * 0.96);
  col = mix(col, mix(uFg, uAccent2, 0.22), exactTex.b * 0.94);

  // Apply phosphor bloom
  vec3 bloomCol = mix(uAccent, uAccent2, 0.45 + 0.45 * sin(barrelUv.y * 5.0 + phase));
  if (uIsLight > 0.5) {
    col = mix(col, bloomCol, sat(bloomHero * 0.14 + bloomAccent * 0.24));
  } else {
    col += mix(uFg, bloomCol, 0.55) * bloomHero * (0.28 + 0.22 * uIntensity);
    col += uAccent * bloomAccent * 0.42;
  }

  // Ultra-fine horizontal scanline micro-texture + faint phosphor triad
  float scanline = 0.915 + 0.085 * sin(gl_FragCoord.y * PI);
  float triad = 0.975 + 0.025 * sin(gl_FragCoord.x * PI * 0.6667);
  if (uIsLight > 0.5) {
    col *= mix(0.96, 1.0, scanline * triad);
  } else {
    col *= scanline * triad;
  }

  // Soft barrel frame edge
  float inBounds = step(0.0, barrelUv.x) * step(barrelUv.x, 1.0) * step(0.0, barrelUv.y) * step(barrelUv.y, 1.0);
  col = mix(uBg * (uIsLight > 0.5 ? 0.92 : 0.45), col, inBounds);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const RISO = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();
  vec2 seedOff = vec2(fract(uSeed * 0.173) * 19.0, fract(uSeed * 0.319) * 13.0);

  // Tactile cotton/recycled paper fiber tooth + fine micro-stipple
  float fiberH = fbm(uv * vec2(26.0, 74.0) + seedOff);
  float fiberV = fbm(uv * vec2(68.0, 22.0) + seedOff * 1.7 + vec2(4.2, 8.1));
  float tooth = vnoise(gl_FragCoord.xy * 0.42 + seedOff * 9.0);
  float paperGrain = (fiberH * 0.45 + fiberV * 0.35 + tooth * 0.20) - 0.5;

  // Organic 2-plate stencil misregistration (drum drift + cursor nudge)
  vec2 ptrNudge = (uPointer.xy - 0.5) * (0.0055 + 0.0065 * uPointerDown);
  float driftScale = (0.0028 + 0.0052 * uDispersion + 0.0020 * uAudio) * (0.65 + 0.55 * uIntensity);
  vec2 plate1Off = vec2(
    cos(phase + 0.4) * 0.55 + sin(uv.y * 4.5 + phase) * 0.22,
    sin(phase + 0.4) * 0.45
  ) * driftScale * 0.55 - ptrNudge * 0.45;
  vec2 plate2Off = vec2(
    -cos(phase * 1.0 + 1.35) * 0.95 + 0.45,
    -sin(phase * 1.0 + 0.85) * 0.80 - 0.32
  ) * driftScale + ptrNudge;

  vec2 uvP1 = uv + plate1Off;
  vec2 uvP2 = uv + plate2Off;

  float rawP1 = sampleTypeClamped(uvP1).r;
  float rawP2 = sampleTypeClamped(uvP2).g;
  // Subtle ghosted secondary ink strike under primary hero for authentic 2-drum riso depth
  float ghostP2 = sampleTypeClamped(uv + plate2Off * 1.25).r * (0.14 + 0.18 * uDispersion);
  float rawMeta = sampleTypeClamped(uv + plate1Off * 0.25).b;

  // Dual-angle halftone micro-stipple screens (15 deg for Plate 1, 75 deg for Plate 2)
  float screenFreq = 165.0;
  vec2 sc = (uv - 0.5) * vec2(screenFreq, screenFreq * (uResolution.y / max(uResolution.x, 1.0)));
  mat2 rot15 = mat2(0.9659258, -0.2588190, 0.2588190, 0.9659258);
  mat2 rot75 = mat2(0.2588190, -0.9659258, 0.9659258, 0.2588190);
  float dot1 = 1.0 - length(fract(rot15 * sc) - 0.5) * 1.35;
  float dot2 = 1.0 - length(fract(rot75 * sc) - 0.5) * 1.35;

  // Soy-ink dry-drum porosity (solid cores stay rich, edges & tooth show micro-stipple)
  float toothBreak = (tooth - 0.5) * (0.16 + 0.12 * uIntensity);
  float plate1 = sat(rawP1 * (0.93 + 0.11 * dot1 + toothBreak));
  plate1 = smoothstep(0.06, 0.86, plate1) * (0.90 + 0.10 * sat(dot1 + 0.45));

  float p2Combined = sat(max(rawP2, ghostP2));
  float plate2 = sat(p2Combined * (0.92 + 0.13 * dot2 + toothBreak));
  plate2 = smoothstep(0.05, 0.84, plate2) * (0.88 + 0.12 * sat(dot2 + 0.40));

  float metaInk = sat(rawMeta * (0.96 + 0.08 * toothBreak));

  // Paper stock base with subtle roller banding
  float rollerBand = 0.5 + 0.5 * sin(uv.y * 92.0 + fiberH * 2.4);
  vec3 paper = uIsLight > 0.5
    ? uBg + vec3(paperGrain * 0.052) - vec3(0.008 * rollerBand)
    : uBg + vec3(paperGrain * 0.045) + uAccent2 * (0.014 * rollerBand);

  // Authentic Risograph soy-ink overprint blending
  vec3 col = paper;
  float overlap = plate1 * plate2;

  if (uIsLight > 0.5) {
    // True subtractive soy-ink multiply on cotton stock
    vec3 ink1 = mix(vec3(1.0), mix(uFg, uFg * 0.92 + vec3(0.04), 0.25), plate1 * 0.94);
    vec3 ink2 = mix(vec3(1.0), mix(uAccent, uAccent * 0.96, 0.20), plate2 * 0.92);
    col = paper * ink1 * ink2;

    // Rich 3rd overprint tone where Plate 1 and Plate 2 collide
    vec3 overprintTone = mix(uFg * uAccent * 0.72, mix(uAccent2, uFg, 0.52) * 0.78, 0.45);
    col = mix(col, overprintTone, overlap * 0.62);

    // Crisp metadata printed on primary drum
    col = mix(col, paper * mix(vec3(1.0), uFg, 0.92), metaInk * 0.94);
  } else {
    // Fluorescent soy-ink over dark archival card stock
    vec3 c1 = mix(paper, uFg, plate1 * 0.92);
    col = mix(c1, mix(c1, uAccent, 0.86), plate2 * (1.0 - overlap * 0.5));
    vec3 overprintTone = mix(uAccent2, mix(uFg, uAccent, 0.5) * 1.18, 0.42);
    col = mix(col, overprintTone, overlap * 0.78);
    col = mix(col, mix(uFg, uAccent2, 0.18), metaInk * 0.94);
  }

  // Subtle unprinted paper border margin falloff
  vec2 edgeDist = min(uv, 1.0 - uv);
  float edgeWear = smoothstep(0.0, 0.014, min(edgeDist.x, edgeDist.y));
  col = mix(paper * (uIsLight > 0.5 ? 0.97 : 1.04), col, 0.82 + 0.18 * edgeWear);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const THERMAL = `${MODE_HEADER}
vec3 thermalRamp(float h) {
  float t = sat(h);
  if (uIsLight > 0.5) {
    // Inverted archival thermograph on light stock: paper -> accent2 -> accent -> dense ink core
    vec3 c0 = uBg;
    vec3 c1 = mix(uBg, uAccent2, 0.82);
    vec3 c2 = mix(uAccent2, uAccent, 0.90);
    vec3 c3 = mix(uAccent, uFg, 0.92);
    if (t < 0.33) return mix(c0, c1, t / 0.33);
    if (t < 0.68) return mix(c1, c2, (t - 0.33) / 0.35);
    return mix(c2, c3, (t - 0.68) / 0.32);
  } else {
    // Classic FLIR dark surveillance ramp: deep void -> cool indigo/accent2 -> hot accent -> incandescent core
    vec3 c0 = uBg * 0.72;
    vec3 c1 = mix(uBg * 0.85, uAccent2, 0.88);
    vec3 c2 = mix(uAccent2, uAccent, 0.94);
    vec3 c3 = mix(uAccent, mix(uFg, vec3(1.0, 0.96, 0.84), 0.48), 0.96);
    if (t < 0.32) return mix(c0, c1, t / 0.32);
    if (t < 0.66) return mix(c1, c2, (t - 0.32) / 0.34);
    return mix(c2, c3, (t - 0.66) / 0.34);
  }
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();
  vec2 seedOff = vec2(fract(uSeed * 0.217) * 11.0, fract(uSeed * 0.431) * 7.0);

  // Upward turbulent thermal convection plume (loop-safe)
  vec2 plumeNoiseUv = vec2(uv.x * 4.4, uv.y * 3.1) + vec2(cos(phase), sin(phase)) * 0.48 + seedOff;
  float plumeTurb = (fbm(plumeNoiseUv) - 0.5) * (0.020 + 0.022 * uIntensity);
  vec2 plumeDrift = vec2(plumeTurb, -(0.012 + 0.018 * uIntensity + 0.008 * uAudio));

  vec4 centerTex = sampleTypeClamped(uv);
  float coreHeat = centerTex.r * 0.96 + centerTex.g * 0.78 + centerTex.b * 0.42;

  // Dual-ring smooth thermal diffusion aura + rising heat plume
  float aura = 0.0;
  float rInner = 0.012 + 0.010 * uDispersion;
  float rOuter = 0.030 + 0.024 * uDispersion + 0.010 * uAudio;

  for (int i = 0; i < 8; i++) {
    float a = float(i) * (TWO_PI / 8.0) + 0.25 * sin(phase);
    vec2 dir = vec2(cos(a) / aspect.x, sin(a));
    vec4 t1 = sampleTypeClamped(uv + dir * rInner + plumeDrift * 0.35);
    vec4 t2 = sampleTypeClamped(uv + dir * rOuter + plumeDrift);
    aura += (t1.r * 0.65 + t1.g * 0.55) * 0.085;
    aura += (t2.r * 0.55 + t2.g * 0.45) * 0.055;
  }

  // Interactive cursor thermal bloom hotspot
  vec2 dPtr = (uv - uPointer.xy) * aspect;
  float ptrHeat = exp(-dot(dPtr, dPtr) * (12.5 - 5.0 * uPointerDown)) * (0.34 + 0.36 * uPointerDown);

  // Gentle ambient thermal wave field so contours breathe continuously
  float ambientField = (fbm(uv * 2.6 + vec2(cos(phase) * 0.35, sin(phase) * 0.35) + seedOff) - 0.35) * 0.16 * uIntensity;
  float heat = sat(max(coreHeat, aura * (0.85 + 0.35 * uIntensity)) + aura * 0.38 + ptrHeat + max(ambientField, 0.0));

  vec3 col = thermalRamp(heat);

  // Razor-sharp 1px topographic contour isolines via fwidth()
  float isoLevels = 10.0 + 5.0 * uDispersion;
  float isoVal = heat * isoLevels;
  float isoFw = max(fwidth(isoVal), 0.0001);
  float isoLine = 1.0 - smoothstep(0.0, 1.35, abs(fract(isoVal - 0.5) - 0.5) / isoFw);

  float majorVal = heat * (isoLevels * 0.25);
  float majorFw = max(fwidth(majorVal), 0.0001);
  float majorLine = 1.0 - smoothstep(0.0, 1.65, abs(fract(majorVal - 0.5) - 0.5) / majorFw);

  float contourGate = smoothstep(0.06, 0.16, heat) * (1.0 - smoothstep(0.88, 0.98, centerTex.r));
  float contourMask = max(isoLine * 0.62, majorLine * 0.95) * contourGate;

  vec3 contourCol = uIsLight > 0.5
    ? mix(uFg, uAccent, 0.35)
    : mix(vec3(1.0, 0.98, 0.90), uAccent2, 0.35);
  col = mix(col, contourCol, contourMask * (0.55 + 0.35 * uIntensity));

  // Keep crisp hero, accent, and Geist Mono metadata razor-legible inside the thermal core
  vec3 coreCol = uIsLight > 0.5 ? uFg : mix(uFg, vec3(1.0, 0.97, 0.88), 0.38);
  col = mix(col, coreCol, centerTex.r * 0.82);
  col = mix(col, mix(uAccent, coreCol, 0.35), centerTex.g * 0.78);
  col = mix(col, uFg, centerTex.b * 0.92);

  // Subtle FLIR calibration micro-ticks in deep cool void
  vec2 tickGrid = abs(fract(uv * vec2(12.0, 15.0)) - 0.5);
  float tickCross = step(0.492, tickGrid.x) * step(0.42, tickGrid.y) + step(0.492, tickGrid.y) * step(0.42, tickGrid.x);
  col = mix(col, mix(uBg, uAccent2, 0.45), sat(tickCross) * (1.0 - smoothstep(0.05, 0.25, heat)) * 0.22);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const DITHER = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  // Crisp 2px retro pixel grid snap
  float pxSize = 2.0;
  vec2 cellCoord = floor(gl_FragCoord.xy / pxSize);
  vec2 snapUv = (cellCoord + 0.5) * pxSize / max(uResolution, vec2(1.0));

  vec4 snapTex = sampleTypeClamped(snapUv);
  vec4 exactTex = sampleTypeClamped(uv);

  // Soft 4-tap tonal halo around glyphs so 8x8 Bayer matrix creates lush retro gradients
  vec2 haloStep = vec2(0.009 + 0.008 * uDispersion, (0.009 + 0.008 * uDispersion) * aspect.x);
  float haloR = 0.0;
  float haloG = 0.0;
  haloR += sampleTypeClamped(snapUv + vec2(haloStep.x, 0.0)).r;
  haloR += sampleTypeClamped(snapUv - vec2(haloStep.x, 0.0)).r;
  haloR += sampleTypeClamped(snapUv + vec2(0.0, haloStep.y)).r;
  haloR += sampleTypeClamped(snapUv - vec2(0.0, haloStep.y)).r;
  haloR *= 0.25;

  haloG += sampleTypeClamped(snapUv + vec2(haloStep.x, haloStep.y) * 0.8).g;
  haloG += sampleTypeClamped(snapUv - vec2(haloStep.x, haloStep.y) * 0.8).g;
  haloG += sampleTypeClamped(snapUv + vec2(haloStep.x, -haloStep.y) * 0.8).g;
  haloG += sampleTypeClamped(snapUv - vec2(haloStep.x, -haloStep.y) * 0.8).g;
  haloG *= 0.25;

  // Radial wave + interactive cursor tonal modulation
  vec2 dCenter = (snapUv - 0.5) * aspect;
  vec2 dPtr = (snapUv - uPointer.xy) * aspect;
  float rCenter = length(dCenter);
  float rPtr = length(dPtr);

  float radialWave = 0.5 + 0.5 * sin(rCenter * 18.0 - phase * 2.0 + sin(atan(dCenter.y, dCenter.x + 0.0001) * 3.0 + phase));
  float ptrWave = (0.5 + 0.5 * sin(rPtr * 28.0 - phase * 3.0)) * exp(-rPtr * 3.2) * (0.42 + 0.45 * uPointerDown);
  float bgField = (radialWave * 0.22 + ptrWave * 0.38 + 0.08 * uAudio) * (0.45 + 0.55 * uIntensity);

  // Recursive 8x8 Bayer ordered threshold (zero LUT)
  float b = bayer8(cellCoord);

  // Quantize into crisp tri-tone / 4-band palette (uBg -> uAccent2 -> uAccent -> uFg)
  float heroLum = sat(snapTex.r * 0.86 + haloR * (0.42 + 0.24 * uIntensity) + ptrWave * 0.14 * snapTex.r);
  float accentLum = sat(snapTex.g * 0.90 + haloG * 0.36);

  vec3 col = uBg;

  // Subtle ordered-dithered wave atmosphere in uAccent2
  if (bgField > b) {
    col = mix(uBg, uAccent2, uIsLight > 0.5 ? 0.32 : 0.38);
  }

  // Mid-band Bayer halo in uAccent2 / uAccent
  float midBand = sat(haloR * 0.72 + haloG * 0.55);
  if (midBand > b) {
    col = mix(uAccent2, uAccent, step(0.5, haloG + 0.25 * uDispersion));
  }

  // Primary accent geometry quantized cleanly to uAccent
  if (accentLum > b) {
    col = uAccent;
  }

  // Hero typography & emblem quantized crisply to uFg (solid inside high-density core)
  if (heroLum > b || snapTex.r > 0.78) {
    col = uFg;
  }

  // Keep Geist Mono micro-metadata razor-sharp (1px exact anchor with Bayer edge bite)
  float metaBit = step(b * 0.55 + 0.18, exactTex.b);
  col = mix(col, mix(uFg, uAccent2, 0.12), metaBit * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const XEROX = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  float phase = loopAngle();
  vec2 seedOff = vec2(fract(uSeed * 0.371) * 23.0, fract(uSeed * 0.613) * 17.0);

  // Slight periodic photocopy feed skew + horizontal scan-line jitter
  float ptrSkew = (uPointer.x - 0.5) * (0.018 + 0.016 * uPointerDown);
  float skew = (sin(phase) * 0.008 * uIntensity) + ptrSkew;
  float lineJitter = (vnoise(vec2(uv.y * 58.0, cos(phase) * 1.5 + seedOff.x)) - 0.5) * (0.0022 + 0.0032 * uIntensity);
  vec2 xUv = vec2(uv.x + (uv.y - 0.5) * skew + lineJitter, uv.y);

  // Horizontal toner smear / ghost taps
  float smearSpan = (0.0032 + 0.0075 * uDispersion + 0.0030 * uAudio) * (0.60 + 0.60 * uIntensity);
  vec4 t0 = sampleTypeClamped(xUv);
  vec4 tP1 = sampleTypeClamped(xUv - vec2(smearSpan * 0.45, 0.0));
  vec4 tP2 = sampleTypeClamped(xUv - vec2(smearSpan * 1.05, 0.0008));
  vec4 tP3 = sampleTypeClamped(xUv - vec2(smearSpan * 1.90, -0.0006));
  vec4 tM1 = sampleTypeClamped(xUv + vec2(smearSpan * 0.40, 0.0));

  float heroDensity = t0.r * 0.68 + tP1.r * 0.24 + tP2.r * 0.14 + tP3.r * 0.07 + tM1.r * 0.14;
  float accentDensity = t0.g * 0.72 + tP1.g * 0.22 + tP2.g * 0.12 + tM1.g * 0.12;
  float metaDensity = t0.b * 0.88 + tP1.b * 0.16;

  // Paper tooth fBM + gritty toner noise
  float paperFbm = fbm(xUv * vec2(16.0, 22.0) + seedOff);
  float fineGrit = vnoise(gl_FragCoord.xy * 0.55 + seedOff * 11.0);
  float rollerStreak = vnoise(vec2(xUv.x * 110.0 + seedOff.y, xUv.y * 2.5));
  float gritField = (paperFbm - 0.5) * 0.34 + (fineGrit - 0.5) * 0.28 + (rollerStreak - 0.5) * 0.14;

  // Brutal high-contrast photocopy threshold crunch
  float thresh = 0.44 - 0.08 * uIntensity;
  float heroCrunch = smoothstep(thresh - 0.042, thresh + 0.042, heroDensity + gritField * 0.58);
  float accentCrunch = smoothstep(thresh - 0.048, thresh + 0.048, accentDensity + gritField * 0.48);
  float metaCrunch = smoothstep(0.32, 0.52, metaDensity + (fineGrit - 0.5) * 0.18);

  // Authentic micro dust speckles & fuser streaks
  float dustCell = hash12(floor(gl_FragCoord.xy * 0.75) + seedOff * 7.0);
  float dustSpeck = step(0.9962 - 0.0022 * uIntensity, dustCell);
  float darkStreak = smoothstep(0.84, 0.96, rollerStreak) * smoothstep(0.62, 0.92, paperFbm) * 0.16;

  // Torn-paper / lifted photocopy lid edge vignette
  vec2 edgeD = min(uv, 1.0 - uv);
  float tornWave = (fbm(uv * 18.0 + seedOff) - 0.5) * 0.012;
  float lidEdge = smoothstep(0.004, 0.032, min(edgeD.x, edgeD.y) + tornWave);

  vec3 basePaper = uIsLight > 0.5
    ? mix(uBg * 0.93, uBg, 0.5 + 0.5 * paperFbm)
    : mix(uBg * 0.85, uBg * 1.12, 0.5 + 0.5 * paperFbm);

  vec3 col = basePaper;

  // Subtle dirty photocopy background toner haze
  col = mix(col, uFg, darkStreak * (uIsLight > 0.5 ? 0.45 : 0.28));

  // Composite brutal crunchy toner layers
  col = mix(col, uFg, heroCrunch);
  col = mix(col, uAccent, accentCrunch * 0.96);
  col = mix(col, uFg, metaCrunch * 0.96);

  // Dust specks (toner flecks in blank space, tiny white dropouts in solid ink)
  vec3 speckCol = heroCrunch > 0.5 ? basePaper : mix(uFg, uAccent2, 0.25);
  col = mix(col, speckCol, dustSpeck * 0.78);

  // Dark photocopy lid border shadow
  vec3 lidShadow = uIsLight > 0.5 ? mix(uFg, uBg, 0.28) : uBg * 0.35;
  col = mix(lidShadow, col, 0.35 + 0.65 * lidEdge);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const STEPPRINT = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = loopAngle();

  // Curved poetic Wong Kar-wai / A24 step-print motion vector (biased by pointer + loop phase)
  vec2 ptrBias = (uPointer.xy - 0.5) * (0.042 + 0.035 * uPointerDown) + uPointer.zw * 0.14;
  vec2 baseDrift = vec2(
    0.026 * cos(phase) + 0.012 * sin(uv.y * 3.5 + phase),
    0.014 * sin(phase * 2.0) - 0.008 * cos(uv.x * 2.8 - phase)
  ) * (0.55 + 0.75 * uIntensity + 0.35 * uAudio) + ptrBias;
  vec2 curveVec = vec2(-baseDrift.y, baseDrift.x) * 0.42;

  // Subtle cinematic 35mm split-tone backdrop
  float rad = exp(-dot((uv - 0.5) * aspect, (uv - 0.5) * aspect) * 1.9);
  vec3 col = uIsLight > 0.5
    ? mix(uBg * 0.95, uBg, rad)
    : mix(uBg * 0.78, uBg + mix(uAccent, uAccent2, 0.5) * 0.055, rad);

  // 5 stepped temporal/spatial ghost exposures with warm -> cool chromatic progression
  const float weights[5] = float[5](0.46, 0.32, 0.22, 0.14, 0.08);
  const float steps[5] = float[5](0.18, 0.42, 0.70, 1.02, 1.38);

  vec3 ghostAccum = vec3(0.0);
  float ghostAlpha = 0.0;

  for (int i = 0; i < 5; i++) {
    float t = steps[i];
    float w = weights[i] * (0.55 + 0.55 * uIntensity);
    vec2 off = baseDrift * t + curveVec * (t * t * 0.55);
    vec2 caShift = normalize(baseDrift + vec2(0.0001, 0.0)) * (0.0025 + 0.0045 * uDispersion) * t;

    float gR = sampleTypeClamped(uv - off + caShift).r;
    float gG = sampleTypeClamped(uv - off).r;
    float gB = sampleTypeClamped(uv - off - caShift).r;
    float gAcc = sampleTypeClamped(uv - off * 0.85).g;

    float prog = float(i) / 4.0;
    vec3 stepTint = mix(uAccent, uAccent2, prog);
    vec3 steppedRgb = mix(uFg, stepTint, 0.42 + 0.42 * prog) * vec3(gR, gG, gB);
    steppedRgb += uAccent * gAcc * 0.55;

    float energy = max(max(gR, max(gG, gB)), gAcc * 0.85);
    ghostAccum += steppedRgb * w;
    ghostAlpha += energy * w;
  }

  if (uIsLight > 0.5) {
    col = mix(col, ghostAccum / max(ghostAlpha, 0.001), sat(ghostAlpha * 0.68));
  } else {
    col += ghostAccum * 0.92;
  }

  // Lush 35mm red/amber optical film halation around bright highlights
  vec3 halationTint = mix(vec3(1.0, 0.24, 0.08), uAccent, 0.48);
  float halGlow = 0.0;
  float halRad = 0.016 + 0.014 * uDispersion;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * (TWO_PI / 8.0);
    vec2 hOff = vec2(cos(a) / aspect.x, sin(a)) * halRad;
    vec4 hTap = sampleTypeClamped(uv + hOff);
    halGlow += (hTap.r * 0.72 + hTap.g * 0.95) * 0.125;
  }

  // Subtle horizontal anamorphic lens streak
  float streak = 0.0;
  streak += sampleTypeClamped(uv + vec2(0.018, 0.0)).g * 0.30;
  streak += sampleTypeClamped(uv - vec2(0.018, 0.0)).g * 0.30;
  streak += sampleTypeClamped(uv + vec2(0.042, 0.0)).r * 0.18;
  streak += sampleTypeClamped(uv - vec2(0.042, 0.0)).r * 0.18;
  streak += sampleTypeClamped(uv + vec2(0.072, 0.0)).g * 0.14;
  streak += sampleTypeClamped(uv - vec2(0.072, 0.0)).g * 0.14;

  vec3 anamorphicCol = mix(uAccent2, uAccent, 0.35);
  if (uIsLight > 0.5) {
    col = mix(col, halationTint, sat(halGlow * (0.24 + 0.20 * uIntensity)));
    col = mix(col, anamorphicCol, sat(streak * 0.14 * uDispersion));
  } else {
    col += halationTint * halGlow * (0.48 + 0.34 * uIntensity);
    col += anamorphicCol * streak * (0.24 + 0.22 * uDispersion);
  }

  // Razor-sharp anchor frame on top so typography & cinema subtitles remain crisp
  vec4 curr = sampleTypeClamped(uv);
  col = mix(col, uFg, curr.r * 0.96);
  col = mix(col, uAccent, curr.g * 0.95);
  col = mix(col, mix(uFg, vec3(1.0, 0.95, 0.84), uIsLight > 0.5 ? 0.0 : 0.22), curr.b * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const CHROME = `${MODE_HEADER}
float chromeTap(vec2 uv) {
  vec4 c = sampleTypeClamped(uv);
  return c.r + c.g * 0.72;
}

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  vec2 px = 1.0 / max(uResolution, vec2(1.0));
  float phase = loopAngle();

  vec4 base = sampleTypeClamped(uv);
  float heroMask = smoothstep(0.14, 0.56, base.r);
  float accMask = smoothstep(0.14, 0.56, base.g);
  float metaMask = smoothstep(0.18, 0.62, base.b);

  // Direct 9-tap (3x3) Sobel over uTypeTex for crisp 3D mercury bevel
  vec2 gradStep = px * (2.6 + 2.2 * uIntensity);

  float hTL = chromeTap(uv + vec2(-gradStep.x,  gradStep.y));
  float hT  = chromeTap(uv + vec2( 0.0,         gradStep.y));
  float hTR = chromeTap(uv + vec2( gradStep.x,  gradStep.y));
  float hL  = chromeTap(uv + vec2(-gradStep.x,  0.0));
  float hR  = chromeTap(uv + vec2( gradStep.x,  0.0));
  float hBL = chromeTap(uv + vec2(-gradStep.x, -gradStep.y));
  float hB  = chromeTap(uv + vec2( 0.0,        -gradStep.y));
  float hBR = chromeTap(uv + vec2( gradStep.x, -gradStep.y));

  float gx = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
  float gy = (hTL + 2.0 * hT + hTR) - (hBL + 2.0 * hB + hBR);

  // Subtle liquid-mercury surface ripple modulated by loop phase and pointer
  vec2 p = (uv - 0.5) * aspect;
  vec2 dPtr = (uv - uPointer.xy) * aspect;
  float ptrDist = length(dPtr);
  float ptrWave = sin(ptrDist * 28.0 - phase * 2.0) * exp(-ptrDist * 4.5) * (0.18 + 0.35 * uPointerDown);
  float mercRippleX = sin(p.y * 11.0 + phase * 2.0 + uSeed * 0.31) * 0.14 + ptrWave * dPtr.x * 2.2;
  float mercRippleY = cos(p.x * 10.0 - phase * 1.0 + uSeed * 0.19) * 0.14 + ptrWave * dPtr.y * 2.2;

  float bevelGain = 1.85 + 1.35 * uIntensity + 0.45 * uAudio;
  vec3 N = normalize(vec3(
    -gx * bevelGain + mercRippleX * (0.35 + 0.35 * uIntensity),
    -gy * bevelGain + mercRippleY * (0.35 + 0.35 * uIntensity),
    0.72
  ));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 R = reflect(-V, N);

  // Procedural chrome studio light + rotating softbox horizon
  float lightOrbit = phase + (uPointer.x - 0.5) * 1.6;
  vec3 L1 = normalize(vec3(cos(lightOrbit) * 0.72, sin(lightOrbit) * 0.55 + 0.32, 0.86));
  vec3 L2 = normalize(vec3(-cos(phase * 2.0) * 0.65, sin(phase * 2.0) * 0.60 - 0.20, 0.78));

  float spec1 = pow(sat(dot(R, L1)), 18.0 + 16.0 * (1.0 - uIntensity));
  float spec2 = pow(sat(dot(R, L2)), 10.0);
  float horizonBand = smoothstep(0.28, 0.0, abs(R.y + 0.18 * sin(phase + R.x * 2.4)));
  float studioStrip = 0.5 + 0.5 * sin(R.x * 5.2 + R.y * 3.4 + phase * 2.0);
  float chromeEnv = sat(0.24 + 0.44 * studioStrip + 0.46 * horizonBand + 0.85 * spec1 + 0.42 * spec2);

  // Oil-slick Y2K rainbow Fresnel iridescence
  float fresnel = pow(1.0 - sat(dot(N, V)), 2.0);
  float edgeSlope = sat(length(vec2(gx, gy)) * 1.45);
  float iridPhase = fresnel * 2.8 + dot(R.xy, vec2(1.4, -1.1)) + phase / TWO_PI + uSeed * 0.13;
  vec3 rainbow = 0.52 + 0.48 * cos(TWO_PI * (iridPhase * (0.55 + 0.65 * uDispersion) + vec3(0.0, 0.33, 0.67)));
  vec3 sheenColor = mix(mix(uAccent, uAccent2, 0.5 + 0.5 * sin(phase + R.x * 3.0)), rainbow, 0.35 + 0.55 * uDispersion);

  // Liquid mercury metal shading anchored cleanly to palette contrast
  vec3 metalDark = uIsLight > 0.5 ? mix(uFg, uBg, 0.14) : mix(uBg, uFg, 0.24);
  vec3 metalMid  = mix(uFg, vec3(0.86, 0.89, 0.94), uIsLight > 0.5 ? 0.32 : 0.45);
  vec3 metalHigh = mix(uFg, vec3(1.0), 0.78);

  vec3 chromeCol = mix(metalDark, metalMid, smoothstep(0.08, 0.62, chromeEnv));
  chromeCol = mix(chromeCol, metalHigh, smoothstep(0.58, 0.96, chromeEnv));
  chromeCol = mix(chromeCol, sheenColor, sat((fresnel * 0.65 + edgeSlope * 0.52) * (0.38 + 0.55 * uDispersion)));
  chromeCol += (uAccent * spec1 * 0.42 + uAccent2 * spec2 * 0.35) * (0.45 + 0.55 * uDispersion);

  // Crisp specular edge glint around hero letterforms
  float rimGlint = sat(edgeSlope * (0.55 + 0.65 * fresnel + 0.55 * spec1));
  chromeCol = mix(chromeCol, mix(uFg, vec3(1.0), 0.82), rimGlint * 0.38);

  // Subtle studio background with faint liquid reflection halo behind hero
  float bgRad = exp(-dot(p, p) * 1.8);
  vec3 col = uIsLight > 0.5
    ? mix(uBg * 0.96, uBg, bgRad)
    : mix(uBg * 0.86, uBg + mix(uAccent, uAccent2, 0.5) * 0.04, bgRad);

  // Subtle outer mercury bevel glow so dark chrome pops cleanly on any ground
  float outerHalo = sat((hT + hB + hL + hR) * 0.25 - base.r) * 2.4;
  col = mix(col, mix(uAccent, uAccent2, 0.5), outerHalo * (0.18 + 0.20 * uDispersion));

  // Composite razor-sharp hero chrome, anodized accent, and crisp metadata
  col = mix(col, sat3(chromeCol), heroMask);

  vec3 accChrome = mix(uAccent, mix(uAccent2, vec3(1.0), 0.65), sat(spec1 * 0.7 + fresnel * 0.45));
  col = mix(col, sat3(accChrome), accMask * 0.96);

  vec3 metaCol = mix(uFg, mix(uFg, uAccent2, 0.35), sat(spec2 * 0.45));
  col = mix(col, metaCol, metaMask * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const DATAMOSH = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  float lp = fract(uLoopPhase);
  float phase = lp * TWO_PI;

  // Deterministic 12-step GOP cadence (identical at uLoopPhase 0.0 and 1.0)
  float stepIdx = floor(lp * 12.0);
  float burst = 0.42 + 0.58 * pow(0.5 + 0.5 * sin(phase * 3.0 + uSeed * 0.53), 2.0);
  float marginAtten = mix(0.22, 1.0, smoothstep(0.02, 0.11, uv.y) * smoothstep(0.02, 0.11, 1.0 - uv.y));

  // Variable-size macroblocks (coarse 12x16, medium 24x32, fine VHS tear strips)
  vec2 coarseCell = floor(uv * vec2(12.0, 16.0));
  float scalePick = hash12(coarseCell + vec2(stepIdx * 1.37, uSeed * 0.71));
  vec2 blockGrid = scalePick > 0.66
    ? vec2(24.0, 32.0)
    : (scalePick > 0.28 ? vec2(12.0, 16.0) : vec2(6.0, 48.0));

  vec2 blockId = floor(uv * blockGrid);
  float rndA = hash12(blockId + vec2(stepIdx * 3.17, uSeed * 1.13));
  float rndB = hash12(blockId * 1.7 + vec2(stepIdx * 5.41, uSeed * 2.29));
  float rndC = hash12(blockId * 0.9 + vec2(stepIdx * 7.83, uSeed * 3.47));

  // Pointer proximity wakes up local macroblock tears
  float ptrNear = exp(-length(uv - uPointer.xy) * 5.0) * (0.45 + 0.65 * uPointerDown);
  float activeThresh = 0.72 - 0.28 * uIntensity - 0.14 * uAudio - 0.25 * ptrNear;
  float blockActive = step(activeThresh, rndA) * burst * marginAtten;

  // Motion-vector tear offsets (capped so slogan stays cleanly legible)
  float maxShift = (0.016 + 0.032 * uIntensity + 0.014 * uAudio) * (0.65 + 0.35 * burst);
  vec2 mvDir = vec2((rndB - 0.5) * 2.0, (rndC - 0.5) * 0.85);
  vec2 blockShift = mvDir * maxShift * blockActive + uPointer.zw * 0.14 * ptrNear;

  // Occasional crisp horizontal scanline sync-drop glitch
  float scanBand = floor(uv.y * 84.0);
  float syncRnd = hash12(vec2(scanBand, stepIdx * 2.91 + uSeed * 0.43));
  float syncDrop = step(0.955 - 0.035 * uIntensity, syncRnd) * marginAtten;
  float syncShiftX = (hash12(vec2(scanBand + 19.0, stepIdx + uSeed)) - 0.5) * 0.085 * syncDrop;

  vec2 moshUv = uv + blockShift + vec2(syncShiftX, 0.0);

  // RGB channel macroblock separation
  float caAmt = (0.0035 + 0.0115 * uDispersion + 0.004 * uAudio) * (0.35 + 0.95 * max(blockActive, syncDrop));
  vec2 caVec = vec2(caAmt * (rndB > 0.5 ? 1.0 : -1.0), caAmt * 0.22 * (rndC - 0.5));

  vec4 cleanSample = sampleTypeClamped(uv);
  float moshR = sampleTypeClamped(moshUv + caVec).r;
  float moshG = sampleTypeClamped(moshUv).r;
  float moshB = sampleTypeClamped(moshUv - caVec).r;
  float moshAcc = sampleTypeClamped(moshUv + caVec * 0.5).g;

  // Preserve readable slogan core while letting torn macroblocks glitch dramatically
  float tearBlend = sat(blockActive * 0.78 + syncDrop * 0.85);
  float heroR = mix(cleanSample.r, moshR, tearBlend);
  float heroG = mix(cleanSample.r, moshG, tearBlend * 0.72);
  float heroB = mix(cleanSample.r, moshB, tearBlend);

  // Subtle macroblock grid & VHS chroma noise in background
  vec2 cellFrac = fract(uv * blockGrid);
  float blockBorder = (step(0.965, cellFrac.x) + step(0.965, cellFrac.y)) * blockActive * 0.14;
  float vhsLine = 0.5 + 0.5 * sin(gl_FragCoord.y * PI * 0.75);

  vec3 col = uBg;
  col = mix(col, mix(uBg, uAccent2, 0.12), blockBorder);

  // Chromatic edge fringes from separated RGB macroblocks
  float fringeR = sat(heroR - heroG);
  float fringeB = sat(heroB - heroG);
  float coreHero = sat(max(heroG, cleanSample.r * 0.55));

  col = mix(col, uAccent, fringeR * (0.82 + 0.18 * uDispersion));
  col = mix(col, uAccent2, fringeB * (0.82 + 0.18 * uDispersion));
  col = mix(col, uFg, coreHero);

  // Accent layer + crisp sync-drop glitch line highlight
  float accFinal = mix(cleanSample.g, moshAcc, tearBlend * 0.75);
  col = mix(col, uAccent, accFinal * 0.95);
  col = mix(col, mix(uAccent, uAccent2, step(0.5, rndC)), syncDrop * (0.14 + 0.22 * coreHero));

  // Subtle VHS scan modulation on active glitch blocks only
  col *= mix(1.0, 0.92 + 0.08 * vhsLine, max(blockActive, syncDrop) * 0.65);

  // Keep micro-metadata crisp and legible
  col = mix(col, uFg, cleanSample.b * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const KALEIDO = `${MODE_HEADER}
void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
  float phase = fract(uLoopPhase) * TWO_PI;

  vec2 centerShift = (uPointer.xy - 0.5) * (0.055 + 0.075 * uPointerDown);
  vec2 q = (uv - 0.5) * aspect - centerShift;
  float r = length(q);
  float a = atan(q.y, q.x);

  // Clean central focus window so hero slogan remains sharp and readable
  float winRadius = length(vec2(q.x * 0.80, q.y * 1.04));
  float focusMask = 1.0 - smoothstep(0.24 - 0.04 * uIntensity, 0.45 - 0.04 * uIntensity, winRadius);

  // Subtle liquid prism refraction inside the central focus window
  float focusRefr = (0.004 + 0.008 * uIntensity + 0.004 * uAudio) * (1.0 - focusMask * 0.65);
  vec2 focusBend = vec2(
    sin(uv.y * 9.0 + phase * 2.0),
    cos(uv.x * 8.0 - phase * 1.0)
  ) * focusRefr;
  float focusDisp = (0.002 + 0.006 * uDispersion) * (0.35 + 0.65 * (1.0 - focusMask));
  vec2 dispDir = normalize(q + vec2(0.0001, 0.0));

  float fR = sampleTypeClamped(uv + focusBend + dispDir * focusDisp).r;
  float fG = sampleTypeClamped(uv + focusBend).r;
  float fB = sampleTypeClamped(uv + focusBend - dispDir * focusDisp).r;
  float fAcc = sampleTypeClamped(uv + focusBend * 0.6).g;
  float fMeta = sampleTypeClamped(uv).b;

  // 6-fold or 8-fold kaleidoscopic radial mirror geometry in outer field
  float folds = mod(floor(uSeed + 0.5), 2.0) < 0.5 ? 6.0 : 8.0;
  float sector = TWO_PI / folds;

  // Seamless periodic rotation over uLoopPhase (exact at 0.0 and 1.0)
  float rotA = a + phase;
  float foldedA = mod(rotA, sector);
  if (foldedA < 0.0) foldedA += sector;
  float mirrorA = abs(foldedA - sector * 0.5);

  // Radial breathing + prism facet offset
  float rBreath = r * (0.86 + 0.14 * cos(phase * 2.0)) + 0.024 * sin(r * 11.0 - phase * 2.0) * (0.4 + 0.6 * uIntensity);
  float kAngle = mirrorA + 0.32 * sin(phase);
  vec2 kVec = vec2(cos(kAngle), sin(kAngle)) * rBreath;

  // Mirrored UV repeat for lush outer prism geometry
  vec2 kBaseUv = abs(fract((kVec / aspect) * 0.92 + 0.5) * 2.0 - 1.0);
  float prismSpread = (0.008 + 0.022 * uDispersion + 0.007 * uAudio) * (0.6 + 0.4 * uIntensity);
  vec2 prismAxis = vec2(cos(a + phase), sin(a + phase)) * prismSpread;

  vec2 kUvR = abs(fract((kVec / aspect) * 0.92 + 0.5 + prismAxis) * 2.0 - 1.0);
  vec2 kUvG = kBaseUv;
  vec2 kUvB = abs(fract((kVec / aspect) * 0.92 + 0.5 - prismAxis) * 2.0 - 1.0);

  float kR = sampleTypeClamped(kUvR).r;
  float kG = sampleTypeClamped(kUvG).r;
  float kB = sampleTypeClamped(kUvB).r;
  float kAcc = sampleTypeClamped(kUvG).g;

  // Crystalline prism facet highlight along mirror seams
  float seamDist = min(mirrorA, abs(sector * 0.5 - mirrorA));
  float facetLine = smoothstep(0.032, 0.0, seamDist) * (1.0 - focusMask) * (0.30 + 0.35 * uDispersion);

  // Compose outer kaleidoscope field
  vec3 outerCol = uBg;
  float kEnergy = max(kR, max(kG, kB));
  vec3 kPrismCol = mix(uFg, uAccent, sat(kR - kG) * 1.45);
  kPrismCol = mix(kPrismCol, uAccent2, sat(kB - kG) * 1.45);
  outerCol = mix(outerCol, kPrismCol, kEnergy * (0.78 + 0.18 * uIntensity));
  outerCol = mix(outerCol, uAccent, kAcc * 0.88);
  outerCol = mix(outerCol, mix(uAccent, uAccent2, 0.5 + 0.5 * sin(phase + r * 8.0)), facetLine);

  // Compose crisp central focus window
  vec3 focusCol = uBg;
  focusCol = mix(focusCol, uAccent, sat(fR - fG) * (0.75 + 0.25 * uDispersion));
  focusCol = mix(focusCol, uAccent2, sat(fB - fG) * (0.75 + 0.25 * uDispersion));
  focusCol = mix(focusCol, uFg, fG);
  focusCol = mix(focusCol, uAccent, fAcc * 0.95);

  // Smooth blend from central readable focus window into outer kaleidoscope
  vec3 col = mix(outerCol, focusCol, focusMask);

  // Crisp subtle prism ring separating focus window from kaleidoscopic field
  float ringEdge = exp(-pow((winRadius - (0.34 - 0.04 * uIntensity)) * 18.0, 2.0)) * (0.16 + 0.18 * uDispersion);
  col = mix(col, mix(uAccent, uAccent2, 0.5 + 0.5 * cos(phase + a * 2.0)), ringEdge);

  // Preserve micro-metadata cleanly
  col = mix(col, uFg, fMeta * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

const HALFTONE = `${MODE_HEADER}
float screenDot(vec2 fragPos, float angle, float cellSize, out vec2 cellUv) {
  float c = cos(angle);
  float s = sin(angle);
  mat2 rot = mat2(c, -s, s, c);
  mat2 invRot = mat2(c, s, -s, c);

  vec2 rp = rot * fragPos;
  vec2 cellIdx = floor(rp / cellSize) + 0.5;
  vec2 cellCenterPx = invRot * (cellIdx * cellSize);
  cellUv = cellCenterPx / max(uResolution, vec2(1.0));

  vec2 local = (rp / cellSize) - cellIdx;
  return length(local);
}

void main() {
  vec2 uv = vUv;
  float phase = fract(uLoopPhase) * TWO_PI;
  float resScale = uResolution.x / 1080.0;

  // Dynamic halftone screen pitch (bold pop-art / manga rosettes)
  float ptrBoost = exp(-length(uv - uPointer.xy) * 5.0) * (0.16 + 0.22 * uPointerDown);
  float waveMod = 0.06 * sin(uv.y * 7.0 - phase * 2.0) * (0.35 + 0.65 * uIntensity) + 0.07 * uAudio;
  float cellSize = mix(11.5, 7.2, sat(uIntensity * 0.72)) * resScale * (1.0 - ptrBoost * 0.25);
  float aa = 1.15 / max(cellSize, 1.0);

  // Classic rotated CMYK halftone screen angles (45 deg Key, 15 deg Accent, 75 deg Accent2)
  float wobble = 0.045 * sin(phase) * (0.4 + 0.6 * uIntensity);
  float angK = 0.78539816 + wobble;
  float angM = 0.26179939 - wobble * 0.7;
  float angC = 1.30899694 + wobble * 0.5;

  // Subtle registration shift driven by dispersion + periodic orbit
  vec2 regShift = vec2(cos(phase), sin(phase)) * (0.0018 + 0.0048 * uDispersion);

  vec2 uvK, uvM, uvC;
  float distK = screenDot(gl_FragCoord.xy, angK, cellSize, uvK);
  float distM = screenDot(gl_FragCoord.xy + vec2(cellSize * 0.22, -cellSize * 0.14), angM, cellSize, uvM);
  float distC = screenDot(gl_FragCoord.xy + vec2(-cellSize * 0.18, cellSize * 0.24), angC, cellSize, uvC);

  // Sample typography + subtle paper-ink bleed halo at each plate's quantized rosette center
  vec2 bleedPx = vec2(2.6, 2.6) / max(uResolution, vec2(1.0));
  vec4 sK0 = sampleTypeClamped(uvK);
  float bleedK = (
    sampleTypeClamped(uvK + vec2(bleedPx.x, 0.0)).r +
    sampleTypeClamped(uvK - vec2(bleedPx.x, 0.0)).r +
    sampleTypeClamped(uvK + vec2(0.0, bleedPx.y)).r +
    sampleTypeClamped(uvK - vec2(0.0, bleedPx.y)).r
  ) * 0.25;

  vec4 sM = sampleTypeClamped(uvM + regShift);
  vec4 sC = sampleTypeClamped(uvC - regShift);

  // Plate tone densities with dynamic dot-size modulation
  float toneK = sat(sK0.r * 0.92 + bleedK * 0.24 + waveMod * (sK0.r + bleedK * 0.5) + ptrBoost * sK0.r * 0.25);
  float toneM = sat(sM.g * 0.98 + sM.r * (0.28 + 0.36 * uDispersion) + waveMod * 0.5 * sM.g);
  float toneC = sat(sC.r * (0.24 + 0.38 * uDispersion) + sC.g * 0.22 + waveMod * 0.4 * sC.r);

  // Crisp circular halftone dots (area proportional to density)
  float radK = sqrt(toneK) * 0.70;
  float radM = sqrt(toneM) * 0.66;
  float radC = sqrt(toneC) * 0.64;

  float dotK = 1.0 - smoothstep(radK - aa, radK + aa, distK);
  float dotM = 1.0 - smoothstep(radM - aa, radM + aa, distM);
  float dotC = 1.0 - smoothstep(radC - aa, radC + aa, distC);

  // Subtle paper fiber / manga newsprint tooth
  float paperTooth = (vnoise(uv * vec2(85.0, 110.0) + vec2(uSeed * 3.1, uSeed * 1.7)) - 0.5) * 0.045;
  vec3 col = sat3(uBg + paperTooth);

  // Faint background halftone screen texture in outer margins
  float bgScreen = (1.0 - smoothstep(0.11 - aa, 0.11 + aa, distK)) * 0.045 * (0.5 + 0.5 * uIntensity);
  col = mix(col, uFg, bgScreen);

  if (uIsLight > 0.5) {
    // Subtractive pop-art / manga ink overprint on paper
    col = mix(col, uAccent2, dotC * (0.58 + 0.24 * uDispersion));
    col = mix(col, uAccent, dotM * 0.88);
    // Subtle ink-bleed darkening where accent plates overlap
    float overlap = dotC * dotM;
    col = mix(col, col * 0.78, overlap * 0.45);
    col = mix(col, uFg, dotK * 0.96);
  } else {
    // Luminous screen-print halftone rosettes on dark ground
    col = mix(col, uAccent2, dotC * (0.62 + 0.25 * uDispersion));
    col = mix(col, uAccent, dotM * 0.90);
    col = mix(col, uFg, dotK * 0.96);
  }

  // Crisp hairline ink-bleed contour reinforcement on hero so small details stay razor-clear
  vec4 crisp = sampleTypeClamped(uv);
  col = mix(col, uFg, crisp.r * 0.18);
  col = mix(col, uFg, crisp.b * 0.96);

  fragColor = vec4(sat3(col), 1.0);
}
`;

export const MODE_SHADERS = {
  LIQUID,
  TORUS,
  ECHO,
  FLUID,
  CRT,
  RISO,
  THERMAL,
  DITHER,
  XEROX,
  STEPPRINT,
  CHROME,
  DATAMOSH,
  KALEIDO,
  HALFTONE,
};

export const BLEND_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uMix;
uniform int uBlendOp;
uniform float uTime;
uniform float uLoopPhase;
uniform vec2 uResolution;

const float TWO_PI = 6.28318530718;

float sat(float x) {
  return clamp(x, 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  vec3 a = texture(uTexA, uv).rgb;
  vec3 b = texture(uTexB, uv).rgb;
  float m = sat(uMix);
  float phase = fract(uLoopPhase) * TWO_PI;

  vec3 col = mix(a, b, m);

  if (uBlendOp == 1) {
    // SPLIT: crisp diagonal/animated razor split line across the poster
    float angle = 0.38 + 0.22 * sin(phase);
    vec2 dir = vec2(cos(angle), sin(angle));
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float proj = dot((uv - 0.5) * aspect, dir);
    float span = 0.5 * (abs(dir.x) * aspect.x + abs(dir.y) * aspect.y);
    float edge = mix(-span - 0.01, span + 0.01, m);
    float aa = 1.5 / max(min(uResolution.x, uResolution.y), 1.0);
    float mask = smoothstep(edge - aa, edge + aa, proj);
    col = mix(b, a, mask);
  } else if (uBlendOp == 2) {
    // LUMA_MASK: double-exposure graphic layering weighted by luminance contrast of B
    float lumaA = dot(a, vec3(0.299, 0.587, 0.114));
    float lumaB = dot(b, vec3(0.299, 0.587, 0.114));
    float lumaContrast = sat(abs(lumaB - lumaA) * 1.55 + max(lumaB, 1.0 - lumaB) * 0.30);
    col = mix(a, b, sat(lumaContrast * m));
  } else if (uBlendOp == 3) {
    // SCREEN
    col = mix(a, vec3(1.0) - (vec3(1.0) - a) * (vec3(1.0) - b), m);
  } else if (uBlendOp == 4) {
    // DIFFERENCE: acid graphic inversion fusion
    col = mix(a, clamp(abs(a - b) * 1.15, 0.0, 1.0), m);
  } else if (uBlendOp == 5) {
    // CHROMA_SPLIT: R from A, G from mix(A,B,uMix), B from B
    col = vec3(a.r, mix(a.g, b.g, m), b.b);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const POST_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform vec2 uResolution;
uniform float uTime;
uniform float uLoopPhase;
uniform float uDispersion;
uniform float uGrain;
uniform float uDitherMix;
uniform float uHalation;
uniform float uScanlines;
uniform float uInvert;
uniform float uImpact;
uniform float uStrobe;
uniform vec3 uBg;
uniform vec3 uFg;
uniform vec3 uAccent;
uniform float uIsLight;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float sat(float x) {
  return clamp(x, 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bayer8(vec2 cell) {
  uvec2 p = uvec2(floor(cell)) & uvec2(7u);
  uint x = p.x;
  uint y = p.y;
  uint m = 0u;
  m |= (((x ^ y) & 1u) << 5u) | ((y & 1u) << 4u);
  m |= ((((x >> 1u) ^ (y >> 1u)) & 1u) << 3u) | (((y >> 1u) & 1u) << 2u);
  m |= ((((x >> 2u) ^ (y >> 2u)) & 1u) << 1u) | ((y >> 2u) & 1u);
  return (float(m) + 0.5) / 64.0;
}

void main() {
  vec2 uv = vUv;
  float impact = max(uImpact, 0.0);
  if (impact > 0.001) {
    uv = (uv - 0.5) / (1.0 + impact * 0.075) + 0.5;
  }
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);

  // Subtle lens corner micro-dispersion (boosted radial slam on impact)
  vec3 col;
  if (uDispersion <= 0.001 && impact <= 0.001) {
    col = texture(uSceneTex, uv).rgb;
  } else {
    float caScale = impact > 0.001 ? (1.0 + impact * 4.5) : 1.0;
    vec2 caOff = c * r2 * (0.0024 + 0.0038 * uDispersion) * caScale;
    float r = texture(uSceneTex, clamp(uv + caOff, vec2(0.0), vec2(1.0))).r;
    float g = texture(uSceneTex, uv).g;
    float b = texture(uSceneTex, clamp(uv - caOff, vec2(0.0), vec2(1.0))).b;
    col = vec3(r, g, b);
  }

  // Stackable 35mm optical highlight halation bloom
  if (uHalation > 0.001) {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float rad = 0.011 + 0.010 * uHalation;
    vec3 bloom = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * (TWO_PI / 8.0);
      vec2 hUv = clamp(uv + vec2(cos(a) / aspect.x, sin(a)) * rad, vec2(0.0), vec2(1.0));
      vec3 s = texture(uSceneTex, hUv).rgb;
      float energy = uIsLight > 0.5
        ? smoothstep(0.28, 0.85, length(s - uBg))
        : smoothstep(0.32, 0.92, dot(s, vec3(0.299, 0.587, 0.114)));
      bloom += s * energy * 0.125;
    }
    vec3 halCol = mix(vec3(1.0, 0.26, 0.10), uAccent, 0.52);
    float halAmt = sat(uHalation);
    if (uIsLight > 0.5) {
      col = mix(col, mix(col, halCol, 0.65), sat(length(bloom) * halAmt * 0.34));
    } else {
      col += mix(bloom, halCol * length(bloom), 0.55) * halAmt * 0.52;
    }
  }

  // Stackable 8x8 Bayer ordered dither overlay (can dither ANY shader mode)
  if (uDitherMix > 0.001) {
    float threshold = bayer8(floor(gl_FragCoord.xy / 2.0));
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    float bgDist = length(col - uBg);
    float accDist = length(col - uAccent);
    float fgDist = length(col - uFg);

    vec3 dithered;
    if (accDist < fgDist * 0.82 && accDist < bgDist * 0.82) {
      dithered = sat(bgDist * 1.15) > threshold ? uAccent : uBg;
    } else if (uIsLight > 0.5) {
      dithered = (1.0 - luma) > threshold ? uFg : uBg;
    } else {
      dithered = luma > threshold ? uFg : uBg;
    }
    col = mix(col, dithered, sat(uDitherMix));
  }

  // Stackable crisp micro-CRT scanline overlay
  if (uScanlines > 0.001) {
    float sl = 0.5 + 0.5 * sin(gl_FragCoord.y * PI);
    float triad = 0.96 + 0.04 * sin(gl_FragCoord.x * PI * 0.6667);
    float slAmt = sat(uScanlines);
    float factor = mix(1.0, mix(uIsLight > 0.5 ? 0.84 : 0.68, 1.0, sl) * triad, slAmt);
    col *= factor;
  }

  // Deterministic 35mm / riso film grain
  vec2 grainSeed = floor(gl_FragCoord.xy) + vec2(uLoopPhase * 137.0, uLoopPhase * 293.0);
  float grain = hash12(grainSeed) - 0.5;
  float grainStrength = mix(0.0, uIsLight > 0.5 ? 0.072 : 0.098, sat(uGrain));
  col += grain * grainStrength;

  // Subtle studio vignette
  float vig = smoothstep(0.94, 0.22, length(c * vec2(1.0, 0.92)));
  if (uIsLight > 0.5) {
    col *= mix(vec3(0.955, 0.946, 0.928), vec3(1.0), vig);
  } else {
    col *= mix(0.84, 1.0, vig);
  }

  // Clean gentle contrast curve
  col = clamp(col, 0.0, 1.0);
  vec3 curved = col * col * (3.0 - 2.0 * col);
  col = mix(col, curved, 0.10);

  // Punchy beat impact contrast/flash + optional sharp optical strobe invert
  if (impact > 0.001) {
    vec3 punched = clamp((col - 0.5) * (1.0 + impact * 0.30) + 0.5 + impact * 0.055, 0.0, 1.0);
    col = mix(col, punched, sat(impact));
    if (uStrobe > 0.5) {
      float strobeAmt = smoothstep(0.35, 0.85, impact);
      col = mix(col, vec3(1.0) - col, strobeAmt);
    }
  }

  // Clean optical negative inversion
  col = mix(col, vec3(1.0) - col, sat(uInvert));

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
