// Client-side observatory session continuity across TanStack Router transitions
// Preserves explorer state, bookmarks, and cross-page navigation intents between /, /earth, /cosmicMix, /news, and /skyAnalyzer.

import type { Vec3 } from "../astronomy/coordinates";
import { OBSERVER_PRESETS, type ObserverSite } from "../astronomy/earthObserver";
import type { ScaleId } from "../data/catalog";
import type { SpectrumBand } from "../scene/cosmicShaders";
import type { CosmicMixAiPatch } from "../ui/CosmicMixLab";

export type PendingObservatoryAction =
  | { type: "fly-object"; objectId: string }
  | { type: "fly-coordinates"; targetLY: Vec3; distanceLY: number }
  | { type: "scale"; scale: ScaleId }
  | { type: "earth-look"; targetLY: Vec3; fovDeg?: number }
  | { type: "earth-object"; objectId: string };

export interface CopilotTurnRecord {
  id: string;
  role: "user" | "assistant";
  text: string;
  source?: "lovable-gateway" | "local-parser";
  actionType?: string;
}

export interface ExplorerSessionState {
  entered: boolean;
  explorerName: string;
  selectedId: string | null;
  savedIds: string[];
  pinnedCompareId: string | null;
  nightVision: boolean;
  spectrumBand: SpectrumBand;
  bortleLevel: number;
  solidHorizon: boolean;
  showSatellites: boolean;
  copilotOpen: boolean;
  timePresetIndex: number;
  autoOrbit: boolean;
  scale: ScaleId;
  observerSite: ObserverSite;
  pendingAction: PendingObservatoryAction | null;
  pendingMixPatch: CosmicMixAiPatch | null;
  copilotTurns: CopilotTurnRecord[];
}

const sessionState: ExplorerSessionState = {
  entered: false,
  explorerName: "Wanderer",
  selectedId: "earth",
  savedIds: [],
  pinnedCompareId: null,
  nightVision: false,
  spectrumBand: "optical",
  bortleLevel: 3,
  solidHorizon: true,
  showSatellites: true,
  copilotOpen: false,
  timePresetIndex: 1,
  autoOrbit: false,
  scale: "solar-system",
  observerSite: OBSERVER_PRESETS[0]!,
  pendingAction: null,
  pendingMixPatch: null,
  copilotTurns: [
    {
      id: "welcome",
      role: "assistant",
      text: "Ask me to navigate the 3D universe, point Earth Sky View, explain objects, open Space News or the Sky Analyzer, or configure a Cosmic Mix physics sandbox.",
    },
  ],
};

export function getExplorerSession(): ExplorerSessionState {
  return sessionState;
}

export function patchExplorerSession(patch: Partial<ExplorerSessionState>): void {
  Object.assign(sessionState, patch);
}

export function consumePendingObservatoryAction(): PendingObservatoryAction | null {
  const next = sessionState.pendingAction;
  sessionState.pendingAction = null;
  return next;
}

export function consumePendingMixPatch(): CosmicMixAiPatch | null {
  const next = sessionState.pendingMixPatch;
  sessionState.pendingMixPatch = null;
  return next;
}
