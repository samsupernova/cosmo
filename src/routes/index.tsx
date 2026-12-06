import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "COSMO — Explore the living universe" },
      {
        name: "description",
        content: "Drift across galaxies, open celestial catalogs, and explore the observable universe at true scale.",
      },
      { property: "og:title", content: "COSMO — Explore the living universe" },
      {
        property: "og:description",
        content: "Drift across galaxies, open celestial catalogs, and explore the observable universe at true scale.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ObservatoryRoute,
});

function ObservatoryRoute() {
  return <UniverseExplorer routeSection="observatory" />;
}
