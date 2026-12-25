// Photorealistic sheer nylon stocking GLSL shaders.
// Supports:
//  - Welded high-poly leg mesh + real-time XPBD cloth deformation (aClothDisp, aClothNormal, aTension, aLift)
//  - Double-sided 2-pass rendering for pulled-off translucent fabric sheets
//  - Seamless branch-cut-free cylindrical UV mapping + hardware-mipmapped knit weave & pore opening
//  - Beer-Lambert sheer optical thickness + Frost/Matte haze clearing at stretch + Frost boundary rim
//  - Pearl micro-grain sheen + LOD-locked crisp pinpoint micro-glints
//  - Ankle compression wrinkles + dynamic pull/press tension folds
//  - Clustered organic tears with retracted dark bunched rims, bridging threads, & horizontal-rung ladders
//  - Subtle thigh flesh compression under the elastic welt band

export const MAX_HOLES = 48;
export const HOLE_TEXELS = 3; // 3 RGBA float texels per tear site
export const HOLE_TEX_W = MAX_HOLES * HOLE_TEXELS;

// ---------------------------------------------------------------------------
// Shared vertex deformation (press dent + elastic welt thigh compression).
// Injected into BOTH body skin mesh and stocking mesh so they move as one.
// ---------------------------------------------------------------------------
export const deformPars = /* glsl */ `
uniform vec3  uPressCenter;
uniform vec3  uPressNormal;
uniform float uPressDepth;
uniform float uPressRadius;

uniform float uCutY;
uniform float uBand;
uniform float uBandWidth;
uniform float uWeltIndent;   // subtle flesh squeeze right under elastic welt cuff

// Gaussian flesh dent with soft surrounding bulge ring.
float stk_pressHeight(vec3 p, vec3 n, out float slope, out vec3 dirR) {
  slope = 0.0;
  dirR = vec3(0.0);
  if (uPressDepth <= 1e-6) return 0.0;
  vec3 d = p - uPressCenter;
  float r2 = dot(d, d);
  float R2 = uPressRadius * uPressRadius;
  float facing = smoothstep(-0.05, 0.55, dot(n, uPressNormal));
  float e1 = exp(-r2 / R2);
  float e2 = exp(-r2 / (4.2 * R2));
  float h = (-e1 + 0.26 * e2) * uPressDepth * facing;
  float r = sqrt(r2);
  slope = (2.0 * r / R2 * e1 - 0.26 * 2.0 * r / (4.2 * R2) * e2) * uPressDepth * facing;
  vec3 tang = d - n * dot(d, n);
  float tl = length(tang);
  dirR = tl > 1e-6 ? tang / tl : vec3(0.0);
  return h;
}

// Gentle thigh flesh indentation where the elastic thigh-high band grips the leg.
float stk_weltHeight(vec3 p, float isLeg, out float slopeY) {
  slopeY = 0.0;
  if (uBand < 0.5 || uWeltIndent <= 1e-6 || isLeg < 0.5) return 0.0;
  float dy = p.y - uCutY;
  float w = max(uBandWidth * 0.42, 0.004);
  // Slight inward pinch right under uCutY, soft outward flesh pillow just above uCutY
  float u1 = (dy + w * 0.55) / w;
  float u2 = (dy - w * 0.65) / (w * 1.15);
  float e1 = exp(-u1 * u1);
  float e2 = exp(-u2 * u2);
  float h = (-e1 + 0.42 * e2) * uWeltIndent;
  slopeY = (2.0 * u1 / w * e1 - 0.42 * 2.0 * u2 / (w * 1.15) * e2) * uWeltIndent;
  return h;
}
`;

// ---------------------------------------------------------------------------
// Stocking vertex shader
// ---------------------------------------------------------------------------
export const stockingVertex = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
${deformPars}

attribute float aSide;
attribute float aStretch;
attribute float aIsLeg;
attribute vec3  aClothDisp;
attribute vec3  aClothNormal;
attribute float aTension;
attribute float aLift;

uniform float uOffset;
uniform float uFootY;

varying vec3  vBind;
varying vec3  vBindN;
varying vec3  vWorldPos;
varying vec3  vWorldN;
varying float vSide;
varying float vStretch;
varying float vTension;
varying float vLift;
varying float vPress;

