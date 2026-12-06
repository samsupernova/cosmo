import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/skyAnalyzer")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Star & Sky Analyzer — COSMO" },
      {
        name: "description",
        content: "Classify stars on an interactive H-R diagram, cluster 3D cosmic structures, and plate-solve night-sky constellations.",
      },
    ],
  }),
  component: SkyAnalyzerRoute,
});

function SkyAnalyzerRoute() {
  return <UniverseExplorer routeSection="sky-analyzer" />;
}
