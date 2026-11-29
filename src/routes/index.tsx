import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "EUROPA — Explore the living universe" },
      {
        name: "description",
        content: "Drift across galaxies, open celestial catalogs, and meet around the wonders of the observable universe.",
      },
      { property: "og:title", content: "EUROPA — Explore the living universe" },
      {
        property: "og:description",
        content: "Drift across galaxies, open celestial catalogs, and meet around the wonders of the observable universe.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UniverseExplorer,
});
