import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/news")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Space News — COSMO" },
      {
        name: "description",
        content: "Live spaceflight missions, JWST discoveries, and deep-sky dispatches linked to interactive 3D targets.",
      },
    ],
  }),
  component: SpaceNewsRoute,
});

function SpaceNewsRoute() {
  return <UniverseExplorer routeSection="space-news" />;
}
