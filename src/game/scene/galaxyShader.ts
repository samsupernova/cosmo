// Custom GLSL Shaders for Relativistic Black Hole Lensing, Doppler-Beamed Accretion Disks,
// Twin Polar AGN Jets, and Planck Cosmic Microwave Background (CMB) Fluctuation Shells.

import * as THREE from "three";

/**
 * Billboarded Schwarzschild / Kerr Gravitational Lensing Halo + Event Horizon Shadow + Photon Sphere.
 * Renders bent background accretion light wrapping above/below the dark event horizon shadow.
 */
export function createBlackHoleLensingMaterial(isQuasar = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpectrumMode: { value: 0 },
      uIntensity: { value: isQuasar ? 1.25 : 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpectrumMode;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Sharp gravitational photon sphere ring outside dark shadow radius 0.25
        float photonRing = exp(-pow((r - 0.265) * 34.0, 2.0)) * 1.45;

        // Secondary gravitationally lensed Einstein arc wrapping top & bottom of shadow
        float polarFactor = abs(p.y) / max(r, 0.001);
        float lensedHalo = exp(-pow((r - 0.34) * 10.0, 2.0)) * (0.45 + 0.65 * polarFactor);

        // Relativistic Doppler asymmetry across left/right limb of lensed curve
        float limbSkew = 1.0 + 0.45 * (p.x / max(r, 0.01));
        float shimmer = 0.92 + 0.08 * sin(atan(p.y, p.x) * 3.0 - uTime * 2.4);

        float softCorona = exp(-r * 3.8) * smoothstep(0.21, 0.31, r) * 0.55;
        float energy = (photonRing + lensedHalo + softCorona) * limbSkew * shimmer * uIntensity;

        // Spectrum-dependent relativistic color map
        vec3 innerCol = vec3(1.0, 0.96, 0.88);
        vec3 outerCol = vec3(1.0, 0.52, 0.14);
        if (uSpectrumMode > 0.5 && uSpectrumMode < 1.5) {
          innerCol = vec3(1.0, 0.78, 0.35);
          outerCol = vec3(0.95, 0.22, 0.05);
        } else if (uSpectrumMode >= 1.5 && uSpectrumMode < 2.5) {
          innerCol = vec3(0.85, 0.98, 1.0);
          outerCol = vec3(0.28, 0.62, 1.0);
          energy *= 1.35;
        } else if (uSpectrumMode >= 2.5) {
          innerCol = vec3(0.75, 0.88, 1.0);
          outerCol = vec3(0.18, 0.42, 0.85);
          energy *= 0.8;
        }

        // Crisp dark shadow cavity inside photon ring
        float shadowMask = smoothstep(0.225, 0.252, r);
        vec3 col = mix(outerCol, innerCol, clamp(photonRing * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * shadowMask, clamp(energy * shadowMask, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Relativistic Accretion Disk Shader with Differential Keplerian Shear and Doppler Beaming.
 * Approaching plasma (left/observer side) boosts intensity & shifts blue-white; receding side reddens.
 */
export function createAccretionDiskShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpectrumMode: { value: 0 },
      uViewAngle: { value: 0 },
      uOpacity: { value: 0.94 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpectrumMode;
      uniform float uViewAngle;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash(float n) {
        return fract(sin(n) * 43758.5453123);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r < 0.25 || r > 1.0) discard;

        float angle = atan(p.y, p.x);

        // Differential Keplerian angular velocity omega ~ r^(-1.5)
        float keplerRate = 1.65 / pow(max(r, 0.24), 1.35);
        float spiral1 = 0.5 + 0.5 * sin(angle * 3.0 + r * 22.0 - uTime * keplerRate);
        float spiral2 = 0.5 + 0.5 * sin(angle * 7.0 - r * 35.0 + uTime * keplerRate * 0.82);
        float rings = 0.65 + 0.35 * sin(r * 46.0 - uTime * 2.1);

        // Radial falloff from scorching ISCO inner edge out to cool outer torus
        float radialEnv = smoothstep(0.25, 0.31, r) * exp(-(r - 0.28) * 3.4);
        float filament = mix(0.45, 1.2, spiral1 * 0.6 + spiral2 * 0.4) * rings;

        // Relativistic Doppler beaming factor (1 + beta * cos(theta))^2.6
        float approachCos = cos(angle - uViewAngle);
        float doppler = clamp(1.0 + 0.48 * approachCos / pow(max(r, 0.26), 0.35), 0.42, 1.68);
        float beam = pow(doppler, 2.35);

        vec3 hotInner = vec3(1.0, 0.95, 0.82);
        vec3 warmOuter = vec3(0.98, 0.38, 0.10);
        if (uSpectrumMode > 0.5 && uSpectrumMode < 1.5) {
          hotInner = vec3(1.0, 0.72, 0.28);
          warmOuter = vec3(0.85, 0.18, 0.04);
        } else if (uSpectrumMode >= 1.5 && uSpectrumMode < 2.5) {
          hotInner = vec3(0.88, 0.99, 1.0);
          warmOuter = vec3(0.32, 0.48, 1.0);
          beam *= 1.28;
        } else if (uSpectrumMode >= 2.5) {
          hotInner = vec3(0.75, 0.88, 1.0);
          warmOuter = vec3(0.24, 0.45, 0.78);
          beam *= 0.75;
        }

        // Subtle relativistic blueshift/redshift along azimuthal Doppler vector
        vec3 blueShift = vec3(0.82, 0.94, 1.0);
        vec3 redShift = vec3(1.0, 0.42, 0.18);
        float tRadial = clamp((r - 0.26) / 0.68, 0.0, 1.0);
        vec3 base = mix(hotInner, warmOuter, tRadial);
        vec3 shifted = approachCos > 0.0
          ? mix(base, blueShift, approachCos * 0.32)
          : mix(base, redShift, (-approachCos) * 0.25);

        float alpha = clamp(radialEnv * filament * beam * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(shifted, alpha);
      }
    `,
  });
}

/**
 * Twin Relativistic Polar Jets Shader for AGN, Quasars (M87, 3C 273, TON 618), and Microquasars.
 */
export function createRelativisticJetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpectrumMode: { value: 0 },
      uOpacity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpectrumMode;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float xDist = abs(vUv.x - 0.5) * 2.0;
        float yDist = abs(vUv.y - 0.5) * 2.0;
        // Core spine glow along beam axis with synchrotron knots traveling outward
        float radialCone = exp(-pow(xDist * mix(4.2, 1.6, yDist), 2.0));
        float axialEnv = smoothstep(0.06, 0.16, yDist) * (1.0 - smoothstep(0.55, 1.0, yDist));
        float knots = 0.75 + 0.25 * sin(yDist * 28.0 - uTime * 5.2);

        vec3 jetCol = (uSpectrumMode >= 1.5 && uSpectrumMode < 2.5)
          ? vec3(0.42, 0.90, 1.0)
          : (uSpectrumMode > 0.5 && uSpectrumMode < 1.5 ? vec3(1.0, 0.45, 0.18) : vec3(0.62, 0.78, 1.0));
        float modeScale = (uSpectrumMode >= 1.5 && uSpectrumMode < 2.5) ? 1.45 : (uSpectrumMode >= 2.5 ? 0.55 : 0.9);

        float alpha = radialCone * axialEnv * knots * uOpacity * modeScale;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(jetCol, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Cosmic Microwave Background (2.725 K Planck Anisotropy) Horizon Sphere Shader.
 * Maps smooth multi-scale spherical acoustic temperature fluctuations across 3D celestial direction.
 */
export function createCmbHorizonShaderMaterial(initialOpacity = 0.12): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: initialOpacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vDir;

      float hash3(vec3 p) {
        p = fract(p * vec3(443.8975, 397.2973, 491.1871));
        p += dot(p, p.yxz + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);

        float n000 = hash3(i + vec3(0,0,0));
        float n100 = hash3(i + vec3(1,0,0));
        float n010 = hash3(i + vec3(0,1,0));
        float n110 = hash3(i + vec3(1,1,0));
        float n001 = hash3(i + vec3(0,0,1));
        float n101 = hash3(i + vec3(1,0,1));
        float n011 = hash3(i + vec3(0,1,1));
        float n111 = hash3(i + vec3(1,1,1));

        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);
        return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
      }

      void main() {
        if (uOpacity < 0.005) discard;
        vec3 d = normalize(vDir);

        // Multi-scale acoustic peak fluctuations mimicking WMAP/Planck Mollweide power spectrum
        float fbm = 0.0;
        fbm += noise3(d * 3.8 + uTime * 0.005) * 0.44;
        fbm += noise3(d * 8.4) * 0.30;
        fbm += noise3(d * 19.2) * 0.17;
        fbm += noise3(d * 38.0) * 0.09;

        // Planck scientific delta-T false-color scale: deep blue cold -> cyan -> amber/red hot
        float t = clamp((fbm - 0.25) / 0.52, 0.0, 1.0);
        vec3 coldDeep = vec3(0.06, 0.18, 0.56);
        vec3 coldMid = vec3(0.16, 0.58, 0.85);
        vec3 meanCream = vec3(0.62, 0.82, 0.72);
        vec3 hotAmber = vec3(0.96, 0.72, 0.24);
        vec3 hotCrimson = vec3(0.86, 0.22, 0.12);

        vec3 col = coldDeep;
        if (t < 0.28) col = mix(coldDeep, coldMid, t / 0.28);
        else if (t < 0.52) col = mix(coldMid, meanCream, (t - 0.28) / 0.24);
        else if (t < 0.76) col = mix(meanCream, hotAmber, (t - 0.52) / 0.24);
        else col = mix(hotAmber, hotCrimson, (t - 0.76) / 0.24);

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

/**
 * Earth Observer Atmospheric Sky Dome Shader:
 * Renders dynamic Bortle 1..9 horizon light-pollution domes and solar twilight/daylight scattering
 * strictly above the 0° horizon in the local observer (North, Zenith, East) frame.
 */
export function createEarthAtmosphereDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uBortleGlow: { value: 0.16 },
      uSunAltDeg: { value: -25.0 },
      uSunDirLocal: { value: new THREE.Vector3(0, -0.4, 0.9) },
      uSpectrumMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBortleGlow;
      uniform float uSunAltDeg;
      uniform vec3 uSunDirLocal;
      uniform float uSpectrumMode;
      varying vec3 vLocalDir;

      void main() {
        vec3 d = normalize(vLocalDir);
        // Hide cleanly below local horizon terrain
        if (d.y < -0.015) discard;

        // Suppress optical airglow & light pollution in IR / X-Ray / CMB modes
        float opticalWeight = uSpectrumMode < 0.5 ? 1.0 : 0.12;
        float altSin = clamp(d.y, 0.0, 1.0);

        // Exponential horizon light dome hugging 0°..25° elevation
        float horizonBand = exp(-altSin * 5.6);
        float domeBand = exp(-altSin * 2.1);

        // Dark sky natural blue-teal airglow vs Bortle city warm amber/orange skyglow
        vec3 airglowCol = vec3(0.03, 0.08, 0.14) * (0.28 + horizonBand * 0.65);
        vec3 bortleCol = mix(vec3(0.28, 0.17, 0.07), vec3(0.55, 0.31, 0.11), uBortleGlow)
          * (horizonBand * 0.82 + domeBand * 0.24) * uBortleGlow;

        // Solar depression twilight & daytime sky scattering
        float sunGlow = smoothstep(-18.0, 4.0, uSunAltDeg);
        float sunFocus = pow(max(dot(d, normalize(uSunDirLocal)), 0.0), 6.0);
        float horizonTwilight = exp(-altSin * 4.2) * sunGlow * (0.35 + 0.65 * sunFocus);
        float dayZenith = smoothstep(-6.0, 12.0, uSunAltDeg);

        vec3 twilightCol = vec3(0.95, 0.42, 0.14) * horizonTwilight * (1.0 - dayZenith * 0.55)
          + vec3(0.14, 0.36, 0.72) * (sunGlow * 0.28 + dayZenith * 0.68) * (0.45 + 0.55 * (1.0 - altSin));

        vec3 col = (airglowCol + bortleCol + twilightCol) * opticalWeight;
        float alpha = clamp(
          (0.18 + uBortleGlow * 0.58 * (horizonBand + domeBand * 0.3) + sunGlow * 0.55 + dayZenith * 0.4) * opticalWeight,
          0.0,
          0.92
        );
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Earth Observer Unified Nocturnal / Twilight Terrain & Mountain Silhouette Shader:
 * Renders a seamless opaque solid cap from the sculpted mountain crest down to nadir (-90 deg),
 * occluding underground celestial objects cleanly via the depth buffer while providing subtle
 * layered ridges, topographic curvature, and atmospheric twilight/Bortle bounce.
 */
export function createEarthTerrainMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: {
      uSunAltDeg: { value: -25.0 },
      uSunDirLocal: { value: new THREE.Vector3(0, -0.4, 0.9) },
      uBortleGlow: { value: 0.16 },
      uSpectrumMode: { value: 0.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSunAltDeg;
      uniform vec3 uSunDirLocal;
      uniform float uBortleGlow;
      uniform float uSpectrumMode;
      uniform float uOpacity;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float s = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          s += amp * noise2(p);
          p *= 2.07;
          amp *= 0.5;
        }
        return s;
      }

      float analyticalRidgeDeg(float az) {
        float raw =
          1.75 +
          1.25 * sin(az * 3.0 + 0.5) +
          0.85 * sin(az * 7.0 - 1.1) +
          0.48 * cos(az * 13.0 + 0.9);
        return clamp(raw, 0.35, 4.4);
      }

      void main() {
        vec3 d = normalize(vLocalDir);
        float az = atan(d.z, d.x);
        float elevDeg = degrees(asin(clamp(d.y, -1.0, 1.0)));
        float ridgeDeg = analyticalRidgeDeg(az);
        float depthBelowCrest = max(0.0, ridgeDeg - elevDeg);

        float nadir = clamp(-d.y, 0.0, 1.0);
        vec2 groundUV = d.xz / (nadir + 0.16);
        float elev = fbm(groundUV * 0.48 + vec2(3.2, -1.7));
        float fine = noise2(groundUV * 2.2);

        // Layered mountain silhouette near skyline + smooth transition into rolling valleys & plains
        float foothillDepthDeg = 1.45 + 0.65 * sin(az * 5.0 - 0.8) + 0.32 * cos(az * 11.0 + 1.4) + 0.4 * fine;
        float farRidgeMask = 1.0 - smoothstep(0.55, 2.05, depthBelowCrest);
        float foreHillMask = 1.0 - smoothstep(foothillDepthDeg - 0.18, foothillDepthDeg + 0.28, depthBelowCrest);
        float horizonRim = exp(-depthBelowCrest * 3.4);

        // Subtle topographic contours below the mountain foothills
        float contour = (1.0 - smoothstep(0.0, 0.055, abs(fract(elev * 9.0) - 0.5))) * smoothstep(2.0, 14.0, depthBelowCrest);

        vec3 farMountain = vec3(0.088, 0.114, 0.136);
        vec3 foreSlope = vec3(0.062, 0.082, 0.078);
        vec3 deepBasalt = vec3(0.048, 0.062, 0.058);
        vec3 mineralSoil = vec3(0.098, 0.092, 0.078);

        vec3 plainCol = mix(deepBasalt, foreSlope, smoothstep(0.22, 0.78, elev));
        plainCol = mix(plainCol, mineralSoil, smoothstep(0.55, 0.92, fine) * 0.45);
        plainCol += vec3(0.018, 0.024, 0.021) * contour;

        float ridgeBlend = smoothstep(0.0, 6.0, depthBelowCrest);
        vec3 baseLand = mix(mix(farMountain, foreSlope * 0.95, 1.0 - foreHillMask * 0.85), plainCol, ridgeBlend);
        baseLand += vec3(0.095, 0.135, 0.155) * horizonRim * farRidgeMask;

        // Atmospheric twilight & urban skyglow bounce on horizon mountains & valley mist
        float sunGlow = smoothstep(-16.0, 6.0, uSunAltDeg);
        float dayLight = smoothstep(-5.0, 14.0, uSunAltDeg);
        float dXZLen = length(d.xz);
        float sXZLen = length(uSunDirLocal.xz);
        float sunFacing = (dXZLen > 0.001 && sXZLen > 0.001)
          ? max(dot(d.xz / dXZLen, uSunDirLocal.xz / sXZLen), 0.0)
          : 0.0;

        float horizonMist = exp(-depthBelowCrest * 0.16);
        vec3 twilightBounce = vec3(0.26, 0.16, 0.095) * sunGlow * (0.3 + 0.7 * sunFacing) * horizonMist;
        vec3 dayTerrain = mix(
          mix(vec3(0.14, 0.19, 0.22), vec3(0.12, 0.17, 0.13), ridgeBlend),
          vec3(0.28, 0.25, 0.19),
          elev * ridgeBlend
        ) * dayLight;
        vec3 bortleWash = vec3(0.14, 0.095, 0.058) * uBortleGlow * horizonMist * 0.75;
        vec3 moonlightRim = vec3(0.042, 0.058, 0.068) * horizonMist;

        vec3 col = mix(
          baseLand + moonlightRim + twilightBounce + bortleWash,
          dayTerrain + twilightBounce * 0.45,
          dayLight * 0.85
        );

        if (uSpectrumMode > 0.5 && uSpectrumMode < 1.5) {
          col = mix(col, vec3(0.16, 0.07, 0.03) * (0.45 + 0.55 * elev), 0.75);
        } else if (uSpectrumMode >= 1.5) {
          col = mix(col, vec3(0.05, 0.07, 0.09) * (0.5 + 0.5 * elev), 0.7);
        }

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

/**
 * Layered Mountain Horizon Skirt Shader:
 * Renders sculpted silhouetted hills along 0°..+4.4° elevation with subtle ridge highlights
 * and atmospheric depth separation against the sky dome.
 */
export function createEarthRidgeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uSunAltDeg: { value: -25.0 },
      uSunDirLocal: { value: new THREE.Vector3(0, -0.4, 0.9) },
      uBortleGlow: { value: 0.16 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSunAltDeg;
      uniform vec3 uSunDirLocal;
      uniform float uBortleGlow;
      uniform float uOpacity;
      varying vec3 vLocalPos;

      void main() {
        float az = atan(vLocalPos.z, vLocalPos.x);
        float elev = clamp((vLocalPos.y + 420.0) / 670.0, 0.0, 1.0);

        // Foreground secondary foothill band modulated along azimuth for layered mountain parallax
        float foreH = 0.48 + 0.13 * sin(az * 5.0 - 0.8) + 0.06 * cos(az * 11.0 + 1.4);
        bool inForeground = elev < foreH;

        vec3 farRidge = vec3(0.095, 0.125, 0.145);
        vec3 nearHill = vec3(0.068, 0.088, 0.082);
        vec3 col = inForeground ? nearHill : farRidge;

        // Subtle crest rim light along top of far ridge & near foothill
        float nearCrestDist = abs(elev - foreH);
        float rimGlow = exp(-nearCrestDist * 55.0) * 0.055 + smoothstep(0.68, 1.0, elev) * 0.04;
        col += vec3(0.18, 0.24, 0.26) * rimGlow * 8.0;

        // Twilight / Bortle scattering tint on ridges
        float pXZLen = length(vLocalPos.xz);
        float sXZLen = length(uSunDirLocal.xz);
        float sunFacing = (pXZLen > 0.001 && sXZLen > 0.001)
          ? max(dot(vLocalPos.xz / pXZLen, uSunDirLocal.xz / sXZLen), 0.0)
          : 0.0;
        float sunGlow = smoothstep(-16.0, 6.0, uSunAltDeg);
        float dayLight = smoothstep(-5.0, 14.0, uSunAltDeg);

        col += vec3(0.28, 0.16, 0.09) * sunGlow * (0.25 + 0.75 * sunFacing) * (inForeground ? 0.35 : 0.75);
        col += vec3(0.11, 0.075, 0.045) * uBortleGlow * (inForeground ? 0.3 : 0.7);
        col = mix(col, inForeground ? vec3(0.14, 0.19, 0.14) : vec3(0.18, 0.23, 0.25), dayLight * 0.85);

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}
