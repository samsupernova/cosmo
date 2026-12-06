import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches pages for /, /user, and /about instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matchesHome = router.matchRoutes("/");
    expect(matchesHome.at(-1)?.routeId).not.toBe(rootRouteId);

    const matchesUser = router.matchRoutes("/user");
    expect(matchesUser.at(-1)?.routeId).toBe("/user");

    const matchesAbout = router.matchRoutes("/about");
    expect(matchesAbout.at(-1)?.routeId).toBe("/about");
  });
});
