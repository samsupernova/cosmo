import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/cosmicMix")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { id?: string } =>
    typeof search["id"] === "string" && search["id"].trim() ? { id: search["id"].trim() } : {},
  head: () => ({
    meta: [
      { title: "Cosmic Mix — COSMO" },
      {
        name: "description",
        content: "Tune fundamental physics constants, craft custom star systems, and evaluate planetary habitability.",
      },
    ],
  }),
  component: CosmicMixRoute,
});

function CosmicMixRoute() {
  return <UniverseExplorer routeSection="cosmic-mix" />;
}
