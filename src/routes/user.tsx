import { createFileRoute } from "@tanstack/react-router";
import { UniverseExplorer } from "@/game/UniverseExplorer";

export const Route = createFileRoute("/user")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Observer Profile — COSMO" },
      {
        name: "description",
        content: "Manage your COSMO observer profile, saved celestial objects, observation logs, and observatory settings.",
      },
    ],
  }),
  component: UserRoute,
});

function UserRoute() {
  return <UniverseExplorer routeSection="user" />;
}
