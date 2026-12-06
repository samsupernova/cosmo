import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { CopilotContextSnapshot, CopilotReply } from "./copilotTypes";
import { runLocalCopilotFallback } from "./localCopilotFallback";

const CopilotRequestSchema = z.object({
  prompt: z.string().min(1).max(600),
  context: z.object({
    activeSection: z.enum(["observatory", "earth", "cosmic-mix", "space-news", "sky-analyzer", "user", "about"]),
    selectedObjectId: z.string().nullable(),
    selectedObjectSummary: z.string().optional(),
    earthViewEnabled: z.boolean(),
    observerSiteLabel: z.string(),
    scale: z.enum(["solar-system", "milky-way", "local-group", "cosmic-web"]),
    distanceLabel: z.string(),
  }),
});

/**
 * Server-side AI Copilot handler.
 * Calls Lovable's AI gateway strictly on the server so LOVABLE_API_KEY never enters client bundles.
 * Falls back cleanly to deterministic astronomical intent routing if no gateway key is configured.
 */
export const askObservatoryCopilot = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => CopilotRequestSchema.parse(input))
  .handler(async ({ data }): Promise<CopilotReply> => {
    const contextSnapshot: CopilotContextSnapshot = {
      activeSection: data.context.activeSection,
      selectedObjectId: data.context.selectedObjectId,
      earthViewEnabled: data.context.earthViewEnabled,
      observerSiteLabel: data.context.observerSiteLabel,
      scale: data.context.scale,
      distanceLabel: data.context.distanceLabel,
      ...(data.context.selectedObjectSummary
        ? { selectedObjectSummary: data.context.selectedObjectSummary }
        : {}),
    };

    const apiKey =
      typeof process !== "undefined" ? process.env["LOVABLE_API_KEY"] : undefined;

    if (!apiKey) {
      return runLocalCopilotFallback(data.prompt, contextSnapshot);
    }

    try {
      const systemPrompt = `You are COSMO, an astrophysics & observatory copilot for a 3D real-scale universe simulator.
Respond ONLY with strict JSON matching:
{
  "answer": string (concise 2-3 sentence scientific explanation),
  "action": null | { "type": "fly", "objectId": string } | { "type": "earth-sky", "objectId"?: string } | { "type": "scale", "scale": "solar-system"|"milky-way"|"local-group"|"cosmic-web" } | { "type": "news" } | { "type": "sky-analyzer" } | { "type": "cosmic-mix", "preset"?: "solar-twin"|"binary-dancers"|"black-hole-world"|"trappist-compact", "gScale"?: number, "cScale"?: number, "luminosityScale"?: number, "lambdaScale"?: number, "radiationScale"?: number },
  "suggestedPrompts": string[] (3 short follow-ups)
}
Valid objectIds include: sun, mercury, venus, earth, moon, mars, ceres, jupiter, europa, ganymede, saturn, titan, uranus, neptune, pluto, eris, proxima-centauri, trappist-1e, sirius, vega, betelgeuse, rigel, pleiades, orion-nebula, crab-nebula, gaia-bh1, gaia-bh3, omega-centauri, sagittarius-a, milky-way, andromeda, triangulum, large-magellanic-cloud, centaurus-a, virgo-cluster, m87, laniakea, coma-cluster, quasar-3c273, gn-z11.`;

      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          temperature: 0.35,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content: `Observatory State: ${JSON.stringify(contextSnapshot)}\nUser Prompt: ${data.prompt}`,
            },
          ],
        }),
      });

      if (!res.ok) {
        return runLocalCopilotFallback(data.prompt, contextSnapshot);
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = json.choices?.[0]?.message?.content;
      if (!rawContent) {
        return runLocalCopilotFallback(data.prompt, contextSnapshot);
      }

      const parsed = JSON.parse(rawContent) as Partial<CopilotReply>;
      if (typeof parsed.answer !== "string") {
        return runLocalCopilotFallback(data.prompt, contextSnapshot);
      }

      return {
        answer: parsed.answer,
        action: parsed.action ?? null,
        source: "lovable-gateway",
        suggestedPrompts: Array.isArray(parsed.suggestedPrompts)
          ? parsed.suggestedPrompts.slice(0, 3)
          : ["Fly to Gaia BH1", "Try slow light in Cosmic Mix"],
      };
    } catch {
      return runLocalCopilotFallback(data.prompt, contextSnapshot);
    }
  });
