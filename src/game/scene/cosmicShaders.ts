// Custom GPU shaders for floating-origin cosmic point clouds + Multi-Wavelength Spectrum Rendering.
// Clamps far points onto a distant sky shell so stars remain visible at their true
// celestial directions from planetary scales without overflowing WebGL's far clip plane,
// smoothly releases them into 3D parallax as the camera zooms outward, and transforms
// emission palettes across Optical, Infrared, X-Ray, and Cosmic Microwave Background bands.

import * as THREE from "three";

export type SpectrumBand = "optical" | "infrared" | "xray" | "cmb";

export interface SpectrumBandSpec {
  id: SpectrumBand;
  label: string;
  shortLabel: string;
  shaderIndex: number;
  wavelengthLabel: string;
  description: string;
}

export const SPECTRUM_BANDS: SpectrumBandSpec[] = [
  {
    id: "optical",
    label: "Optical",
    shortLabel: "Opt",
    shaderIndex: 0,
    wavelengthLabel: "400–700 nm",
    description: "True Planck blackbody colors",
  },
  {
    id: "infrared",
    label: "Infrared",
    shortLabel: "IR",
    shaderIndex: 1,
    wavelengthLabel: "2–24 µm",
    description: "Dust-penetrating warm filaments & galactic bulge",
  },
  {
    id: "xray",
    label: "X-Ray",
    shortLabel: "X-Ray",
    shaderIndex: 2,
    wavelengthLabel: "0.5–8 keV",
    description: "High-energy black holes, quasars & SZ hot gas",
  },
  {
    id: "cmb",
    label: "CMB Microwave",
    shortLabel: "CMB",
    shaderIndex: 3,
    wavelengthLabel: "2.725 K",
    description: "Primordial Planck horizon fluctuations",
  },
];

export function spectrumToShaderIndex(band: SpectrumBand): number {
  if (band === "infrared") return 1;
  if (band === "xray") return 2;
  if (band === "cmb") return 3;
  return 0;
}

export interface CosmicPointMaterialOptions {
  opacity?: number;
  sizeScale?: number;
  maxShellDist?: number;
  blending?: THREE.Blending;
  isDust?: boolean;
  layerEnergy?: number;
}

export function createCosmicPointMaterial({
  opacity = 1.0,
  sizeScale = 1.0,
  maxShellDist = 4200.0,
  blending = THREE.AdditiveBlending,
  isDust = false,
  layerEnergy = 0.28,
}: CosmicPointMaterialOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending,
    uniforms: {
      uCamPos: { value: new THREE.Vector3(0, 0, 0) },
      uWorldScale: { value: 1.0 },
      uOpacity: { value: opacity },
      uSizeScale: { value: sizeScale },
      uMaxShellDist: { value: maxShellDist },
      uPixelRatio: { value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
      uIsDust: { value: isDust ? 1.0 : 0.0 },
      uSpectrumMode: { value: 0.0 },
      uLayerEnergy: { value: layerEnergy },
      uBortleDim: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aColor;
      uniform vec3 uCamPos;
      uniform float uWorldScale;
      uniform float uSizeScale;
      uniform float uMaxShellDist;
      uniform float uPixelRatio;
      uniform float uSpectrumMode;
      varying vec3 vColor;
      varying float vAlphaFade;

      void main() {
        vec3 rel = (position - uCamPos) * uWorldScale;
        float dist = length(rel);
        vAlphaFade = 1.0;

        if (uMaxShellDist > 0.0 && dist > uMaxShellDist) {
          rel = rel * (uMaxShellDist / dist);
        }

        // Gentle fade if a star/point sits literally on top of the camera lens
        if (dist < 0.25) {
          vAlphaFade = smoothstep(0.03, 0.25, dist);
        }

        vec4 mvPosition = modelViewMatrix * vec4(rel, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float modeBoost = (uSpectrumMode > 1.5 && uSpectrumMode < 2.5) ? 1.08 : (uSpectrumMode > 0.5 && uSpectrumMode < 1.5 ? 1.06 : 1.0);
        float computedSize = aSize * uSizeScale * modeBoost * uPixelRatio;
        gl_PointSize = clamp(computedSize, 1.0, 28.0);
        vColor = aColor;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uIsDust;
      uniform float uSpectrumMode;
      uniform float uLayerEnergy;
      uniform float uBortleDim;
      varying vec3 vColor;
      varying float vAlphaFade;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r2 = dot(uv, uv) * 4.0;
        if (r2 > 1.0) discard;

        float r = sqrt(r2);
        if (uIsDust > 0.5) {
          float soft = pow(1.0 - r, 1.6);
          if (uSpectrumMode > 0.5 && uSpectrumMode < 1.5) {
            // Infrared reveals warm polycyclic aromatic hydrocarbon dust lanes glowing in 8-24 um
            vec3 irDust = mix(vec3(0.88, 0.22, 0.05), vec3(1.0, 0.68, 0.24), soft);
            gl_FragColor = vec4(irDust, soft * uOpacity * vAlphaFade * 1.15);
          } else if (uSpectrumMode >= 1.5) {
            // X-ray & microwave penetrate optical dust lanes transparently
            gl_FragColor = vec4(vColor, soft * uOpacity * vAlphaFade * 0.06);
          } else {
            gl_FragColor = vec4(vColor, soft * uOpacity * vAlphaFade);
          }
          return;
        }

        float halo = exp(-r2 * 3.6);
        float core = exp(-r2 * 14.0);
        vec3 baseCol = vColor;
        float bandGain = 1.0;

        if (uSpectrumMode > 0.5 && uSpectrumMode < 1.5) {
          // Infrared (Spitzer / JWST false color): boost cool dusty/red emission, soften blue optical glare
          float warmth = clamp(vColor.r * 1.15 - vColor.b * 0.35 + 0.32, 0.18, 1.25);
          vec3 irCool = mix(vec3(0.75, 0.16, 0.06), vec3(1.0, 0.62, 0.18), clamp(warmth, 0.0, 1.0));
          baseCol = mix(irCool, vec3(1.0, 0.9, 0.62), core * 0.6);
          bandGain = 0.68 + warmth * 0.42;
        } else if (uSpectrumMode >= 1.5 && uSpectrumMode < 2.5) {
          // X-Ray (Chandra / XMM): attenuate cool stars, ignite hot coronae, pulsars, SZ clusters & quasars
          float tempProxy = clamp((vColor.b - vColor.r * 0.25) * 1.15 + uLayerEnergy * 0.85, 0.08, 1.4);
          vec3 xrayHue = mix(vec3(0.32, 0.14, 0.65), vec3(0.45, 0.92, 1.0), clamp(tempProxy, 0.0, 1.0));
          baseCol = mix(xrayHue, vec3(0.92, 0.98, 1.0), core * 0.65);
          bandGain = 0.24 + tempProxy * 0.88;
        } else if (uSpectrumMode >= 2.5) {
          // CMB Microwave mode: dim discrete foreground galaxies/stars so 2.725 K horizon shines
          baseCol = mix(vColor, vec3(0.55, 0.78, 1.0), 0.55);
          bandGain = 0.36;
        }

        vec3 col = mix(baseCol, vec3(1.0), core * 0.42);
        float alpha = clamp(halo * 0.85 + core * 0.45, 0.0, 1.0) * uOpacity * vAlphaFade * bandGain * uBortleDim;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
