// Procedural Web Audio Cosmic Sonification Engine:
// Synthesizes zero-asset harmonic drones, gravitational tidal beats, pulsar spin pulses,
// X-ray Geiger telemetry ticks, and Planck 2.725 K CMB pink-noise sky audio directly from
// live 3D universe camera telemetry, target object class, and active spectrum band.

import type { CelestialObject, ScaleId } from "../data/catalog";
import type { SpectrumBand } from "../scene/cosmicShaders";

export interface SonificationInput {
  distanceLY: number;
  scale: ScaleId;
  spectrumBand: SpectrumBand;
  earthViewEnabled: boolean;
  selectedObject?: CelestialObject | null | undefined;
}

export interface SonificationProfile {
  baseHz: number;
  fifthHz: number;
  filterCutoffHz: number;
  pulseRateHz: number;
  noiseLevel: number;
  xrayClickIntervalMs: number;
  signatureLabel: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Pure telemetry-to-acoustic mapper for HUD readouts and deterministic tests. */
export function computeSonificationProfile(input: SonificationInput): SonificationProfile {
  const { distanceLY, spectrumBand, earthViewEnabled, selectedObject } = input;
  const logD = Math.log10(Math.max(1e-7, distanceLY));

  // Smooth continuous descent across 20 orders of magnitude (-7 AU up to 11.3 Gly):
  // Solar System (~147 Hz D3) -> Milky Way (~98 Hz G2) -> Cosmic Web (~55 Hz A1)
  const normDepth = clamp((logD + 6.0) / 17.0, 0, 1);
  let baseHz = earthViewEnabled ? 164.81 : 174.61 * Math.pow(0.315, normDepth);

  let filterCutoffHz = 960;
  let noiseLevel = 0.012;
  let pulseRateHz = 0;
  let xrayClickIntervalMs = 0;
  let targetDescriptor = earthViewEnabled ? "Night Sky Chorus" : "Scale Resonance";

  // Target-object acoustic modulation
  if (selectedObject) {
    if (selectedObject.kind === "neutron star") {
      // Crab Pulsar spins 30.2 Hz -> scaled down cleanly to crisp 12 Hz audible pulse train
      pulseRateHz = 12;
      baseHz = Math.max(82, baseHz * 1.15);
      targetDescriptor = "Pulsar Spin Pulse";
    } else if (selectedObject.kind === "black hole") {
      baseHz = 55;
      pulseRateHz = 2.4;
      noiseLevel += 0.04;
      targetDescriptor = "Relativistic Tidal";
    } else if (selectedObject.kind === "nebula") {
      noiseLevel += 0.055;
      targetDescriptor = "Ionized Nebula Pad";
    } else if (selectedObject.kind === "supercluster" || selectedObject.kind === "cluster") {
      baseHz = Math.min(baseHz, 73.42);
      targetDescriptor = "Cosmic Cluster Chord";
    } else if (selectedObject.kind === "galaxy") {
      targetDescriptor = "Galactic Harmonic";
    } else if (selectedObject.kind === "planet" || selectedObject.kind === "moon" || selectedObject.kind === "exoplanet") {
      targetDescriptor = "Orbital Fifth";
    }
  }

  // Spectrum wavelength filter shaping
  if (spectrumBand === "infrared") {
    filterCutoffHz = 420;
    baseHz *= 0.88;
  } else if (spectrumBand === "xray") {
    filterCutoffHz = 1980;
    baseHz *= 1.12;
    noiseLevel += 0.025;
    xrayClickIntervalMs = selectedObject?.kind === "black hole" || selectedObject?.kind === "neutron star" ? 260 : 620;
  } else if (spectrumBand === "cmb") {
    filterCutoffHz = 620;
    noiseLevel = Math.max(noiseLevel, 0.14);
    targetDescriptor = "2.725 K CMB Static";
  }

  const roundedHz = Math.round(baseHz * 10) / 10;
  return {
    baseHz: roundedHz,
    fifthHz: Math.round(baseHz * 1.498 * 10) / 10,
    filterCutoffHz: Math.round(filterCutoffHz),
    pulseRateHz,
    noiseLevel,
    xrayClickIntervalMs,
    signatureLabel: `${Math.round(roundedHz)} Hz · ${targetDescriptor}`,
  };
}

export class CosmicSonifier {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private mainFilter: BiquadFilterNode | null = null;
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private shimmerOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoDepth: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;

  private enabled = false;
  private volume = 0.32;
  private clickTimerId: number | null = null;
  private currentProfile: SonificationProfile = computeSonificationProfile({
    distanceLY: 0.0002,
    scale: "solar-system",
    spectrumBand: "optical",
    earthViewEnabled: false,
  });

