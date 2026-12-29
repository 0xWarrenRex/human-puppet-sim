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

export const MAX_CUTS = 12;
export const cutPars = /* glsl */ `
uniform int uCutCount;
uniform vec4 uCuts[${MAX_CUTS}]; // lower edge, upper edge, side, recoil progress
// Positive on intact cloth. A negative value is an empty ring, even on the back pass.
float cutDistance(float y, float side, float angle, float legLen, out float direction) {
  float nearest = 2.0;
  direction = 0.0;
  for (int i = 0; i < ${MAX_CUTS}; i++) {
    if (i >= uCutCount) break;
    vec4 cut = uCuts[i];
    if (side * cut.z < 0.0) continue;
    float signY = y > (cut.x + cut.y) * 0.5 ? 1.0 : -1.0;
    float d = max(cut.x-y, y-cut.y) / legLen;
    float a = angle + signY * 1.7 + cut.x / legLen;
    d += (0.005*sin(2.0*a) + 0.002*sin(5.0*a) + 0.0006*sin(13.0*a)) * cut.w;
    if (d < nearest) {
      nearest = d;
      direction = signY;
    }
  }
  return nearest;
}
`;

export const MAX_HOLES = 48;
export const HOLE_TEXELS = 4; // 4 RGBA float texels per tear site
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
${cutPars}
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
uniform float uKneeWrinkle;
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

// Pearl sheen & pinpoint micro-glints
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

// Frost / matte velvety haze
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
uniform float uKneeY;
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
uniform sampler2D uWetMap, uDyeMap;
uniform float uSatin, uDye, uFray;
uniform float uWet, uWetMinY;
uniform int   uHoleCount;
uniform float uTime;

// Pattern, cuff, seam, gradient & cut style uniforms (powers 100+ hosiery catalog)
uniform float uPatternType;     // 0=plain, 1=fishnet, 2=hexnet, 3=polka, 4=ribbed, 5=h-stripe, 6=argyle, 7=chevron, 8=heart, 9=floral-lace, 10=stars, 11=houndstooth, 12=cable-knit, 13=rhinestone, 14=gothic-cross, 15=spiral-ribbon
uniform float uPatternScale;    // pattern repeat density around leg circumference
uniform float uPatternStrength; // intensity / line thickness
uniform vec3  uPatternColor;    // accent yarn / jacquard color
uniform float uCuffType;        // 0=plain-welt, 1=scalloped-lace, 2=jk-stripes, 3=bow-trim, 4=faux-garter, 5=faux-thighhigh
uniform vec3  uBandColor;       // contrasting cuff / stripe / garter accent color
uniform float uStyleLineY;      // transition height for faux thigh-high / faux garter
uniform float uSeamType;        // 0=none, 1=back-seam, 2=cuban-heel+seam, 3=dotted-seam, 4=side-stripe
uniform vec3  uSeamColor;       // seam accent color
uniform float uGradient;        // 0..1 vertical ombré gradient blend
uniform vec3  uColorTop;        // upper leg gradient color
uniform float uIridescent;      // 0..1 thin-film holographic / metallic pearl shift
uniform float uCutStyle;        // 0=closed-toe, 1=open-toe, 2=stirrup/footless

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

// Signed distance for a crisp heart motif in [-1, 1]^2
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}

// Signed distance to a hexagonal grid edge (returns distance from hexagon border)
float hexEdgeDist(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 h = s * 0.5;
  vec2 a = mod(p, s) - h;
  vec2 b = mod(p - h, s) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(gv);
  return 0.5 - max(dot(q, normalize(s)), q.x);
}