void main() {
  vec3 bp = position;
  vec3 bn = normalize(normal);

  // Shared press dent + elastic welt thigh compression
  float pressSlope; vec3 pressDirR;
  float hPress = stk_pressHeight(bp, bn, pressSlope, pressDirR);
  float weltSlopeY;
  float hWelt = stk_weltHeight(bp, aIsLeg, weltSlopeY);

  // Base normal modified by press dent and welt squeeze
  vec3 baseNormal = normalize(bn - pressSlope * pressDirR - vec3(0.0, weltSlopeY, 0.0));
  vec3 transformed = bp + bn * (hPress + hWelt);

  // Blend in real-time XPBD cloth normal & displacement
  float liftBlend = clamp(aLift * 3.5, 0.0, 1.0);
  vec3 objectNormal = normalize(mix(baseNormal, normalize(aClothNormal), liftBlend));

  // Skin-hugging micro offset (extra snug near foot/shoes; fades when cloth lifts in air)
  float footSnug = mix(0.55, 1.0, smoothstep(uFootY * 0.8, uFootY * 1.35, bp.y));
  transformed += bn * uOffset * footSnug * (1.0 - 0.35 * liftBlend);
  transformed += aClothDisp;

  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>

  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(modelMatrix) * objectNormal);
  vBind = bp;
  vBindN = bn;
  vSide = aSide;
  vStretch = aStretch;
  vTension = aTension;
  vLift = aLift;
  vPress = clamp(-hPress / max(uPressDepth, 1e-5), 0.0, 1.0) * step(1e-6, uPressDepth);

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// ---------------------------------------------------------------------------
// Stocking fragment shader
// ---------------------------------------------------------------------------
export const stockingFragment = /* glsl */ `
#define MAX_HOLES ${MAX_HOLES}
#define HOLE_TEXELS ${HOLE_TEXELS}
#define HOLE_TEX_W ${HOLE_TEX_W}.0
#define PI  3.14159265359
#define PI2 6.28318530718

uniform float uIsBack;          // 1.0 in BackSide pass (mid-air pulled cloth), 0.0 in FrontSide pass

// Base nylon & sheer transmission
uniform vec3  uColor;
uniform float uDenier;          // base yarn optical coverage at normal incidence
uniform float uFresnelPower;    // how strongly grazing angle increases opacity (0.7..1.4)
uniform float uStretchFade;     // anatomical stretch thinning (thigh/knee)
uniform float uStretchLighten;  // stretched fibers brighten slightly (white/grey)
uniform float uReinforce;       // foot / toe reinforcement
uniform float uAnkleWrinkle;    // subtle compression folds at the ankle joint

// Weave micro-texture
uniform sampler2D uWeaveMap;
uniform sampler2D uWrinkleMap;
uniform float uWeaveTiling;     // integer tiles around leg circumference (4 loops/tile)
uniform float uWeaveNormalStr;
uniform float uWeaveContrast;

// Tension & wrinkles
uniform float uWrinkleStrength;
uniform float uTensionNormalBoost;

// Pearl sheen & pinpoint micro-glints (matches reference Inspector)
uniform vec3  uSheenColor;
uniform float uSpecular;
uniform float uGloss;
uniform float uPearlStrength;
uniform float uPearlGrainScale;
uniform float uPearlEdgeStrength;
uniform float uPearlEdgePower;
uniform float uPearlPullEdge;
uniform float uPearlGlintStrength;
uniform float uPearlGlintDensity;

// Frost / matte velvety haze (matches reference Inspector)
uniform float uFrostBody;
uniform float uFrostFoot;
uniform float uFrostClearAtStretch;
uniform float uFrostSmoothness;
uniform vec3  uFrostColor;
uniform float uFrostBoundary;

// Cut, welt band, anatomy landmarks
uniform float uFootY;
uniform float uToeY;
uniform float uCutY;
uniform float uBand;
uniform float uBandWidth;
uniform float uBandOpacity;
uniform float uPanty;
uniform float uCrotchY;
uniform vec4  uAxisL;
uniform vec4  uAxisR;
uniform float uRefRadius;
uniform float uLegLen;

// Interaction state
uniform vec3  uPressCenter;
uniform float uPressRadius;
uniform float uPressDepth;
uniform vec3  uPullCenter;
uniform float uPullActive;

// Tears / ladders
uniform sampler2D uHoleTex;
uniform int   uHoleCount;
uniform float uTime;

// Studio lights
uniform vec3 uKeyDir;   uniform vec3 uKeyColor;
uniform vec3 uFillDir;  uniform vec3 uFillColor;
uniform vec3 uRimDir;   uniform vec3 uRimColor;
uniform vec3 uSkyColor; uniform vec3 uGroundColor;

varying vec3  vBind;
varying vec3  vBindN;
varying vec3  vWorldPos;
varying vec3  vWorldN;
varying float vSide;
varying float vStretch;
varying float vTension;
varying float vLift;
varying float vPress;

// ------------------------------------------------------------------ hash & noise
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm2(vec2 p) {
  return 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.13 + 5.7);
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

vec2 legAxis(float y, float side) {
  vec4 a = side > 0.0 ? uAxisL : uAxisR;
  return vec2(a.x + a.y * y, a.z + a.w * y);
}

vec4 fetchHole(int idx) {
  return texture2D(uHoleTex, vec2((float(idx) + 0.5) / HOLE_TEX_W, 0.5));
}

// Branch-cut-free cylindrical texture sample (eliminates the atan -PI/+PI mip seam!)
vec4 sampleCyl(sampler2D map, vec2 dir, float u1, float u2, float tilesU, float v) {
  vec4 s1 = texture2D(map, vec2(u1 * tilesU, v));
  vec4 s2 = texture2D(map, vec2(u2 * tilesU, v));
  return mix(s2, s1, smoothstep(-0.12, 0.12, dir.x));
}

// LOD-locked crisp stochastic pinpoint micro-glints (stay razor-sharp at every zoom!)
float evalGlintOctave(vec2 uv, vec3 N, vec3 T, vec3 B, vec3 V, vec3 L1, vec3 L2, float density) {
  vec2 gi = floor(uv);
  vec2 gf = fract(uv);
  vec3 h = hash32(gi + 19.37);
  if (h.x > density) return 0.0;
  vec2 center = 0.22 + 0.56 * h.yz;
  float dist = length(gf - center);
  float dotMask = 1.0 - smoothstep(0.06, 0.24, dist);
  if (dotMask <= 0.0) return 0.0;

  // Perturbed micro-filament normal
  vec3 h2 = hash32(gi + 73.11) - 0.5;
  vec3 gn = normalize(N + T * h2.x * 1.35 + B * h2.y * 1.35);
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  float s1 = pow(max(dot(gn, H1), 0.0), 110.0);
  float s2 = pow(max(dot(gn, H2), 0.0), 90.0) * 1.15;
  float sparkle = 0.72 + 0.28 * sin(uTime * 1.6 + h.x * 90.0);
  return (s1 + s2) * dotMask * sparkle;
}

void main() {
  vec3 p = vBind;
  float side = vSide >= 0.0 ? 1.0 : -1.0;

  // Back-face pass is ONLY for cloth physically pulled off the leg into mid-air
  if (uIsBack > 0.5 && vLift < 0.012) discard;

  // ---------------- length cut & welt cuff ----------------
  if (p.y > uCutY) discard;
  float distTop = uCutY - p.y;
  float band = uBand * (1.0 - smoothstep(uBandWidth * 0.92, uBandWidth, distTop));
  float topEdgeLine = uBand * (1.0 - smoothstep(0.0, max(uBandWidth * 0.08, 0.0012), distTop));

  // ---------------- seamless cylindrical coordinates ----------------
  vec2 axis = legAxis(p.y, side);
  vec2 rel = p.xz - axis;
  float rLen = max(length(rel), 1e-4);
  vec2 dir = rel / rLen;
  float ang = atan(dir.y, dir.x);
  float u1 = ang / PI2;
  float u2 = fract(atan(-dir.y, -dir.x) / PI2 + 0.5);
  float circ = PI2 * uRefRadius;
  // Physical arc-length coordinates (in bind units)
  vec2 wc = vec2(ang * uRefRadius, p.y);

  // ---------------- anatomical masks ----------------
  float footMask = 1.0 - smoothstep(uFootY * 0.55, uFootY * 1.08, p.y);
  float toeMask = 1.0 - smoothstep(uToeY * 0.55, uToeY * 1.15, p.y);
  float pantyMask = uPanty * smoothstep(uCrotchY - uLegLen * 0.05, uCrotchY + uLegLen * 0.015, p.y);
  // Natural ankle bend zone (front & inner/outer sides just above the foot)
  float ankleBand = exp(-pow((p.y - uFootY * 1.02) / max(uLegLen * 0.045, 0.01), 2.0));
  float ankleFront = smoothstep(-0.25, 0.55, vBindN.z) * 0.8 + 0.2;
  float ankleMask = ankleBand * ankleFront * uAnkleWrinkle;

  // ---------------- tears: taut elastic SDF + live pull-widening + progressive snag ladders ----------------
  float minSdf = 0.25;
  float holeMask = 0.0;
  float rimMask = 0.0;
  float innerShadow = 0.0;
  float runMask = 0.0;
  float runRung = 0.0;
  float runBorder = 0.0;
  float snagMask = 0.0;
  float snagRung = 0.0;
  float bridgeThread = 0.0;
  vec2 rimGrad = vec2(0.0);

  // Local live cloth tension widens existing holes dynamically as nearby fabric is pulled!
  float liveWiden = 1.0 + clamp(vTension * 0.45 + vLift * 0.25, 0.0, 0.70);

  for (int i = 0; i < MAX_HOLES; i++) {
    if (i >= uHoleCount) break;
    vec4 hc = fetchHole(i * HOLE_TEXELS);
    vec4 hd = fetchHole(i * HOLE_TEXELS + 1);
    vec4 hm = fetchHole(i * HOLE_TEXELS + 2);
    if (hd.w * side < 0.0) continue;

    float r = hc.w;
    if (r <= 1e-6) continue;
    vec2 cAxis = legAxis(hc.y, side);
    vec2 cRel = hc.xz - cAxis;
    float cRad = max(length(cRel), uRefRadius * 0.4);
    float angC = atan(cRel.y, cRel.x);
    float da = mod(ang - angC + PI, PI2) - PI;
    vec2 q = vec2(da * cRad, p.y - hc.y);

    float runUp = hd.y, runDown = hd.z;
    if (abs(q.x) > r * 3.8) continue;
    if (q.y > runUp + r * 3.4 || q.y < -(runDown + r * 3.4)) continue;

    float seed = hd.x;
    float openAmt = hm.x;           // <=0.45: pre-rupture snag progress; >0.45: elastic hole opening (0.45..1.55 with overshoot!)
    float tilt = hm.y;
    float aspect = clamp(hm.z, 0.45, 1.25);
    // hm.w encodes: floor(hm.w) = mode (0..3), fract(hm.w) = delayed satellite opening (0..1)
    float satMode = floor(hm.w);
    float satOpen = fract(hm.w);

    vec3 r1 = hash32(vec2(seed, satMode * 19.7 + 3.1));
    vec3 r2 = hash32(vec2(seed + 17.3, satMode * 37.1 + 9.4));
    vec3 r3 = hash32(vec2(seed + 53.9, satMode * 61.3 + 2.7));

    float ct = cos(tilt), st = sin(tilt);
    vec2 qr = vec2(q.x * ct - q.y * st, q.x * st + q.y * ct);

    if (openAmt > 0.45) {
      // Elastic spring-outward expansion from pinpoint center (can slightly overshoot >1.0 then settle!)
      float expand = max(0.04, (openAmt - 0.45) / 0.55);
      float rr = r * expand * liveWiden;

      // Under circumferential hoop tension, torn nylon pulls into CLEAN, SMOOTH, TAUT ovals/almonds!
      vec2 uq = qr / max(rr, 1e-5);
      float taper = (r1.x - 0.5) * 0.24;  // gentle natural almond/pear taper
      float bend = (r1.y - 0.5) * 0.16;   // very subtle curve
      vec2 qw = vec2(
        (uq.x + bend * uq.y * uq.y) * (1.0 + clamp(taper * uq.y, -0.22, 0.26)),
        uq.y
      );

      float rx = aspect;
      float ry = clamp(1.0 / sqrt(rx), 0.85, 1.44);
      vec2 qn = qw / vec2(rx, ry);

      // Gentle smooth organic contour variation (NO lumpy polygons!)
      float nWarp = (fbm2(qn * 1.25 + seed * 13.7) - 0.5) * 0.15;
      float e = length(qn) + nWarp;
      float sdf = (e - 1.0) * rr * sqrt(rx * ry);

      // Truly varied companion holes around the main taut oval (staggered elastic pop-open via satOpen!)
      float dirSign = r2.x > 0.5 ? 1.0 : -1.0;

      if (satMode >= 0.5 && satOpen > 0.04) {
        float sPop = smoothstep(0.04, 0.95, satOpen) * liveWiden;
        if (satMode < 1.5) {
          // Mode 1: Single asymmetric taut companion oval (randomly above OR below, varied gap & size)
          float dist1 = ry * (1.16 + 0.34 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.55, dirSign * rr * dist1);
          float s1x = rr * (0.26 + 0.26 * r3.y) * sPop;
          float s1y = rr * (0.20 + 0.24 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          float sdf1 = (length(q1) + (vnoise(q1 * 1.6 + seed * 19.1) - 0.5) * 0.14 - 1.0) * sqrt(s1x * s1y);
          sdf = min(sdf, sdf1);
        } else if (satMode < 2.5) {
          // Mode 2: Two varied companion micro-holes (either split top & bottom OR staggered pair)
          float splitPoles = step(0.45, r2.y);
          float dist1 = ry * (1.14 + 0.26 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.48, dirSign * rr * dist1);
          float s1x = rr * (0.24 + 0.22 * r3.y) * sPop;
          float s1y = rr * (0.17 + 0.18 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          float sdf1 = (length(q1) + (vnoise(q1 * 1.8 + seed * 11.3) - 0.5) * 0.12 - 1.0) * sqrt(s1x * s1y);

          float d2Sign = splitPoles > 0.5 ? -dirSign : dirSign;
          float dist2 = splitPoles > 0.5 ? ry * (1.18 + 0.32 * r1.z) : ry * (1.58 + 0.28 * r1.z);
          vec2 off2 = vec2((r1.y - 0.5) * rr * 0.52, d2Sign * rr * dist2);
          float sPop2 = smoothstep(0.25, 1.0, satOpen) * liveWiden;
          float s2x = rr * (0.14 + 0.16 * r2.z) * max(sPop2, 0.01);
          float s2y = rr * (0.11 + 0.16 * r1.x) * max(sPop2, 0.01);
          vec2 q2 = (qr - off2) / max(vec2(s2x, s2y), vec2(1e-5));
          float sdf2 = (length(q2) - 1.0) * sqrt(s2x * s2y);
          sdf = min(sdf, min(sdf1, sPop2 > 0.05 ? sdf2 : 1.0));
        } else {
          // Mode 3: Vertical figure-8 / double-rupture along the same wale (smoothly fused taut peanut!)
          float dist1 = ry * (0.82 + 0.28 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.34, dirSign * rr * dist1);
          float s1x = rr * (0.42 + 0.22 * r3.y) * sPop;
          float s1y = rr * (0.50 + 0.30 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          float sdf1 = (length(q1) + (vnoise(q1 * 1.4 + seed * 23.7) - 0.5) * 0.14 - 1.0) * sqrt(s1x * s1y);
          sdf = smin(sdf, sdf1, rr * 0.22);
        }
      }

      float prevMin = minSdf;
      minSdf = smin(minSdf, sdf, max(rr * 0.22, 0.0028));
      if (sdf < prevMin) {
        rimGrad = normalize(qr + vec2(1e-5));
      }
    } else if (openAmt > 0.02) {
      // Stage 1: Progressive live snag / unraveling horizontal ladder (matches Video 1 t=3.0..3.5s!)
      float snagProg = clamp(openAmt / 0.45, 0.0, 1.0);
      float snagLen = (runUp + runDown) * 0.5 * (0.35 + 0.65 * snagProg) + r * (0.8 + 1.8 * snagProg);
      float alongS = abs(qr.y) / max(snagLen, 1e-5);
      if (alongS < 1.0) {
        float wS = r * (0.28 + 0.22 * snagProg) * (1.0 - alongS * 0.55);
        float wobbleS = (vnoise(vec2(qr.y / max(r, 1e-4) * 3.0, seed)) - 0.5) * r * 0.10;
        float sx = 1.0 - smoothstep(wS * 0.55, wS, abs(qr.x + wobbleS));
        float sy = 1.0 - smoothstep(0.75, 1.0, alongS);
        float sm = sx * sy * snagProg;
        if (sm > snagMask) {
          snagMask = sm;
          // Crisp distinct horizontal stretched snag bars (matches Video 1 Row 2 Col 2!)
          float rungF = qr.y * (145.0 / max(uLegLen, 0.2));
          float bar = 0.5 + 0.5 * cos(rungF * PI2);
          snagRung = smoothstep(0.35, 0.72, bar);
        }
      }
    }

    // Feathery silky vertical run streaks extending above & below ruptured holes
    if (openAmt > 0.45) {
      float yy = qr.y;
      float len = yy >= 0.0 ? runUp : runDown;
      float strandCoord = qr.x / max(r, 1e-4);
      float strandLenVar = vnoise(vec2(strandCoord * 8.5, seed * 4.3));
      float fineWarp = vnoise(vec2(strandCoord * 28.0, seed * 11.7));
      float wobble = (vnoise(vec2(yy / max(r, 1e-4) * 2.0, seed * 9.3)) - 0.5) * r * 0.12;

      float effLen = len * (0.48 + 0.72 * strandLenVar) + r * 0.95;
      float along = abs(yy) / max(effLen, 1e-5);
      if (along < 1.0) {
        float lenFade = pow(1.0 - along, 1.12);
        float width = r * clamp(aspect, 0.52, 0.98) * liveWiden * 0.95 * (0.42 + 0.58 * (1.0 - along * 0.72));
        float wx = abs(qr.x + wobble);
        float sideFade = 1.0 - smoothstep(width * 0.44, width, wx);
        float streakMask = mix(0.55, 1.0, smoothstep(0.18, 0.85, fineWarp));
        float bandM = sideFade * lenFade * streakMask;
        if (bandM > runMask) {
          runMask = bandM;
          float weftFreq = 580.0 / max(uLegLen, 0.2);
          float wf = yy * weftFreq + (fineWarp - 0.5) * 0.3;
          float weftWave = 0.5 + 0.5 * cos(wf * PI2);
          runRung = mix(0.28, 0.88, smoothstep(0.22, 0.80, weftWave)) * (0.55 + 0.45 * fineWarp);
          float bEdge = smoothstep(width * 0.68, width * 0.92, wx) * (1.0 - smoothstep(width * 0.92, width * 1.15, wx));
          runBorder = max(runBorder, bEdge * lenFade * 0.26);
        }
      }
    }
  }

  // Evaluate crisp consistent physical-width hole cutout, silky rolled rim, & perimeter micro-fibers from global minSdf
  if (minSdf < 0.04) {
    float aaW = clamp(fwidth(minSdf) * 1.1, 0.00022, 0.0012);
    holeMask = 1.0 - smoothstep(-aaW, aaW, minSdf);
    float rimW = uLegLen * 0.0040;
    rimMask = smoothstep(-aaW, rimW * 0.25, minSdf) * (1.0 - smoothstep(rimW * 0.35, rimW, minSdf));
    innerShadow = smoothstep(-rimW * 0.55, 0.0, minSdf) * (1.0 - smoothstep(0.0, rimW * 0.2, minSdf));
    // Micro stray fibers ONLY right along the true outer rim (never floating inside merged openings!)
    float tf = p.y * (420.0 / max(uLegLen, 0.2));
    float thHash = hash12(vec2(floor(tf), side * 13.7));
    float thLine = (1.0 - smoothstep(0.05, 0.16, abs(fract(tf) - 0.5))) * step(0.78, thHash);
    float edgeBand = smoothstep(-rimW * 0.85, 0.0, minSdf) * (1.0 - smoothstep(0.0, rimW * 0.18, minSdf));
    bridgeThread = thLine * edgeBand;
  }

  // ---------------- surface normal, tangent frame, knit weave & wrinkles ----------------
  vec3 N = normalize(vWorldN);
  if (uIsBack > 0.5) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  // Prevent inverted normal grazing artifacts
  float rawNV = dot(N, V);
  if (rawNV < 0.0) N = normalize(N - V * (rawNV - 0.04));

  vec3 upAxis = vec3(0.0, 1.0, 0.0);
  vec3 T = normalize(cross(upAxis, N) + vec3(1e-5)); // circumferential (weft direction)
  vec3 B = normalize(cross(N, T));                   // longitudinal (wale direction)

  // Sample hardware-mipmapped knit weave map (seamless 360° via dual branch blend!)
  float tilesU = max(8.0, floor(uWeaveTiling + 0.5));
  float tilesV = tilesU * (1.0 / max(circ, 0.05));
  // Subtle UV stretch when pulled (opens the knit!)
  float liveStretch = clamp(vTension, 0.0, 1.4);
  vec4 wSample = sampleCyl(uWeaveMap, dir, u1, u2, tilesU, p.y * tilesV);
  vec2 wN = (wSample.rg * 2.0 - 1.0);
  float yarnH = wSample.b;
  float yarnPhase = wSample.a;

  // Welt band subtle elastic ribbing
  float rib = band * sin(p.y * tilesV * 1.6 * PI2) * 0.35;
  float normBoost = 1.0 + liveStretch * uTensionNormalBoost * 0.6;
  N = normalize(N + (T * wN.x + B * (wN.y + rib)) * uWeaveNormalStr * 0.32 * normBoost);

  // Ankle compression folds (matches reference video 1 foot/ankle closeup!)
  float creaseAO = 0.0;
  if (ankleMask > 0.01) {
    vec4 wr = sampleCyl(uWrinkleMap, dir, u1, u2, 2.0, p.y * 14.0);
    vec2 wrN = (wr.rg * 2.0 - 1.0) * ankleMask * (1.0 - clamp(liveStretch * 1.5, 0.0, 1.0));
    N = normalize(N + (T * wrN.x * 0.35 + B * wrN.y * 0.85) * 0.38);
    creaseAO = max(creaseAO, wr.a * ankleMask * (1.0 - clamp(liveStretch, 0.0, 1.0)));
  }

  // Dynamic radiating tension folds tightly localized to the pulled cone edges & press dent
  if (uWrinkleStrength > 0.0) {
    if (uPullActive > 0.01 && (vTension > 0.025 || vLift > 0.015)) {
      vec3 dp = p - uPullCenter;
      float dR = length(dp) / max(uLegLen * 0.095, 0.015);
      float zone = smoothstep(0.12, 0.55, dR) * (1.0 - smoothstep(0.95, 1.65, dR));
      float angP = atan(dp.y, dot(dp.xz, vec2(-dir.y, dir.x)));
      float fold = sin(angP * 13.0 + vnoise(vec2(angP * 4.0, dR * 3.0)) * 3.0);
      float liftGate = smoothstep(0.01, 0.14, vLift + vTension * 0.5);
      float str = clamp((vTension * 0.75 + vLift * 0.45) * zone * liftGate * uWrinkleStrength * 0.04, 0.0, 0.38);
      N = normalize(N + (T * cos(angP) - B * sin(angP)) * fold * str);
      creaseAO = max(creaseAO, (0.5 - 0.5 * fold) * str * 0.85);
    }
    if (uPressDepth > 1e-6) {
      vec3 dp = p - uPressCenter;
      float rr = length(dp) / max(uPressRadius, 1e-4);
      float ring = smoothstep(0.35, 0.85, rr) * (1.0 - smoothstep(1.3, 2.5, rr));
      float a2 = atan(dp.y, dot(dp.xz, vec2(-dir.y, dir.x)));
      float w = sin(a2 * 10.0 + vnoise(vec2(a2 * 3.5, 1.3)) * 3.8);
      float str = ring * uWrinkleStrength * 0.045 * clamp(uPressDepth / (uPressRadius * 0.45), 0.0, 1.0);
      N = normalize(N + (T * cos(a2) - B * sin(a2)) * w * str);
      creaseAO = max(creaseAO, (0.5 - 0.5 * w) * str * 0.8);
    }
  }

  // Slight raised rolled-edge normal on tear rims
  if (rimMask > 0.01) {
    N = normalize(N + (T * rimGrad.x + B * rimGrad.y) * rimMask * 0.42);
  }

  float nv = max(dot(N, V), 0.035);

  // ---------------- Beer-Lambert sheer optical coverage ----------------
  float totalStretch = clamp(vStretch * uStretchFade + liveStretch * 0.78 + vLift * 0.22 + vPress * 0.14, 0.0, 0.90);
  float base = uDenier * (1.0 - totalStretch * 0.68);

  // Weave micro-contrast & pore opening under high pull stretch (v2_pull1.png!)
  float poreOpen = clamp(liveStretch * 0.62 + vLift * 0.42, 0.0, 0.78);
  float knitMod = mix(1.0 - uWeaveContrast * 2.5, 1.0 + uWeaveContrast * 2.2, yarnH);
  float openMesh = smoothstep(poreOpen * 0.52, poreOpen * 0.52 + 0.46, yarnH);
  base *= mix(knitMod, openMesh * 1.15, clamp(poreOpen * 1.3, 0.0, 0.88));

  // Foot, toe, panty brief, ankle crease bunching, & welt cuff thickening
  base = mix(base, max(base, 0.62), footMask * uReinforce * 0.45);
  base = mix(base, max(base, 0.84), toeMask * uReinforce * 0.82);
  base = mix(base, max(base, 0.70), pantyMask);
  base = mix(base, uBandOpacity, band * 0.88);
  base = mix(base, min(0.97, uBandOpacity + 0.08), topEdgeLine);
  base = clamp(base + creaseAO * 0.16, 0.0, 0.985);

  // Apply tear runs (warm-sheer short vertical fiber streaks + micro-weft) & live pre-rupture snag bars
  float ladderFactor = mix(0.14, 0.42, runRung);
  base = mix(base, base * ladderFactor, clamp(runMask * 1.15, 0.0, 1.0) * (1.0 - band));
  float snagFactor = mix(0.16, 0.88, snagRung);
  base = mix(base, base * snagFactor, snagMask * (1.0 - band));
  base = clamp(base + runBorder * 0.05 + rimMask * 0.16, 0.0, 0.99);

  // Grazing-angle optical thickness (signature sheer stocking 3D contour!)
  float pathLen = 1.0 / pow(nv, uFresnelPower);
  float alpha = 1.0 - pow(1.0 - clamp(base, 0.0, 0.985), pathLen);

  // Mid-air pulled cloth is delicate & translucent when viewed face-on, crisp at fold edges
  if (vLift > 0.015) {
    float airThin = mix(0.50, 0.96, pow(1.0 - nv, 1.35));
    alpha *= mix(1.0, airThin, clamp(vLift * 3.0, 0.0, 0.88));
  }

  // Frost boundary rim (crisp dense silhouette contour, matches reference Frost Boundary)
  float boundary = pow(clamp(1.0 - nv / 0.26, 0.0, 1.0), 1.85) * uFrostBoundary;
  alpha = clamp(alpha + boundary * 0.26 * (1.0 - holeMask), 0.0, 0.988);

  // Cut out holes, keeping stray bridging threads and subtle lip contact shadow
  float holeCut = 1.0 - holeMask * (1.0 - bridgeThread * 0.72);
  alpha *= holeCut;
  alpha = max(alpha, innerShadow * 0.08 * (1.0 - holeMask * 0.5));
  alpha = max(alpha, bridgeThread * 0.58 * holeMask);

  // ---------------- studio lighting & velvety frost haze ----------------
  vec3 L1 = normalize(uKeyDir);
  vec3 L2 = normalize(uFillDir);
  vec3 L3 = normalize(uRimDir);

  float wrap = 0.55;
  float d1 = clamp((dot(N, L1) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float d2 = clamp((dot(N, L2) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float d3 = smoothstep(0.05, 0.85, dot(N, L3));
  vec3 amb = mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5);
  vec3 lightDiff = amb + uKeyColor * d1 + uFillColor * d2 + uRimColor * d3 * 0.22;

  // Base yarn albedo (darkens slightly in bunched tear rims / crease troughs; lightens under stretch)
  vec3 fabric = uColor;
  fabric = mix(fabric, vec3(0.92), clamp(totalStretch * uStretchLighten, 0.0, 0.65));
  fabric *= (1.0 - rimMask * 0.16 - creaseAO * 0.20 - innerShadow * 0.20);
  vec3 col = fabric * lightDiff;

  // Frost / matte velvety haze layer (clears where stretched -> skin pops cleanly!)
  float frostBase = mix(uFrostBody, uFrostFoot, footMask);
  float stretchClear = clamp(liveStretch * 1.45 + vStretch * 0.38 + runMask * 0.85, 0.0, 1.0) * uFrostClearAtStretch;
  float frostCov = frostBase * (1.0 - stretchClear) * (1.0 - band * 0.55);
  // Silky retro-scatter concentrated across mid-angles (peaks gently on front/mid contour, stays deep at outer rim!)
  float frostAng = mix(0.32, 0.85, pow(1.0 - nv, mix(2.2, 1.25, uFrostSmoothness))) * smoothstep(0.02, 0.24, nv);
  float frostAmt = clamp(frostCov * frostAng * (0.72 + 0.28 * yarnH), 0.0, 0.78);
  col = mix(col, uFrostColor * (amb * 0.85 + uKeyColor * (0.28 + 0.55 * d1) + uFillColor * d2 * 0.45), frostAmt);
  // Subtle crisp micro-weave contrast across knit loops
  col *= (1.0 - uWeaveContrast * 1.4 + yarnH * uWeaveContrast * 2.8);

  // ---------------- anisotropic silk specular, pearl edge, & directional rim backlight ----------------
  vec3 spec = vec3(0.0);
  float bandMatte = 1.0 - band * 0.68; // elastic welt cuff is matte fabric, not shiny

  // Key & fill anisotropic nylon sheen (Kajiya-Kay along weft + soft Blinn lobe)
  for (int k = 0; k < 2; k++) {
    vec3 L = k == 0 ? L1 : L2;
    vec3 Lc = k == 0 ? uKeyColor : uFillColor;
    vec3 H = normalize(L + V);
    float nl = smoothstep(-0.1, 0.38, dot(N, L));
    float th = dot(T, H);
    float sinTH = sqrt(max(1.0 - th * th, 0.0));
    float kk = pow(sinTH, uGloss) * 0.68;
    float bl = pow(max(dot(N, H), 0.0), uGloss * 0.45) * 0.32;
    spec += Lc * (kk + bl) * nl * uSpecular * bandMatte * (0.78 + 0.42 * yarnH);
  }

  // Dedicated Rim / Backlight scatter — STRICTLY directional to the backlit contour sliver!
  float rimFresnel = pow(1.0 - nv, 3.8);
  float rimAlign = smoothstep(0.08, 0.78, dot(N, L3));
  spec += uRimColor * rimFresnel * rimAlign * 0.68 * bandMatte * (0.72 + 0.42 * yarnH);

  // Subtle Pearl sheen & Pull-fold edge highlight (tinted softly so dark stockings stay velvety!)
  float pearlEdge = pow(1.0 - nv, mix(4.6, 2.2, uPearlEdgePower)) * uPearlEdgeStrength * (0.25 + 0.75 * d1);
  float pearlPull = smoothstep(0.02, 0.14, vLift) * pow(1.0 - nv, 2.0) * uPearlPullEdge * 42.0;
  float grain = hash12(floor(wc * uPearlGrainScale) + 3.1);
  float pearlGrain = (0.75 + 0.5 * grain) * (0.6 + 0.4 * yarnPhase);
  vec3 pearlTint = uSheenColor * (amb * 0.35 + uKeyColor * (0.22 + 0.62 * d1));
  spec += pearlTint * (pearlEdge + pearlPull + uPearlStrength * 0.12 * pow(1.0 - nv, 2.2) * d1) * pearlGrain * bandMatte;

  // ---------------- LOD-locked pinpoint micro-glints (珠光闪点!) ----------------
  if (uPearlGlintStrength > 0.001 && uPearlGlintDensity > 0.001) {
    float gTiles = max(8.0, floor(uPearlGrainScale * 0.04) * 8.0);
    vec2 gUV = vec2(u1 * gTiles, p.y * gTiles / max(circ, 0.05));
    vec2 gUV2 = vec2(u2 * gTiles, gUV.y);
    float fw = mix(length(fwidth(gUV2)), length(fwidth(gUV)), smoothstep(-0.12, 0.12, dir.x));
    float lod = max(0.0, log2(max(fw * 2.1, 1e-4)));
    float lod0 = floor(lod);
    float lodF = fract(lod);
    float s0 = pow(0.5, lod0);
    float s1 = s0 * 0.5;

    // Glints concentrate delicately toward curved grazing edges (matches white_closeup & tear_closeup!)
    float dens = clamp(uPearlGlintDensity * (0.42 + 1.55 * pow(1.0 - nv, 1.7)), 0.0, 0.52);
    vec2 uvUse = dir.x >= 0.0 ? gUV : gUV2;
    float gl0 = evalGlintOctave(uvUse * s0, N, T, B, V, L1, L3, dens);
    float gl1 = evalGlintOctave(uvUse * s1, N, T, B, V, L1, L3, dens);
    float glint = mix(gl0, gl1, lodF) * (0.38 + 0.62 * yarnH);

    vec3 glintCol = mix(uKeyColor + vec3(0.55), uRimColor + vec3(0.55), rimFresnel * rimAlign * 0.6);
    spec += glintCol * glint * uPearlGlintStrength * 4.2 * bandMatte;
  }

  // Mask specular cleanly out of open torn holes
  spec *= holeCut;
  spec *= (1.0 - innerShadow * 0.8);

  // ---------------- optical compositing ----------------
  float specLum = clamp(max(spec.r, max(spec.g, spec.b)), 0.0, 1.0);
  float outA = clamp(alpha + specLum * (1.0 - alpha) * 0.90, 0.0, 1.0);
  vec3 outC = (col * alpha + spec) / max(outA, 1e-4);

  if (outA < 0.003) discard;
  gl_FragColor = vec4(outC, outA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
