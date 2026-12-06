import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/earth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Earth Night Sky — COSMO" },
      {
        name: "description",
        content: "Stand beneath Earth's night sky from any latitude and inspect all 88 IAU constellations in real time.",
      },
    ],
  }),
  component: EarthSkyRoute,
});

function EarthSkyRoute() {
  return <UniverseExplorer routeSection="earth" />;
}
