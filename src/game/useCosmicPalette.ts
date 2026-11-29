import { createElement, useEffect, useRef } from "react";
import type { CosmicTone } from "./data/catalog";

export type CosmicPalette = Record<CosmicTone, string>;

const TONE_VARIABLES: Record<CosmicTone, string> = {
  radiance: "--radiance",
  ember: "--ember",
  ice: "--ice",
  rose: "--rose",
  leaf: "--leaf",
};

export function PaletteProbe({ onReady }: { onReady: (palette: CosmicPalette) => void }) {
  const probeRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const probe = probeRef.current;
    if (!probe) return;

    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;

    const palette = {} as CosmicPalette;
    for (const [tone, variable] of Object.entries(TONE_VARIABLES) as [CosmicTone, string][]) {
      probe.style.setProperty("color", `var(${variable})`);
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = window.getComputedStyle(probe).color;
      context.fillRect(0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      const red = pixel[0] ?? 0;
      const green = pixel[1] ?? 0;
      const blue = pixel[2] ?? 0;
      palette[tone] = `rgb(${red}, ${green}, ${blue})`;
    }
    onReady(palette);
  }, [onReady]);

  return createElement("span", {
    "aria-hidden": "true",
    className: "europa-token-probe",
    ref: probeRef,
  });
}