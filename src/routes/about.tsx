import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/about")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "About — COSMO" },
      {
        name: "description",
        content: "About COSMO by Sameer (samsupernova), data sources, Gaia DR3 & ESA credits, and community suggestions.",
      },
    ],
  }),
  component: AboutRoute,
});

function AboutRoute() {
  return <UniverseExplorer routeSection="about" />;
}