  private ensureGraph(): boolean {
    if (typeof window === "undefined") return false;
    if (this.ctx) return true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    const mainFilter = ctx.createBiquadFilter();
    mainFilter.type = "lowpass";
    mainFilter.frequency.value = 960;
    mainFilter.Q.value = 1.4;
    mainFilter.connect(masterGain);

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.28;
    droneGain.connect(mainFilter);

    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = "sine";
    droneOsc1.frequency.value = 146.83;
    const g1 = ctx.createGain();
    g1.gain.value = 0.65;
    droneOsc1.connect(g1);
    g1.connect(droneGain);
    droneOsc1.start();

    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = "triangle";
    droneOsc2.frequency.value = 220.0;
    const g2 = ctx.createGain();
    g2.gain.value = 0.24;
    droneOsc2.connect(g2);
    g2.connect(droneGain);
    droneOsc2.start();

    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = "sine";
    shimmerOsc.frequency.value = 294.2;
    const g3 = ctx.createGain();
    g3.gain.value = 0.12;
    shimmerOsc.connect(g3);
    g3.connect(mainFilter);
    shimmerOsc.start();

    // LFO modulates droneGain cleanly for pulsars & relativistic beats
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = "sine";
    lfoOsc.frequency.value = 2.4;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0;
    lfoOsc.connect(lfoDepth);
    lfoDepth.connect(droneGain.gain);
    lfoOsc.start();

    // Seamless pink-ish thermal CMB / interstellar noise buffer (3 sec)
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const channel = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      channel[i] = (b0 + b1 + b2 + white * 0.018) * 0.22;
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 480;
    noiseFilter.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.01;
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);
    noiseSource.start();

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.mainFilter = mainFilter;
    this.droneOsc1 = droneOsc1;
    this.droneOsc2 = droneOsc2;
    this.shimmerOsc = shimmerOsc;
    this.droneGain = droneGain;
    this.lfoOsc = lfoOsc;
    this.lfoDepth = lfoDepth;
    this.noiseSource = noiseSource;
    this.noiseGain = noiseGain;
    return true;
  }

  private scheduleXrayClicks() {
    if (typeof window === "undefined") return;
    if (this.clickTimerId !== null) {
      window.clearTimeout(this.clickTimerId);
      this.clickTimerId = null;
    }
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const interval = this.currentProfile.xrayClickIntervalMs;
    if (interval <= 0) return;

    const jitterMs = Math.max(120, Math.round(interval * (0.45 + Math.random() * 1.1)));
    this.clickTimerId = window.setTimeout(() => {
      if (this.enabled && this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1900 + Math.random() * 1800, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.055, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.038);
      }
      this.scheduleXrayClicks();
    }, jitterMs);
  }

  async setEnabled(enabled: boolean): Promise<boolean> {
    this.enabled = enabled;
    if (enabled) {
      const ok = this.ensureGraph();
      if (!ok || !this.ctx || !this.masterGain) {
        this.enabled = false;
        return false;
      }
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.14);
      this.applyProfile();
      this.scheduleXrayClicks();
      return true;
    }

    if (typeof window !== "undefined" && this.clickTimerId !== null) {
      window.clearTimeout(this.clickTimerId);
      this.clickTimerId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.08);
    }
    return false;
  }

  setVolume(vol: number): void {
    this.volume = clamp(vol, 0, 1);
    if (this.enabled && this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06);
    }
  }

  updateState(input: SonificationInput): SonificationProfile {
    const next = computeSonificationProfile(input);
    const prevInterval = this.currentProfile.xrayClickIntervalMs;
    this.currentProfile = next;
    if (this.enabled) {
      this.applyProfile();
      if ((prevInterval === 0) !== (next.xrayClickIntervalMs === 0)) {
        this.scheduleXrayClicks();
      }
    }
    return next;
  }

  private applyProfile(): void {
    if (!this.ctx || !this.droneOsc1 || !this.droneOsc2 || !this.shimmerOsc || !this.mainFilter || !this.lfoOsc || !this.lfoDepth || !this.noiseGain || !this.droneGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const p = this.currentProfile;
    this.droneOsc1.frequency.setTargetAtTime(p.baseHz, now, 0.18);
    this.droneOsc2.frequency.setTargetAtTime(p.fifthHz, now, 0.18);
    this.shimmerOsc.frequency.setTargetAtTime(p.baseHz * 2.004, now, 0.22);
    this.mainFilter.frequency.setTargetAtTime(p.filterCutoffHz, now, 0.22);
    this.noiseGain.gain.setTargetAtTime(p.noiseLevel, now, 0.25);

    if (p.pulseRateHz > 0) {
      this.lfoOsc.frequency.setTargetAtTime(p.pulseRateHz, now, 0.1);
      this.lfoDepth.gain.setTargetAtTime(0.14, now, 0.15);
    } else {
      this.lfoDepth.gain.setTargetAtTime(0, now, 0.12);
    }
  }

  /** Soft celestial telemetry chime when clicking a celestial object while sound is enabled. */
  playSelectionChime(kind: string, spectrumBand: SpectrumBand): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    let noteHz = 523.25; // C5
    if (kind === "black hole") noteHz = 110.0;
    else if (kind === "neutron star") noteHz = 783.99;
    else if (kind === "galaxy" || kind === "cluster" || kind === "supercluster") noteHz = 329.63;
    else if (kind === "nebula") noteHz = 440.0;

    if (spectrumBand === "xray") noteHz *= 1.25;
    else if (spectrumBand === "infrared") noteHz *= 0.85;

    osc.type = "sine";
    osc.frequency.setValueAtTime(noteHz, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.09, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  dispose(): void {
    this.enabled = false;
    if (typeof window !== "undefined" && this.clickTimerId !== null) {
      window.clearTimeout(this.clickTimerId);
      this.clickTimerId = null;
    }
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
      } catch {
        // ignore if already stopped
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
  }
}
