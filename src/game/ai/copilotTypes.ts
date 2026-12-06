import type { ScaleId } from "../data/catalog";
import type { MixPresetId } from "../astronomy/cosmicMixEngine";

export type CopilotAction =
  | { type: "fly"; objectId: string }
  | { type: "earth-sky"; objectId?: string; siteId?: string }
  | { type: "scale"; scale: ScaleId }
  | { type: "news" }
  | { type: "sky-analyzer" }
  | {
      type: "cosmic-mix";
      preset?: MixPresetId;
      gScale?: number;
      cScale?: number;
      luminosityScale?: number;
      lambdaScale?: number;
      radiationScale?: number;
    };

export interface CopilotContextSnapshot {
  activeSection: "observatory" | "earth" | "cosmic-mix" | "space-news" | "sky-analyzer" | "user" | "about";
  selectedObjectId: string | null;
  selectedObjectSummary?: string;
  earthViewEnabled: boolean;
  observerSiteLabel: string;
  scale: ScaleId;
  distanceLabel: string;
}

export interface CopilotReply {
  answer: string;
  action: CopilotAction | null;
  source: "lovable-gateway" | "local-parser";
  suggestedPrompts: string[];
}