// 4-point sparkle star SDF
float sdStar4(vec2 p, float r) {
  p = abs(p);
  float d = (p.x + p.y) * 0.7071;
  float crossD = min(max(p.x * 2.6 + p.y * 0.55, p.y * 2.6 + p.x * 0.55), d * 1.45);
  return crossD - r;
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

// A course is a horizontal loop row. Broken rows collect at the upper
// and lower lips, with a few taut filaments surviving between the sides.
// q is measured in radii of the nearest opening, including satellites.
float looseCourses(vec2 q, float radius, float seed, float pixel, float pull) {
  float pole = sign(q.y);
  float size = radius / uLegLen;
  float fine = smoothstep(0.002,0.013,size);
  float strength = (1.0-smoothstep(0.052,0.078,size)) * (1.0-smoothstep(0.5,1.55,pull));
  float line = 0.0;
  if (abs(q.y)<0.17 || strength<=0.0) return 0.0;
  for (int k=0; k<6; k++) {
    float n = float(k);
    vec3 rnd = hash32(vec2(seed+pole*23.5,n+0.73));
    // Vary the angle and spacing of the bunched strands at each lip.
    float y = 0.969 - (0.034+0.043*rnd.x)*n - 0.059*rnd.y;
    float slope = (rnd.y-0.5)*0.47;
    float bow = (rnd.z-0.5)*0.054*(1.0-q.x*q.x);
    float d = abs(abs(q.y)-y-slope*q.x-bow)*size;
    float width = (0.000062+0.000093*rnd.z)*max(0.5,1.0-0.28*pull);
    float aa = max(0.000025,pixel*0.62);
    float opacity = (1.0-smoothstep(max(0.0,width-aa),width+aa,d))*(0.67+0.33*rnd.y);
    float keep = 1.0-smoothstep(1.0+4.0*fine,2.0+4.0*fine,n);
    if (k>1) keep *= smoothstep(0.18,0.51,rnd.x);
    keep *= mix(0.35,1.0,smoothstep(0.004,0.018,size));
    line = max(line,opacity*min(1.0,width/aa)*keep);
  }
  return line*strength;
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

  // ---------------- seamless cylindrical coordinates (needed early for scalloped lace & foot cuts) ----------------
  vec2 axis = legAxis(p.y, side);
  vec2 rel = p.xz - axis;
  float rLen = max(length(rel), 1e-4);
  vec2 dir = rel / rLen;
  float ang = atan(dir.y, dir.x);
  float cutDirection;
  float lip = cutDistance(p.y, side, ang, uLegLen, cutDirection);
  if (lip < 0.0) discard;
  // Gather yarn behind each moving lip. No bridge threads survive a full snap.
  float roll = exp(-lip * 185.0);
  float gather = exp(-lip * 45.0);
  float yarnY = p.y - cutDirection * uLegLen * 0.012 * gather;
  float u1 = ang / PI2;
  float u2 = fract(atan(-dir.y, -dir.x) / PI2 + 0.5);
  float circ = PI2 * uRefRadius;
  // Physical arc-length coordinates (in bind units)
  vec2 wc = vec2(ang * uRefRadius, yarnY);

  // ---------------- length cut, scalloped lace top, & foot/toe cut styles ----------------
  float effectiveCutY = uCutY;
  float isLaceCuff = step(0.5, uCuffType) * step(uCuffType, 1.5);
  if (uBand > 0.5 && isLaceCuff > 0.5) {
    // Delicate French scalloped lace upper border (20 fine picot scallops)
    float petal = pow(abs(sin(ang * 10.0)), 0.65);
    effectiveCutY -= (1.0 - petal) * uBandWidth * 0.14;
  }
  if (p.y > effectiveCutY) discard;

  // Open-toe (1) or Stirrup/Footless (2) lower cuts
  float lowerHem = 0.0;
  if (uCutStyle > 0.5 && uCutStyle < 1.5) {
    // Peep-toe curved oval cutout right over the toes (snug across the instep!)
    float toeArchY = uToeY * (0.48 + 0.34 * smoothstep(uRefRadius * 0.35, uRefRadius * 1.15, rel.y));
    float toeSide = abs(rel.x) / max(uRefRadius * 1.15, 0.01);
    float toeCurve = toeArchY - toeSide * toeSide * uToeY * 0.38;
    if (p.y < toeCurve && rel.y > uRefRadius * 0.18) discard;
    if (rel.y > uRefRadius * 0.05) {
      lowerHem = (1.0 - smoothstep(0.0, max(uLegLen * 0.012, 0.003), abs(p.y - toeCurve))) * step(toeCurve - 0.002, p.y);
    }
  } else if (uCutStyle >= 1.5) {
    // Stirrup / footless: terminate cleanly around ankle/instep with neat ankle cuff
    float stirrupCut = uFootY * 0.94 - (0.5 - 0.5 * dir.y) * uLegLen * 0.025;
    if (p.y < stirrupCut) discard;
    lowerHem = 1.0 - smoothstep(0.0, max(uLegLen * 0.018, 0.004), p.y - stirrupCut);
  }

  float distTop = effectiveCutY - p.y;
  // For scalloped lace cuff, keep bottom edge level against uCutY so lace joins smoothly into sheer leg!
  float bandDist = isLaceCuff > 0.5 ? (uCutY - p.y) : distTop;
  float band = uBand * (1.0 - smoothstep(uBandWidth * 0.92, uBandWidth, bandDist));
  float topEdgeLine = uBand * (1.0 - smoothstep(0.0, max(uBandWidth * 0.07, 0.0012), distTop));

  // ---------------- anatomical masks ----------------
  float footMask = 1.0 - smoothstep(uFootY * 0.55, uFootY * 1.08, p.y);
  float toeMask = 1.0 - smoothstep(uToeY * 0.55, uToeY * 1.15, p.y);
  float pantyMask = uPanty * smoothstep(uCrotchY - uLegLen * 0.05, uCrotchY + uLegLen * 0.015, p.y);
  // Natural ankle bend zone (front & inner/outer sides just above the foot)
  float ankleBand = exp(-pow((p.y - uFootY * 1.02) / max(uLegLen * 0.045, 0.01), 2.0));
  float ankleFront = smoothstep(-0.25, 0.55, vBindN.z) * 0.8 + 0.2;
  float ankleMask = ankleBand * ankleFront * uAnkleWrinkle;

  // ---------------- tears: taut elastic SDF + live pull-widening + progressive snag ladders ----------------
  float minSdf = uLegLen;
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
  vec4 opening = vec4(0.0);
  float lipFiber = 0.0;
  float ladder = 0.0;

  // Local live cloth tension widens existing holes dynamically as nearby fabric is pulled!
  float pixelY = max(fwidth(p.y) / uLegLen, 1e-6);
  float pixelX = length(fwidth(dir)) * uRefRadius / uLegLen;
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
      // Opening radius includes the solver’s initial overshoot.
      float expand = max(0.04, (openAmt - 0.45) / 0.55);
      float rr = r * expand * liveWiden;

      // Under circumferential hoop tension, torn nylon pulls into CLEAN, SMOOTH, TAUT ovals/almonds!
      vec2 uq = qr / max(rr, 1e-5);
      float taper = (r1.x - 0.5) * 0.44;  // gentle natural almond/pear taper
      float bend = (r1.y - 0.5) * 0.24;   // very subtle curve
      vec2 qw = vec2(
        (uq.x + bend * uq.y * uq.y) * (1.0 + clamp(taper * uq.y, -0.22, 0.26)),
        uq.y
      );

      float rx = aspect * 0.92;
      float ry = clamp(0.84 / sqrt(rx), 0.78, 1.25);
      vec2 qn = qw / vec2(rx, ry);
      vec4 local = vec4(qn, rr*ry, seed);

      // Gentle smooth organic contour variation (NO lumpy polygons!)
      float nWarp = (fbm2(qn * 1.25 + seed * 13.7) - 0.5) * 0.15;
      // Slight scalloping where individual courses retract at different lengths.
      float tooth = vnoise(qn * vec2(6.0, 10.0) + seed) - 0.5;
      float stitch = vnoise(q / uLegLen * vec2(360.0,650.0)+seed)-0.5;
      stitch *= 1.0-smoothstep(0.5,1.5,pixelY*650.0);
      float e = length(qn) + nWarp + tooth * 0.046 + stitch*0.034;
      float sdf = (e - 1.0) * rr * sqrt(rx * ry);

      // Truly varied companion holes around the main taut oval (staggered elastic pop-open via satOpen!)
      float dirSign = r2.x > 0.5 ? 1.0 : -1.0;

      if (satMode >= 0.5 && satOpen > 0.04) {
        float sPop = smoothstep(0.04, 0.95, satOpen) * liveWiden;
        if (satMode < 1.5) {
          // Mode 1: Single asymmetric taut companion oval (randomly above OR below, varied gap & size)
          float dist1 = ry * (1.37 + 0.12 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.55, dirSign * rr * dist1);
          float s1x = rr * (0.26 + 0.26 * r3.y) * sPop;
          float s1y = rr * (0.13 + 0.14 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          q1.y += 0.21 * q1.x * q1.x;
          float sdf1 = (length(q1) + (vnoise(q1 * 1.6 + seed * 19.1) - 0.5) * 0.14 - 1.0) * sqrt(s1x * s1y);
          if (sdf1 < sdf) local = vec4((qr-off1)/max(vec2(s1x,s1y),vec2(1e-5)),s1y,seed+3.1);
          sdf = min(sdf, sdf1);
        } else if (satMode < 2.5) {
          // Mode 2: Two varied companion micro-holes (either split top & bottom OR staggered pair)
          float splitPoles = step(0.45, r2.y);
          float dist1 = ry * (1.34 + 0.12 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.48, dirSign * rr * dist1);
          float s1x = rr * (0.24 + 0.22 * r3.y) * sPop;
          float s1y = rr * (0.115 + 0.125 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          q1.y += 0.21 * q1.x * q1.x;
          float sdf1 = (length(q1) + (vnoise(q1 * 1.8 + seed * 11.3) - 0.5) * 0.12 - 1.0) * sqrt(s1x * s1y);

          float d2Sign = splitPoles > 0.5 ? -dirSign : dirSign;
          float dist2 = splitPoles > 0.5 ? ry * (1.18 + 0.32 * r1.z) : ry * (1.58 + 0.28 * r1.z);
          vec2 off2 = vec2((r1.y - 0.5) * rr * 0.52, d2Sign * rr * dist2);
          float sPop2 = smoothstep(0.25, 1.0, satOpen) * liveWiden;
          float s2x = rr * (0.14 + 0.16 * r2.z) * max(sPop2, 0.01);
          float s2y = rr * (0.11 + 0.16 * r1.x) * max(sPop2, 0.01);
          vec2 q2 = (qr - off2) / max(vec2(s2x, s2y), vec2(1e-5));
          float sdf2 = (length(q2) - 1.0) * sqrt(s2x * s2y);
          if (sdf1 < sdf) local = vec4((qr-off1)/max(vec2(s1x,s1y),vec2(1e-5)),s1y,seed+3.1);
          if (sPop2>0.05 && sdf2<min(sdf,sdf1)) local = vec4(q2,s2y,seed+9.6);
          sdf = min(sdf, min(sdf1, sPop2 > 0.05 ? sdf2 : 1.0));
        } else {
          // Mode 3: Vertical figure-8 / double-rupture along the same wale (smoothly fused taut peanut!)
          float dist1 = ry * (0.82 + 0.28 * r2.z);
          vec2 off1 = vec2((r3.x - 0.5) * rr * 0.34, dirSign * rr * dist1);
          float s1x = rr * (0.42 + 0.22 * r3.y) * sPop;
          float s1y = rr * (0.50 + 0.30 * r3.z) * sPop;
          vec2 q1 = (qr - off1) / max(vec2(s1x, s1y), vec2(1e-5));
          q1.y += 0.21 * q1.x * q1.x;
          float sdf1 = (length(q1) + (vnoise(q1 * 1.4 + seed * 23.7) - 0.5) * 0.14 - 1.0) * sqrt(s1x * s1y);
          if (sdf1 < sdf) local = vec4((qr-off1)/max(vec2(s1x,s1y),vec2(1e-5)),s1y,seed+3.1);
          sdf = smin(sdf, sdf1, rr * 0.22);
        }
      }

      float prevMin = minSdf;
      minSdf = smin(minSdf, sdf, max(rr * 0.09, uLegLen * 0.0004));
      if (sdf < prevMin) {
        opening = local;
        rimGrad = normalize(vec2(-local.x*ct-local.y*st,local.y*ct-local.x*st)+vec2(1e-5));
      }
    } else if (openAmt > 0.02) {
      // Stage 1: Progressive live snag / unraveling horizontal ladder
      float snagProg = clamp(openAmt / 0.45, 0.0, 1.0);
      // Snags follow the knit column, independent of the rotated opening.
      float reach = (q.y > 0.0 ? runUp : runDown) + r * (0.2 + 0.94 * snagProg);
      float along = abs(q.y) / max(reach, 1e-5);
      float row = q.y / uLegLen * 116.0 + 0.16 * sin(31.0 * q.y / uLegLen + seed);
      float shift = (vnoise(vec2(row * 0.22, seed)) - 0.5) * 0.19;
      float x = q.x / r + shift;
      float width = (0.19 + 0.23 * snagProg) * (1.0 - 0.53 * min(along, 1.0));
      float sm = (1.0 - smoothstep(width * 0.31, width, abs(x))) *
                 (1.0 - smoothstep(0.62, 1.0, along)) * snagProg;
      if (sm > snagMask) {
        snagMask = sm;
        float wave = cos((row + x * (r1.x - 0.5) * 0.55 + x*x * 0.52) * PI2);
        float slit = smoothstep(0.18, 0.93, wave) * (0.77 + 0.23 * vnoise(vec2(row, seed)));
        snagRung = mix(slit, 0.30, smoothstep(0.18, 0.58, pixelY * 116.0));
      }
    }

    if (openAmt > 0.45) {
      float len = q.y >= 0.0 ? runUp : runDown;
      float along = abs(q.y) / max(len + r * 0.78, 1e-5);
      if (along >= 1.0) continue;
      vec4 links = fetchHole(i * HOLE_TEXELS + 3);
      vec2 link = q.y > 0.0 ? links.xy : links.zw;
      float drift = link.y * cRad * clamp(abs(q.y) / max(link.x, 1e-5), 0.0, 1.0);
      float joined = step(1e-5, link.x);
      float wobble = (vnoise(vec2(q.y / r * 1.6, seed)) - 0.5) * 0.09 * r;
      float x = q.x - drift + wobble;
      float lenFade = 1.0 - smoothstep(mix(0.23, 0.74, joined), 1.0, along);
      float width = r * clamp(aspect, 0.62, 1.0) * liveWiden *
                    (0.88 - mix(0.66, 0.20, joined) * along);
      float edge = abs(x) / max(width, 1e-5);
      float wale = x/uLegLen*590.0;
      float strand = vnoise(vec2(wale*0.73, seed));
      float fray = (strand - 0.5) * 0.20;
      float fade = 1.0 - smoothstep(0.69, 1.08, edge + fray);
      float damage = vnoise(vec2(wale*0.24,q.y/r*1.4)+seed);
      float strip = lenFade*fade*(0.21+0.43*strand+0.36*damage);
      if (strip > runMask) {
        runMask = strip;
        // Open mesh where loops have slipped. Keep some longitudinal
        // strands and let the remaining transverse rows bunch at the sides.
        float row = q.y/uLegLen*710.0 + x*x/(r*uLegLen)*17.0
                  + 0.15*strand + 0.39*vnoise(vec2(q.y/uLegLen*178.0,seed)) + 0.37*damage;
        float rows = smoothstep(0.20,0.95,cos(PI2*row));
        float ribs = smoothstep(0.25,0.97,cos(PI2*(wale+0.18*strand+0.17*damage)));
        rows = mix(rows,0.29,smoothstep(0.24,0.6,pixelY*710.0));
        ribs = mix(ribs,0.31,smoothstep(0.24,0.6,pixelX*590.0));
        runRung = mix(rows,ribs,0.16+0.66*damage);
        ladder = strip*(0.06+0.94*runRung)*(0.37+0.63*strand);
      }
      float bundle = 1.0 - smoothstep(0.0, 0.15, abs(edge - 0.94 + fray * 0.28));
      runBorder = max(runBorder, bundle * lenFade * (0.56 + 0.44 * strand));
    }
  }

  // The union clips the fibers as well as the opening. A full cut has
  // already discarded its gap before any thread shading is evaluated.
  float aaW = clamp(fwidth(minSdf)*0.65,uLegLen*0.00007,uLegLen*0.0018);
  if (minSdf < 0.012*uLegLen) {
    holeMask = 1.0-smoothstep(-aaW,aaW,minSdf);
    float noise = vnoise(wc/uLegLen*vec2(660.0,950.0));
    float rimW = uLegLen*(0.00055+0.00068*noise);
    rimMask = smoothstep(-aaW,rimW*0.18,minSdf)*(1.0-smoothstep(rimW*0.20,rimW+aaW,minSdf));
    innerShadow = holeMask*exp(min(0.0,minSdf)/(uLegLen*0.0019))*(1.0-smoothstep(0.01,0.14,vLift));
    lipFiber = 1.0-smoothstep(0.0,0.00027*uLegLen+aaW,abs(minSdf-rimW*0.19));
    lipFiber *= (0.15+0.90*noise)*min(1.0,0.00030*uLegLen/aaW);
    if (holeMask>0.0 && uFray>0.0 && opening.z>0.0) {
      float pixel = max(pixelY,0.27*pixelX);
      float fibers = looseCourses(opening.xy,opening.z,opening.w,pixel,vTension+vLift);
      float row = p.y/uLegLen*680.0 + 0.09*sin(PI2*u1*83.0);
      float tip = 1.0-smoothstep(0.02,0.18+min(0.28,pixel*340.0),abs(fract(row)-0.5));
      float lengthScale = hash12(vec2(floor(row),side+sign(opening.x)*8.2));
      tip *= smoothstep(0.48,0.95,lengthScale)*smoothstep(-0.0018*uLegLen*max(lengthScale,0.01),0.0,minSdf);
      tip *= 1.0-smoothstep(0.35,0.85,pixel*680.0);
      bridgeThread = clamp(max(fibers,tip)*uFray,0.0,1.0);
    }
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

  vec3 smoothN = N;
  // Sample hardware-mipmapped knit weave map (seamless 360° via dual branch blend!)
  float tilesU = max(8.0, floor(uWeaveTiling + 0.5));
  float tilesV = tilesU * (0.92 / max(circ, 0.05));
  // Subtle UV stretch when pulled (opens the knit!)
  float liveStretch = clamp(vTension, 0.0, 1.4);
  // A small, continuous bend in the needle columns around a damaged wale.
  // Sample both angular branches at the same offset for a seamless join.
  float curl = (0.16*rimGrad.x*exp(-abs(minSdf)/uLegLen*120.0)
             + 0.05*sin(yarnY/uLegLen*142.0)*runMask)/tilesU;
  vec4 wSample = sampleCyl(uWeaveMap, dir, u1+curl, u2+curl, tilesU, yarnY * tilesV);
  vec2 wN = (wSample.rg * 2.0 - 1.0);
  float yarnH = wSample.b;
  float yarnPhase = wSample.a;

  // Welt band subtle elastic ribbing
  float rib = band * sin(p.y * tilesV * 1.6 * PI2) * 0.35;
  float normBoost = 1.0 + liveStretch * uTensionNormalBoost * 0.3;
  N = normalize(N + (T * wN.x + B * (wN.y + rib)) * uWeaveNormalStr * 0.30 * normBoost / (1.0 + 1.5 * vLift));

  // Ankle compression folds
  float creaseAO = 0.0;
  if (ankleMask > 0.01) {
    vec4 wr = sampleCyl(uWrinkleMap, dir, u1, u2, 2.0, p.y * 14.0);
    vec2 wrN = (wr.rg * 2.0 - 1.0) * ankleMask * (1.0 - clamp(liveStretch * 1.5, 0.0, 1.0));
    N = normalize(N + (T * wrN.x * 0.35 + B * wrN.y * 0.85) * 0.38);
    creaseAO = max(creaseAO, wr.a * ankleMask * (1.0 - clamp(liveStretch, 0.0, 1.0)));
  }

  // Three irregular, shallow folds confined to the back of the joint.
  // Use the bind direction rather than the view or a repeating cylinder wave.
  float knee = (p.y - uKneeY) / uLegLen;
  float backKnee = smoothstep(0.08, 0.84, -dir.y);
  float relaxed = 1.0 - smoothstep(0.015, 0.34, liveStretch + vLift);
  if (uKneeWrinkle > 0.0 && abs(knee) < 0.05 && backKnee > 0.0 && relaxed > 0.0) {
    float across = dir.x * side;
    float y = knee + 0.007 * across * across + 0.002 * across;
    vec3 d = vec3(y + 0.014 - 0.003 * across, y, y - 0.010 - 0.004 * across)
           / vec3(0.0036, 0.0044, 0.0029);
    vec3 weight = vec3(0.46 - 0.22 * across, 1.0, 0.38 + 0.26 * across);
    vec3 profile = exp(-d * d) * weight;
    float strength = backKnee * relaxed * uKneeWrinkle;
    float slope = dot(d, profile) * 0.23 * strength;
    N = normalize(N + B * slope);
    creaseAO = max(creaseAO, dot(profile, vec3(0.18)) * strength);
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
      float str = clamp((vTension * 0.75 + vLift * 0.45) * zone * liftGate * uWrinkleStrength * 0.018, 0.0, 0.38);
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

  if (lip < 0.06) {
    float ridge = sin(lip * 490.0) * gather;
    N = normalize(N + B * cutDirection * (ridge * 0.18 - roll * 0.29));
    creaseAO = max(creaseAO, 0.32 * roll + 0.13 * abs(ridge));
  }

  // Slight raised rolled-edge normal on tear rims
  if (rimMask > 0.01) {
    N = normalize(N + (T * rimGrad.x + B * rimGrad.y) * rimMask * 0.25);
  }

  // ---------------- procedural hosiery patterns, cuffs, seams, faux garters & crystals ----------------
  float patAlpha = 1.0;        // multiplier for openwork patterns (fishnet / hexnet / floral openwork)
  float patBoost = 0.0;        // opaque jacquard density addition (dots / stripes / argyle / lace motifs)
  float patColorMix = 0.0;     // blend weight toward uPatternColor
  float patCrystal = 0.0;      // bright faceted rhinestone / glitter sparkle boost
  vec2  patNormal = vec2(0.0); // sculpted yarn normal perturbation (ribbed / cable knit / fishnet)
  float fauxUpperSheer = 0.0;  // 1.0 in sheer upper region of faux thigh-high / faux garter
  float cuffColorMix = 0.0;    // accent color blend on JK stripes / bows / garter straps
  float seamMask = 0.0;        // vintage back-seam / Cuban heel / side stripe mask

  // Seamless integer-wrapped cylindrical pattern UV (1:1 aspect ratio around leg, branch-cut-free fwidth!)
  float pTilesU = max(4.0, floor(uPatternScale + 0.5));
  float pU = (ang / PI2 + 0.5) * pTilesU;
  float pV = (yarnY / max(circ, 0.05)) * pTilesU;
  vec2 puv = vec2(pU, pV);
  float pFw1 = length(fwidth(vec2(u1 * pTilesU, pV)));
  float pFw2 = length(fwidth(vec2(u2 * pTilesU, pV)));
  float pFw = mix(pFw2, pFw1, smoothstep(-0.12, 0.12, dir.x));
  float patBodyMask = (1.0 - band) * (1.0 - pantyMask * 0.85);

  if (uPatternType > 0.5 && patBodyMask > 0.01) {
    int pt = int(floor(uPatternType + 0.5));
    if (pt == 1) {
      // 1: Diamond Fishnet (real open transparent mesh with rounded yarn crossings!)
      vec2 rot = vec2(puv.x + puv.y, puv.x - puv.y);
      vec2 f = abs(fract(rot) - 0.5);
      float dLine = min(f.x, f.y);
      float w = clamp(0.060 + uPatternStrength * 0.068, 0.038, 0.18);
      float aa = clamp(pFw * 0.95, 0.006, 0.05);
      float strand = 1.0 - smoothstep(w - aa, w + aa, dLine);
      float knot = 1.0 - smoothstep(w * 1.15, w * 1.95, length(f));
      float netM = max(strand, knot * 0.95);
      patAlpha = mix(1.0, netM, patBodyMask * (1.0 - toeMask * 0.85));
      patBoost = netM * 0.78 * patBodyMask;
      patColorMix = netM * 0.65 * patBodyMask;
      patNormal = vec2(sign(fract(rot.x) - 0.5), sign(fract(rot.y) - 0.5)) * strand * 0.45;
    } else if (pt == 2) {
      // 2: Hexagonal Honeycomb / Fence Net
      float dHex = hexEdgeDist(puv * 1.15);
      float w = clamp(0.052 + uPatternStrength * 0.058, 0.032, 0.15);
      float aa = clamp(pFw * 0.70, 0.006, 0.045);
      float netM = 1.0 - smoothstep(w - aa, w + aa, dHex);
      patAlpha = mix(1.0, netM, patBodyMask * (1.0 - toeMask * 0.85));
      patBoost = netM * 0.78 * patBodyMask;
      patColorMix = netM * 0.65 * patBodyMask;
      patNormal = vec2(sin(puv.x * PI2), cos(puv.y * PI2)) * netM * 0.35;
    } else if (pt == 3) {
      // 3: Polka Dots / Swiss Dots (staggered brick layout)
      vec2 dp = puv;
      dp.x += 0.5 * mod(floor(dp.y), 2.0);
      vec2 f = fract(dp) - 0.5;
      float rad = clamp(0.11 + uPatternStrength * 0.14, 0.07, 0.32);
      float aa = clamp(pFw * 0.85, 0.008, 0.06);
      float dotM = (1.0 - smoothstep(rad - aa, rad + aa, length(f))) * patBodyMask;
      patBoost = dotM * 0.68;
      patColorMix = dotM * 0.88;
      patNormal = -f * dotM * 0.9;
    } else if (pt == 4) {
      // 4: Vertical Pinstripe / Ribbed Knit
      float wave = sin(puv.x * PI2);
      float ridge = 0.5 + 0.5 * wave;
      patBoost = ridge * uPatternStrength * 0.44 * patBodyMask;
      patColorMix = smoothstep(0.62, 0.95, ridge) * uPatternStrength * 0.72 * patBodyMask;
      patNormal = vec2(cos(puv.x * PI2) * uPatternStrength * 0.58 * patBodyMask, 0.0);
    } else if (pt == 5) {
      // 5: Horizontal Stripes (JK / Gothic / Lolita)
      float stWave = fract(puv.y);
      float aa = clamp(fwidth(puv.y) * 1.1, 0.008, 0.08);
      float stripe = smoothstep(0.5 - aa, 0.5 + aa, stWave) * patBodyMask;
      patColorMix = stripe * uPatternStrength;
      patBoost = stripe * 0.30 * uPatternStrength;
    } else if (pt == 6) {
      // 6: Argyle / Diamond Lattice Jacquard
      vec2 ap = vec2(puv.x, puv.y * 0.62);
      vec2 rot = vec2(ap.x + ap.y, ap.x - ap.y);
      vec2 f = abs(fract(rot) - 0.5);
      float dLine = min(f.x, f.y);
      float aa = clamp(pFw * 0.85, 0.008, 0.05);
      float stitch = 1.0 - smoothstep(0.032 - aa, 0.032 + aa, dLine);
      float cellCheck = mod(floor(rot.x) + floor(rot.y), 2.0);
      patBoost = (cellCheck * 0.24 + stitch * 0.48) * uPatternStrength * patBodyMask;
      patColorMix = (cellCheck * 0.45 + stitch * 0.9) * uPatternStrength * patBodyMask;
      patNormal = vec2(sign(fract(rot.x) - 0.5), sign(fract(rot.y) - 0.5)) * stitch * 0.25;
    } else if (pt == 7) {
      // 7: Chevron / Herringbone Zigzag
      float zig = abs(fract(puv.x) - 0.5) * 2.0;
      float v = fract(puv.y * 1.4 + zig * 0.85);
      float aa = clamp(fwidth(puv.y * 1.4) * 1.2, 0.01, 0.08);
      float chev = (1.0 - smoothstep(0.28 - aa, 0.28 + aa, abs(v - 0.5))) * patBodyMask;
      patBoost = chev * 0.46 * uPatternStrength;
      patColorMix = chev * 0.72 * uPatternStrength;
      patNormal = vec2(0.0, sin(v * PI2) * 0.35 * uPatternStrength * patBodyMask);
    } else if (pt == 8) {
      // 8: Heart Motif Jacquard
      vec2 hp = puv;
      hp.x += 0.5 * mod(floor(hp.y), 2.0);
      vec2 f = (fract(hp) - 0.5) * 2.8;
      f.y += 0.35;
      float dH = sdHeart(f);
      float aa = clamp(pFw * 1.4, 0.02, 0.14);
      float hMask = (1.0 - smoothstep(-aa, aa, dH)) * patBodyMask;
      patBoost = hMask * 0.68 * uPatternStrength;
      patColorMix = hMask * 0.9;
      patNormal = -f * hMask * 0.25;
    } else if (pt == 9) {
      // 9: Floral Lace & Botanical Vine Jacquard (delicate openwork + dense petals!)
      vec2 fp = puv * 0.85;
      fp.x += 0.5 * mod(floor(fp.y), 2.0);
      vec2 f = fract(fp) - 0.5;
      float r0 = length(f);
      float a0 = atan(f.y, f.x);
      float flower = 1.0 - smoothstep(0.18, 0.23, r0 - 0.095 * cos(a0 * 5.0));
      float centerHole = 1.0 - smoothstep(0.045, 0.07, r0);
      float vine = 1.0 - smoothstep(0.03, 0.06, abs(f.x - 0.22 * sin(fp.y * PI2)));
      float leaves = (1.0 - smoothstep(0.06, 0.10, length(vec2((abs(f.x) - 0.26) * 1.4, abs(f.y) - 0.22))));
      float motif = clamp(max(flower * (1.0 - centerHole * 0.65), max(vine * 0.85, leaves * 0.85)), 0.0, 1.0);
      // Fine tulle net background behind floral motifs
      vec2 tRot = vec2(puv.x * 4.0 + puv.y * 4.0, puv.x * 4.0 - puv.y * 4.0);
      float tulle = 1.0 - smoothstep(0.08, 0.18, min(abs(fract(tRot.x) - 0.5), abs(fract(tRot.y) - 0.5)));
      float laceTotal = max(motif, tulle * 0.38);
      patAlpha = mix(1.0, mix(0.26, 1.0, laceTotal), patBodyMask * uPatternStrength);
      patBoost = motif * 0.65 * uPatternStrength * patBodyMask;
      patColorMix = motif * 0.80 * patBodyMask;
      patNormal = vec2(cos(a0 * 5.0), sin(a0 * 5.0)) * flower * 0.35 * patBodyMask;
    } else if (pt == 10) {
      // 10: Celestial Stars & Constellation Dust
      vec2 sp = puv;
      vec2 si = floor(sp);
      vec3 sh = hash32(si + 11.7);
      vec2 f = fract(sp) - 0.5 - (sh.xy - 0.5) * 0.35;
      float sz = 0.14 + 0.12 * sh.z;
      float starM = (1.0 - smoothstep(-0.02, 0.03, sdStar4(f, sz))) * step(0.32, sh.z) * patBodyMask;
      float microDot = (1.0 - smoothstep(0.04, 0.07, length(fract(sp * 2.0 + 0.3) - 0.5))) * 0.6 * patBodyMask;
      patBoost = (starM * 0.78 + microDot * 0.35) * uPatternStrength;
      patColorMix = max(starM, microDot * 0.6);
      patCrystal = starM * 1.6;
    } else if (pt == 11) {
      // 11: Houndstooth / Micro-Check Jacquard
      vec2 cp = fract(puv);
      float c1 = step(0.5, cp.x) * step(0.5, cp.y);
      float c2 = step(cp.x, 0.5) * step(cp.y, 0.5);
      float diag = step(0.5, fract(cp.x + cp.y));
      float tooth = clamp(c1 + c2 * 0.25 + (1.0 - c1) * (1.0 - c2) * diag * 0.85, 0.0, 1.0) * patBodyMask;
      patBoost = tooth * 0.45 * uPatternStrength;
      patColorMix = tooth * 0.88 * uPatternStrength;
    } else if (pt == 12) {
      // 12: Sculptural Cable Knit (braided vertical ribs for winter/JK knits)
      vec2 kp = vec2(puv.x, puv.y * 0.65);
      float colId = floor(kp.x);
      float fx = fract(kp.x) - 0.5;
      float braid1 = 0.18 * sin(kp.y * PI2);
      float braid2 = -braid1;
      float dB1 = abs(fx - braid1), dB2 = abs(fx - braid2);
      float h1 = sqrt(max(0.0, 1.0 - pow(min(1.0, dB1 / 0.17), 2.0)));
      float h2 = sqrt(max(0.0, 1.0 - pow(min(1.0, dB2 / 0.17), 2.0)));
      float over = step(0.0, cos(kp.y * PI2));
      float cableH = max(h1 * (0.85 + 0.15 * over), h2 * (1.0 - 0.15 * over));
      float sideRib = 0.5 + 0.5 * cos(fx * PI2 * 3.0);
      float knitH = mix(sideRib * 0.45, cableH, mod(colId, 2.0));
      patBoost = knitH * 0.38 * uPatternStrength * patBodyMask;
      patNormal = vec2((fx - braid1) * h1 * 2.4 + (fx - braid2) * h2 * 2.4, cos(kp.y * PI2) * (h1 - h2) * 0.9) * uPatternStrength * patBodyMask;
    } else if (pt == 13) {
      // 13: Rhinestone / Crystal Studded Grid (ultra-bright faceted diamonds!)
      vec2 rp = puv;
      rp.x += 0.5 * mod(floor(rp.y), 2.0);
      vec2 f = fract(rp) - 0.5;
      float dR = length(f);
      float aa = clamp(pFw * 0.85, 0.008, 0.05);
      float gem = (1.0 - smoothstep(0.080 - aa, 0.080 + aa, dR)) * patBodyMask;
      float facet = 0.65 + 0.35 * cos(atan(f.y, f.x) * 6.0 + uTime * 0.8);
      patBoost = gem * 0.92;
      patColorMix = gem;
      patCrystal = gem * facet * 3.5 * uPatternStrength;
      patNormal = -f * gem * 3.0;
    } else if (pt == 14) {
      // 14: Gothic Cross & Filigree Diamond Jacquard
      vec2 gp = vec2(puv.x, puv.y * 0.65);
      gp.x += 0.5 * mod(floor(gp.y), 2.0);
      vec2 f = fract(gp) - 0.5;
      float vBar = (1.0 - smoothstep(0.045, 0.068, abs(f.x))) * (1.0 - smoothstep(0.28, 0.32, abs(f.y)));
      float hBar = (1.0 - smoothstep(0.045, 0.068, abs(f.y - 0.08))) * (1.0 - smoothstep(0.18, 0.22, abs(f.x)));
      float crossM = max(vBar, hBar);
      float frame = 1.0 - smoothstep(0.018, 0.036, abs(abs(f.x) + abs(f.y) - 0.48));
      float gMask = clamp(max(crossM, frame * 0.65), 0.0, 1.0) * patBodyMask;
      patBoost = gMask * 0.68 * uPatternStrength;
      patColorMix = gMask * 0.90;
      patNormal = vec2(f.x, f.y) * crossM * 0.6;
    } else if (pt == 15) {
      // 15: Spiral Ribbon / Criss-Cross Wrap
      float sp1 = abs(fract(u1 * 2.0 + p.y * (uPatternScale * 0.65)) - 0.5);
      float sp2 = abs(fract(-u1 * 2.0 + p.y * (uPatternScale * 0.65)) - 0.5);
      float w = clamp(0.04 + uPatternStrength * 0.05, 0.025, 0.14);
      float ribM = max(1.0 - smoothstep(w, w + 0.015, sp1), 1.0 - smoothstep(w, w + 0.015, sp2)) * patBodyMask;
      patBoost = ribM * 0.72;
      patColorMix = ribM * 0.92;
      patNormal = vec2(0.0, sin(p.y * uPatternScale * 4.0) * ribM * 0.3);
    }
  }

  // ---------------- specialized cuffs: Scalloped Lace / JK Stripes / Bow Trim / Faux Garter / Faux Thigh-High ----------------
  if (uCuffType > 0.5) {
    int ct = int(floor(uCuffType + 0.5));
    if (ct == 1 && band > 0.01) {
      // 1: Delicate French Chantilly Scalloped Floral Lace Top (1:1 aspect roses + fine tulle micro-net!)
      float laceV = clamp((uCutY - p.y) / max(uBandWidth, 1e-4), 0.0, 1.0);
      float laceTilesU = 20.0;
      float laceRows = max(1.6, (uBandWidth / max(circ, 0.05)) * laceTilesU);
      vec2 lu = vec2((ang / PI2 + 0.5) * laceTilesU, laceV * laceRows);
      // Staggered brick layout for organic botanical roses
      vec2 lBrick = lu;
      lBrick.x += 0.5 * mod(floor(lBrick.y), 2.0);
      vec2 lf = fract(lBrick) - 0.5;
      float rL = length(lf), aL = atan(lf.y, lf.x);
      // Fine 5-petal rose outline + delicate inner bud + swirling lace vines
      float roseR = 0.25 + 0.075 * cos(aL * 5.0);
      float roseOuter = (1.0 - smoothstep(0.032, 0.068, abs(rL - roseR))) * 0.95;
      float roseFill = (1.0 - smoothstep(roseR - 0.02, roseR + 0.02, rL)) * 0.42;
      float roseBud = 1.0 - smoothstep(0.045, 0.085, rL);
      float vine = 1.0 - smoothstep(0.022, 0.052, abs(lf.x - 0.20 * sin(lBrick.y * PI2)));
      float leaf = 1.0 - smoothstep(0.04, 0.08, length(vec2((abs(lf.x) - 0.30) * 1.4, abs(lf.y) - 0.24)));
      float motif = clamp(max(max(roseOuter, roseFill + roseBud * 0.55), max(vine * 0.72, leaf * 0.75)), 0.0, 1.0);
      // Fine sheer Chantilly diamond tulle mesh behind the embroidered flowers
      vec2 tu = vec2(lu.x * 5.5 + lu.y * 5.5, lu.x * 5.5 - lu.y * 5.5);
      float tulle = 1.0 - smoothstep(0.07, 0.17, min(abs(fract(tu.x) - 0.5), abs(fract(tu.y) - 0.5)));
      // Clean top scalloped picot edge + smooth lower elastic transition seam
      float topPicot = 1.0 - smoothstep(0.0, 0.09, distTop / max(uBandWidth, 1e-4));
      float bottomHem = smoothstep(0.86, 0.96, laceV);
      float laceDensity = clamp(max(motif, max(tulle * 0.42, max(topPicot * 0.85, bottomHem * 0.78))), 0.0, 1.0);
      patAlpha = mix(patAlpha, mix(0.14, 0.96, laceDensity), band);
      patBoost = max(patBoost, laceDensity * 0.46 * band);
      cuffColorMix = max(cuffColorMix, laceDensity * 0.45 * band);
      patNormal += vec2(cos(aL * 5.0), sin(aL * 5.0)) * roseOuter * 0.28 * band;
    } else if (ct == 2 && band > 0.01) {
      // 2: JK / Athletic Varsity Stripes inside the upper cuff
      float fTop = distTop / max(uBandWidth, 1e-4);
      float s1 = smoothstep(0.16, 0.20, fTop) * (1.0 - smoothstep(0.32, 0.36, fTop));
      float s2 = smoothstep(0.46, 0.50, fTop) * (1.0 - smoothstep(0.62, 0.66, fTop));
      float s3 = step(0.65, uPatternStrength) * smoothstep(0.76, 0.80, fTop) * (1.0 - smoothstep(0.88, 0.92, fTop));
      float jk = clamp(s1 + s2 + s3, 0.0, 1.0) * band;
      cuffColorMix = max(cuffColorMix, jk);
      patBoost = max(patBoost, jk * 0.65);
    } else if (ct == 3 && band > 0.01) {
      // 3: Satin Bow & Ribbon Trim Cuff (symmetrical front-outer bow + ribbon trim band)
      float fTop = distTop / max(uBandWidth, 1e-4);
      float trimLine = smoothstep(0.38, 0.44, fTop) * (1.0 - smoothstep(0.56, 0.62, fTop)) * band;
      float bowAng = side > 0.0 ? PI * 0.36 : PI * 0.64;
      float bowArc = mod(ang - bowAng + PI, PI2) - PI;
      vec2 bp2 = vec2(bowArc * rLen, (fTop - 0.48) * uBandWidth) / max(uBandWidth * 0.52, 1e-4);
      float wingIn = 1.0 - smoothstep(0.18, 0.25, abs(bp2.y) - abs(bp2.x) * 0.45);
      float bowWings = wingIn * (1.0 - smoothstep(0.75, 0.96, abs(bp2.x))) * (1.0 - smoothstep(0.45, 0.60, abs(bp2.y)));
      float bowKnot = 1.0 - smoothstep(0.18, 0.26, length(bp2));
      // Subtle ribbon tails dipping below the knot
      float tails = (1.0 - smoothstep(0.08, 0.14, abs(abs(bp2.x) - max(0.0, bp2.y) * 0.48)))
                  * step(0.12, bp2.y) * (1.0 - smoothstep(0.72, 0.92, bp2.y));
      float bow = clamp(max(max(bowWings, bowKnot), tails * 0.9), 0.0, 1.0) * band;
      cuffColorMix = max(cuffColorMix, max(trimLine * 0.85, bow));
      patBoost = max(patBoost, max(trimLine * 0.50, bow * 0.82));
    } else if (ct == 4 || ct == 5) {
      // 4: Faux Garter Suspender Tights | 5: Faux Thigh-High Illusion Tights
      // Uses uStyleLineY (controlled by the Length slider!) as the opaque lower boundary!
      float lineY = uStyleLineY;
      float aboveLine = smoothstep(lineY - 0.0025, lineY + 0.0025, p.y);
      fauxUpperSheer = aboveLine * (1.0 - pantyMask);
      // Decorative opaque thigh cuff band right below lineY
      float fauxCuff = (1.0 - aboveLine) * smoothstep(lineY - uBandWidth, lineY - uBandWidth + 0.003, p.y);
      patBoost = max(patBoost, fauxCuff * 0.55);
      cuffColorMix = max(cuffColorMix, fauxCuff * 0.35);
      // Keep lower-leg patterns cleanly below uStyleLineY so upper thigh stays sheer!
      patAlpha = mix(patAlpha, 1.0, fauxUpperSheer);
      patColorMix *= (1.0 - fauxUpperSheer);
      if (ct == 4 && aboveLine > 0.01) {
        // Vertical garter suspender straps rising symmetrically up front (+PI/2) and back (-PI/2) of thigh!
        float frontStr = abs(mod(ang - PI * 0.5 + PI, PI2) - PI) * rLen;
        float backStr = abs(mod(ang + PI * 0.5 + PI, PI2) - PI) * rLen;
        float strapW = uRefRadius * 0.14;
        float strap = max(1.0 - smoothstep(strapW * 0.75, strapW, frontStr), 1.0 - smoothstep(strapW * 0.75, strapW, backStr));
        if (uPatternStrength > 0.7) {
          float offS = uRefRadius * 0.42;
          float s2 = 1.0 - smoothstep(strapW * 0.65, strapW * 0.9, abs(frontStr - offS));
          strap = max(strap, s2);
        }
        strap *= aboveLine * (1.0 - pantyMask * 0.4);
        fauxUpperSheer *= (1.0 - strap);
        patBoost = max(patBoost, strap * 0.85);
        cuffColorMix = max(cuffColorMix, strap * 0.88);
      }
    }
  }

  // ---------------- vintage back-seam, Cuban heel, & side tuxedo stripe ----------------
  if (uSeamType > 0.5) {
    int st = int(floor(uSeamType + 0.5));
    float backArc = abs(mod(ang + PI * 0.5 + PI, PI2) - PI) * rLen;
    float seamW = max(uRefRadius * 0.036, 0.0014);
    if (st == 1 || st == 2 || st == 3) {
      float lineM = (1.0 - smoothstep(seamW * 0.65, seamW * 1.25, backArc)) * (1.0 - pantyMask);
      if (st == 2) {
        // Classic 1950s Cuban Heel stepped trapezoid at the back of the ankle/heel
        float hFrac = clamp((p.y - uFootY * 0.25) / max(uFootY * 1.15, 0.02), 0.0, 1.0);
        float heelW = mix(uRefRadius * 0.52, seamW * 2.2, smoothstep(0.0, 1.0, hFrac));
        float step1 = step(p.y, uFootY * 1.38) * (1.0 - smoothstep(heelW * 0.88, heelW, backArc));
        lineM = max(lineM, step1);
      } else if (st == 3) {
        // Dotted / miniature-bow accents spaced rhythmically along the back seam
        float dotPhase = fract(p.y * (16.0 / max(uLegLen, 0.2))) - 0.5;
        float seamDot = 1.0 - smoothstep(seamW * 2.2, seamW * 3.0, length(vec2(backArc, dotPhase * uLegLen * 0.062)));
        lineM = max(lineM, seamDot * (1.0 - pantyMask));
      }
      seamMask = lineM;
    } else if (st == 4) {
      // Sleek outer-side tuxedo stripe (outer side = +X on left leg, -X on right leg)
      float outerAng = side > 0.0 ? 0.0 : PI;
      float sideArc = abs(mod(ang - outerAng + PI, PI2) - PI) * rLen;
      seamMask = (1.0 - smoothstep(seamW * 1.8, seamW * 2.6, sideArc)) * (1.0 - pantyMask);
    }
  }

  // Apply sculpted pattern normal perturbation
  if (dot(patNormal, patNormal) > 1e-6) {
    N = normalize(N + (T * patNormal.x + B * patNormal.y) * 0.45);
  }

  float nv = clamp(dot(N, V), 0.035, 1.0);

  // ---------------- Beer-Lambert sheer optical coverage ----------------
  float totalStretch = clamp(vStretch * uStretchFade + liveStretch * 0.52 + vLift * 0.14 + vPress * 0.14, 0.0, 0.90);
  // Multiple scattering darkens fine dyed yarn without flattening the lit skin beneath.
  float dye = 1.0 - smoothstep(0.015, 0.40, dot(uColor, vec3(0.3, 0.6, 0.1)));
  float coverage = 1.0 - pow(1.0 - uDenier, 1.0 + dye * uFrostBody * 0.74);
  float base = coverage * (1.0 - totalStretch * 0.65);
  // Faux thigh-high / faux garter makes the upper thigh ultra-sheer (~10D)
  base = mix(base, min(base, 0.16), fauxUpperSheer);

  // Weave micro-contrast & pore opening under high pull stretch
  float poreOpen = clamp(liveStretch * 0.62 + vLift * 0.42, 0.0, 0.78);
  float knitMod = mix(1.0 - uWeaveContrast * 2.5, 1.0 + uWeaveContrast * 2.2, yarnH);
  float openMesh = smoothstep(poreOpen * 0.52, poreOpen * 0.52 + 0.46, yarnH);
  base *= mix(knitMod, openMesh * 1.15, clamp(poreOpen * 0.28, 0.0, 0.22));

  // Foot, toe, panty brief, ankle crease bunching, welt cuff, lower hem, jacquard patterns, & seams
  base = mix(base, max(base, 0.62), footMask * uReinforce * 0.45);
  base = mix(base, max(base, 0.84), toeMask * uReinforce * 0.82);
  base = mix(base, max(base, 0.70), pantyMask);
  base = mix(base, uBandOpacity, band * 0.88);
  base = mix(base, min(0.97, uBandOpacity + 0.08), topEdgeLine);
  base = mix(base, max(base, 0.88), lowerHem * 0.82);
  base = clamp(base + creaseAO * 0.16 + patBoost * (1.0 - fauxUpperSheer * 0.85) + seamMask * 0.78, 0.0, 0.99);

  // Apply tear runs (warm-sheer short vertical fiber streaks + micro-weft) & live pre-rupture snag bars
  float ladderFactor = mix(0.60, 0.98, runRung);
  base = mix(base, base * ladderFactor, clamp(runMask * 1.15, 0.0, 1.0) * (1.0 - band));
  float snagFactor = mix(0.96, 0.14, snagRung);
  base = mix(base, base * snagFactor, min(1.0, snagMask * 1.24) * (1.0 - band));
  base = clamp(base + runBorder * 0.105 + rimMask * 0.072, 0.0, 0.99);

  base = mix(base, max(base, 0.9), 0.76 * roll + 0.17 * gather);

  // Grazing-angle optical thickness (signature sheer stocking 3D contour!)
  // A lifted sheet should transmit at grazing incidence, even along a crease.
  float detached = smoothstep(0.015, 0.38, vLift + liveStretch * 0.26);
  float opticalNV = mix(nv, sqrt(0.20 + 0.80 * nv * nv), detached);
  float pathLen = 1.0 / pow(opticalNV, uFresnelPower);
  float alpha = 1.0 - pow(1.0 - clamp(base, 0.0, 0.985), pathLen);
  // Apply openwork pattern alpha cutout (fishnet / hexnet / scalloped lace top!)
  alpha *= patAlpha;

  // Mid-air pulled cloth is delicate & translucent when viewed face-on, crisp at fold edges
  if (vLift > 0.015) {
    float airThin = mix(0.66, 0.86, pow(1.0 - nv, 1.35));
    alpha *= mix(1.0, airThin, clamp(vLift * 3.0, 0.0, 0.88));
  }

  // Frost boundary rim (crisp dense silhouette contour, suppressed inside open fishnet holes)
  float boundary = pow(clamp(1.0 - opticalNV / 0.26, 0.0, 1.0), 1.85) * uFrostBoundary * patAlpha;
  alpha = clamp(alpha + boundary * 0.15 * (1.0 - holeMask), 0.0, 0.988);

  // Cut out holes, keeping stray bridging threads and subtle lip contact shadow
  float holeCut = 1.0 - holeMask;
  // Rolled edge retains dye even where a ladder has lost most of its yarn.
  alpha = mix(alpha, max(alpha, 0.73), rimMask * 0.48 * patAlpha);
  alpha *= holeCut;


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

  // Base yarn albedo with vertical ombré gradient, pattern accents, cuffs, seams & iridescence
  vec3 fabric = uColor;
  if (uGradient > 0.001) {
    float gT = smoothstep(uFootY * 0.7, max(uCrotchY, uFootY + 0.1), p.y);
    fabric = mix(fabric, uColorTop, gT * uGradient);
  }
  fabric = mix(fabric, uPatternColor, clamp(patColorMix, 0.0, 1.0));
  fabric = mix(fabric, uBandColor, clamp(cuffColorMix, 0.0, 1.0));
  fabric = mix(fabric, uSeamColor, clamp(seamMask, 0.0, 1.0));
  if (uIridescent > 0.001) {
    vec3 irid = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + (1.0 - nv) * 0.85 + p.y * 0.6));
    fabric = mix(fabric, mix(fabric, irid, 0.55), uIridescent * (0.35 + 0.65 * pow(1.0 - nv, 1.4)));
  }
  fabric = mix(fabric, vec3(0.92), clamp(totalStretch * uStretchLighten, 0.0, 0.65));
  fabric *= (1.0 - rimMask * 0.10 - creaseAO * 0.20 - innerShadow * 0.20);
  // The rolled lip catches a little warm backscatter from the skin.
  vec3 col = fabric * lightDiff + vec3(0.037, 0.017, 0.014) * rimMask * dye;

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
  spec += uRimColor * rimFresnel * rimAlign * 0.39 * bandMatte * (0.72 + 0.42 * yarnH);

  // Subtle Pearl sheen & Pull-fold edge highlight (tinted softly so dark stockings stay velvety!)
  float pearlEdge = pow(1.0 - nv, mix(4.6, 2.2, uPearlEdgePower)) * uPearlEdgeStrength * (0.25 + 0.75 * d1);
  float pearlPull = smoothstep(0.02, 0.14, vLift) * pow(1.0 - nv, 2.0) * uPearlPullEdge * 42.0;
  vec2 fiberUV = wc/uLegLen * uPearlGrainScale * vec2(3.4,2.1);
  float grain = vnoise(fiberUV+3.1);
  // Bind-space filament variation. Fade to the average as a pixel covers several yarns.
  float grainWeight = 1.0 - smoothstep(0.50, 2.2, length(fwidth(fiberUV)));
  grain = mix(0.5, grain, grainWeight);
  col *= 1.0 + (grain - 0.5) * 0.29;
  col *= 1.0 + (yarnH-0.55)*uWeaveContrast*5.1;
  float pearlGrain = (0.75 + 0.5 * grain) * (0.6 + 0.4 * yarnPhase);
  vec3 pearlTint = uSheenColor * (amb * 0.35 + uKeyColor * (0.22 + 0.62 * d1));
  spec += pearlTint * (pearlEdge + pearlPull + uPearlStrength * 0.12 * pow(1.0 - nv, 2.2) * d1) * pearlGrain * bandMatte;

  // Soft shoulder and a narrow longitudinal reflection. The individual
  // loops modulate the core without breaking up the whole softbox.
  if (uSatin > 0.0) {
    vec3 H = normalize(L1 + V);
    float tx = dot(T,H) + wN.x * 0.052 + (grain-0.5)*0.035;
    float by = dot(B,H);
    float lobe = exp(-tx*tx*119.0) + 0.43*exp(-tx*tx*14.0);
    float secondary = dot(T,normalize(L2+V));
    lobe += 0.18*exp(-secondary*secondary*96.0)*d2;
    float thread = (0.23+1.31*yarnH)*(0.46+1.08*grain);
    spec += uSatin * mix(vec3(1.0),uSheenColor,0.38) * thread * bandMatte
          * lobe * exp(-by*by*4.2) * d1 * smoothstep(0.0,0.4,nv);
  }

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

    // Glints concentrate delicately toward curved grazing edges
    float dens = clamp(uPearlGlintDensity * (0.42 + 1.55 * pow(1.0 - nv, 1.7)), 0.0, 0.52);
    vec2 uvUse = dir.x >= 0.0 ? gUV : gUV2;
    float gl0 = evalGlintOctave(uvUse * s0, N, T, B, V, L1, L3, dens);
    float gl1 = evalGlintOctave(uvUse * s1, N, T, B, V, L1, L3, dens);
    float glint = mix(gl0, gl1, lodF) * (0.38 + 0.62 * yarnH);

    vec3 glintCol = mix(uKeyColor + vec3(0.55), uRimColor + vec3(0.55), rimFresnel * rimAlign * 0.6);
    spec += glintCol * glint * uPearlGlintStrength * 4.2 * bandMatte;
  }

  // Add faceted rhinestone / star crystal glints + mask specular cleanly out of open net & torn holes
  if (patCrystal > 0.001) {
    vec3 Hc = normalize(L1 + V);
    float cSpec = 0.45 + 1.8 * pow(max(dot(N, Hc), 0.0), 32.0);
    spec += (uPatternColor + vec3(0.55)) * patCrystal * cSpec;
  }
  if (uIridescent > 0.001) {
    vec3 iridSpec = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + (1.0 - nv) * 1.1));
    spec += iridSpec * pow(1.0 - nv, 2.2) * uIridescent * 0.55 * (0.3 + 0.7 * d1);
  }
  // Lifted nylon has fewer aligned filaments per pixel. Avoid a hard white fold.
  spec *= mix(1.0, 0.16, smoothstep(0.02, 0.46, vLift + liveStretch * 0.28));
  spec *= holeCut * patAlpha;
  spec *= (1.0 - innerShadow * 0.8);

  // The liquid film shares the fabric's material coordinates. Each leg
  // has its own vertical half of the texture, with periodic angular wrap.
  if (uWet > 0.5) {
    float wetY = clamp((p.y-uWetMinY)/uLegLen,0.001,0.999);
    vec2 wetUV = vec2(u1, 0.5*wetY + (side>0.0 ? 0.5 : 0.0));
    vec4 filmSample = texture2D(uWetMap,wetUV);
    float contact = filmSample.a * holeCut * patAlpha;
    alpha += (1.0-alpha)*0.25*contact;
    col *= 1.0-0.60*contact;
    spec *= 1.0-0.77*contact;
    vec3 film = filmSample.rgb * holeCut * patAlpha;
    float wet = max(film.r,max(film.g,film.b));
    if (wet > 0.001) {
      float fleck = hash12(floor(vec2(fract(u1)*930.0,wetY*2100.0)));
      float fiber = clamp(0.50+0.85*yarnH+0.66*(fleck-0.5),0.28,1.4);
      float gloss = pow(max(0.0,dot(normalize(vWorldN),normalize(V+L1))),16.0);
      float sheen = (0.036+0.32*gloss+0.12*rimFresnel)*fiber;
      // Small thread highlights break up the wet streak at macro distances.
      sheen += 0.105 * film.r * smoothstep(0.68,0.99,fleck) * yarnH;
      col *= 1.0-0.55*wet;
      col = mix(col,vec3(0.105,0.003,0.001),film.g*0.84);
      col = mix(col,vec3(0.55,0.54,0.50),film.b*0.39*fiber);
      alpha += (1.0-alpha)*min(1.0,0.24*wet+0.61*film.g+0.42*film.b);
      spec += wet*sheen*vec3(0.69,0.84,0.99)*max(0.0,1.0-0.95*film.g-0.53*film.b);
    }
  }

  float inkAtLip = 0.0;
  if (uDye > 0.5) {
    vec2 texel = 1.0 / vec2(textureSize(uDyeMap,0));
    float h = clamp((p.y-uWetMinY)/uLegLen,4.0*texel.y,1.0-4.0*texel.y);
    vec2 uv = vec2(u1,0.5*h+(side>0.0 ? 0.5 : 0.0));
    uv += texel * (0.22*wN + 0.18*(grain-0.5));
    vec2 amount = texture2D(uDyeMap,uv).rg;
    inkAtLip = smoothstep(0.015,0.31,amount.x+amount.y);
    if (amount.x+amount.y > 0.002) {
      float cloth = holeCut * patAlpha;
      float stain = (1.0-exp(-7.5*amount.y)) * cloth;
      float pool = smoothstep(0.008,0.54,amount.x) * cloth;
      float fiber = 0.44+0.73*yarnH+0.38*grain;
      // An absorbed stain lives in the yarn. Under tension the open
      // pores transmit light while a liquid pool retains its own coverage.
      float openKnit = detached*mix(0.80,0.41,yarnH);
      vec3 emerald = vec3(0.001,0.138,0.058)*fiber*(0.42+0.58*d1);
      col = mix(col,emerald,stain);
      spec *= (1.0-(0.82-0.31*openKnit)*stain)*(1.0-pool);
      alpha += (1.0-alpha)*stain*0.98*(1.0-openKnit);
      if (pool>0.0) {
        // Circumferential u increases opposite T. Only the moving surface
        // refracts light. Absorbed dye keeps the knit normal and highlights.
        vec2 dx=vec2(texel.x,0.0), dy=vec2(0.0,texel.y);
        float gx=texture2D(uDyeMap,uv+dx).r-texture2D(uDyeMap,uv-dx).r;
        float gy=texture2D(uDyeMap,uv+dy).r-texture2D(uDyeMap,uv-dy).r;
        vec3 filmN=normalize(mix(N,smoothN,0.92)+1.24*(T*gx-B*gy));
        vec3 refl=reflect(-V,filmN);
        float strip=exp(-135.0*pow(abs(refl.x-0.46),2.0)-4.0*refl.y*refl.y);
        float sparkle=pow(max(0.0,dot(refl,L1)),110.0);
        float edge=pow(1.0-clamp(dot(filmN,V),0.0,1.0),3.5);
        col=mix(col,emerald*(1.02-0.91*amount.x),pool);
        spec+=pool*vec3(0.77,0.96,0.93)*(0.43*strip+0.95*sparkle+0.22*edge);
        alpha+=(1.0-alpha)*pool;
      }
    }
  }

  // Split filaments catch the strip light even when the backing fabric
  // has been cut away. Let the skin remain visible between individual rows.
  float loose = bridgeThread*holeMask*patAlpha;
  vec3 yarn = mix(vec3(0.68,0.61,0.56),vec3(0.032,0.023,0.029),dye);
  vec3 fiberLight = mix(vec3(0.96,0.90,0.86),vec3(0.21,0.23,0.27),dye)*(0.46+0.54*d1);
  fiberLight = mix(fiberLight,fiberLight*vec3(0.18,0.61,0.35),inkAtLip);
  yarn = mix(yarn,yarn*vec3(0.04,0.27,0.15),inkAtLip);
  spec += fiberLight*(0.39*lipFiber+0.38*ladder*holeCut*uFray)*patAlpha;
  float threadAlpha = loose*0.61;
  float shade = innerShadow*0.21*(1.0-threadAlpha)*patAlpha;
  col = mix(col,vec3(0.055,0.021,0.018),shade/max(shade+alpha*(1.0-shade),0.0001));
  alpha += shade*(1.0-alpha);
  col = mix(col,yarn,threadAlpha/max(0.0001,threadAlpha+alpha*(1.0-threadAlpha)));
  alpha += threadAlpha*(1.0-alpha);
  spec += loose*0.34*fiberLight;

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
