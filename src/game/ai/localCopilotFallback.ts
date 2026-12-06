// Deterministic Astrophysics & Navigation Intent Engine + News-to-Catalog Entity Linker
// Provides instant natural-language navigation, Q&A grounded in catalog telemetry, and Cosmic Mix
// experiment synthesis when Lovable AI Gateway is not configured in local dev shells.

import { CELESTIAL_OBJECTS, type CelestialObject } from "../data/catalog";
import type { CopilotAction, CopilotContextSnapshot, CopilotReply } from "./copilotTypes";

function catalogSearchAliases(obj: CelestialObject): string[] {
  const full = obj.name.toLowerCase();
  const bare = obj.name
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^the\s+/i, "")
    .trim()
    .toLowerCase();
  const stem = bare
    .replace(/\s+(?:dwarf galaxy|galaxy|supercluster|system|dwarf)$/i, "")
    .trim();

  const aliases = [full, bare];
  if (stem.length >= 6 && stem !== bare) {
    aliases.push(stem);
  }
  const parenMatch = obj.name.match(/\(([^)]+)\)/);
  if (parenMatch?.[1]) {
    const paren = parenMatch[1].trim().toLowerCase();
    if (/^(m\d+|ngc\s+\d+|ic\s+\d+|aco\s+\d+|psr\s+.+|virgo\s+a|wlm)$/i.test(paren)) {
      aliases.push(paren);
    }
  }
  return Array.from(new Set(aliases.filter((a) => a.length >= 3)));
}

function findBestCatalogMatch(query: string): CelestialObject | null {
  const q = query.toLowerCase();
  // Prefer longest alias match first so "proxima centauri b" beats "proxima centauri"
  const pairs: Array<{ obj: CelestialObject; alias: string }> = [];
  for (const obj of CELESTIAL_OBJECTS) {
    if (obj.secret) continue;
    pairs.push({ obj, alias: obj.id.toLowerCase() });
    for (const alias of catalogSearchAliases(obj)) {
      pairs.push({ obj, alias });
    }
  }
  pairs.sort((a, b) => b.alias.length - a.alias.length);

  for (const { obj, alias } of pairs) {
    if (q.includes(alias)) return obj;
  }
  return null;
}

/** Extract catalog destinations mentioned inside space news headlines or summaries. */
export function extractMentionedCatalogObjects(text: string, maxResults = 3): CelestialObject[] {
  const padded = ` ${text.toLowerCase()} `;
  const hits: CelestialObject[] = [];
  const seen = new Set<string>();

  const pairs: Array<{ obj: CelestialObject; alias: string }> = [];
  for (const obj of CELESTIAL_OBJECTS) {
    if (obj.secret || obj.id === "solar-system" || obj.id === "cosmic-web") continue;
    for (const alias of catalogSearchAliases(obj)) {
      pairs.push({ obj, alias });
    }
  }
  pairs.sort((a, b) => b.alias.length - a.alias.length);

  for (const { obj, alias } of pairs) {
    if (seen.has(obj.id)) continue;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(padded)) {
      hits.push(obj);
      seen.add(obj.id);
      if (hits.length >= maxResults) break;
    }
  }
  return hits;
}

export function runLocalCopilotFallback(
  prompt: string,
  context: CopilotContextSnapshot
): CopilotReply {
  const q = prompt.trim().toLowerCase();
  let action: CopilotAction | null = null;
  let answer = "";

  // 1. Check Cosmic Mix parameter/system prompts
  if (
    q.includes("cosmic mix") ||
    q.includes("gravity") ||
    q.includes("speed of light") ||
    q.includes("binary") ||
    q.includes("black hole system") ||
    q.includes("build a system") ||
    q.includes("simulate")
  ) {
    const patch: Extract<CopilotAction, { type: "cosmic-mix" }> = { type: "cosmic-mix" };
    if (q.includes("binary")) patch.preset = "binary-dancers";
    else if (q.includes("black hole")) patch.preset = "black-hole-world";
    else if (q.includes("red dwarf") || q.includes("trappist")) patch.preset = "trappist-compact";
    else if (q.includes("solar")) patch.preset = "solar-twin";

    if (q.includes("double gravity") || q.includes("high gravity") || q.includes("2x g")) patch.gScale = 2.0;
    else if (q.includes("low gravity") || q.includes("weak gravity") || q.includes("half gravity")) patch.gScale = 0.35;

    if (q.includes("slow light") || q.includes("slow speed of light") || q.includes("relativistic")) patch.cScale = 0.015;
    if (q.includes("dark energy") || q.includes("expansion") || q.includes("lambda")) patch.lambdaScale = 1.4;

    action = patch;
    answer =
      "Loaded your experiment directly into the Cosmic Mix Lab. Watch how changing physical constants shifts habitable-zone rings, atmosphere escape speeds, orbital stability, and planetary life probability in real time.";
  } else if (q.includes("space news") || q.includes("latest news") || q === "news") {
    action = { type: "news" };
    answer = "Opening live Space & Astronomy Dispatches with links to explore mentioned worlds in 3D.";
  } else if (
    q.includes("sky analyzer") ||
    q.includes("plate solver") ||
    q.includes("h-r") ||
    q.includes("dbscan") ||
    q.includes("cluster finder")
  ) {
    action = { type: "sky-analyzer" };
    answer = "Opening the Star & Sky Pattern Analyzer for H-R classification, 3D cosmic web clustering, and night-sky constellation plate solving.";
  } else if (
    (q.includes("earth view") || q.includes("night sky") || q.includes("tonight") || q.includes("constellation")) &&
    !q.includes("fly to earth")
  ) {
    const target = findBestCatalogMatch(q);
    action = target && target.id !== "earth" ? { type: "earth-sky", objectId: target.id } : { type: "earth-sky" };
    answer = target && target.id !== "earth"
      ? `Switching to Earth Sky View from ${context.observerSiteLabel} and slewing your telescope onto ${target.name} (${target.region}).`
      : `Opening Earth Sky View from ${context.observerSiteLabel} with all 88 IAU Hipparcos constellations illuminated.`;
  } else if (
    q.includes("observable universe") ||
    q.includes("93 billion") ||
    q.includes("cosmic web") ||
    q.includes("local group") ||
    q.includes("milky way view") ||
    q.includes("solar system view")
  ) {
    if (q.includes("local group")) {
      action = { type: "scale", scale: "local-group" };
      answer = "Transitioning camera smoothly to Local Group scale (Andromeda, Triangulum, Milky Way, and Magellanic satellites).";
    } else if (q.includes("observable universe") || q.includes("cosmic web") || q.includes("93")) {
      action = { type: "scale", scale: "cosmic-web" };
      answer = "Zooming out to the 93-billion-light-year Observable Universe across Laniakea, Shapley, and Planck SZ clusters.";
    } else if (q.includes("solar system")) {
      action = { type: "scale", scale: "solar-system" };
      answer = "Returning to Solar System ephemeris scale.";
    } else {
      action = { type: "scale", scale: "milky-way" };
      answer = "Pulling out to the Milky Way barred spiral disk centered around Sagittarius A*.";
    }
  } else {
    const matched = findBestCatalogMatch(q);
    if (matched) {
      if (q.startsWith("why") || q.startsWith("what") || q.startsWith("explain") || q.startsWith("tell")) {
        answer = `${matched.name} (${matched.region}, ${matched.distance}): ${matched.description} ${matched.note}`;
        action = q.includes("show") || q.includes("go") || q.includes("fly") || q.includes("visit")
          ? { type: "fly", objectId: matched.id }
          : null;
      } else {
        action = { type: "fly", objectId: matched.id };
        answer = `Flying camera directly to ${matched.name} (${matched.distance}). ${matched.introduction}`;
      }
    } else if (q.includes("closest black hole")) {
      action = { type: "fly", objectId: "gaia-bh1" };
      answer =
        "The closest known black hole to Earth is Gaia BH1 (~1,575 ly in Ophiuchus), discovered via ESA Gaia DR3 astrometry. Flying there now.";
    } else if (q.includes("farthest") || q.includes("oldest galaxy") || q.includes("earliest")) {
      action = { type: "fly", objectId: "gn-z11" };
      answer =
        "Our deepest cataloged galaxy is GN-z11 at redshift z = 10.60 (~32.0 billion light-years current comoving radius, shining ~430 million years after the Big Bang). Flying there now.";
    } else if (context.selectedObjectId) {
      const curr = CELESTIAL_OBJECTS.find((o) => o.id === context.selectedObjectId);
      answer = curr
        ? `Currently inspecting ${curr.name}: ${curr.description} Ask to fly to any star, planet, Gaia black hole, or launch a Cosmic Mix physics experiment.`
        : "Try asking me to fly to Gaia BH1, point Earth's telescope at Andromeda, or launch a Cosmic Mix black-hole experiment.";
    } else {
      answer =
        "Ask me to navigate (\"Fly to Gaia BH1\", \"Point Earth sky at Pleiades\"), explain any cosmic body, or build a Cosmic Mix scenario (\"Test low gravity on a binary star system\").";
    }
  }

  return {
    answer,
    action,
    source: "local-parser",
    suggestedPrompts: [
      "Fly to the closest black hole",
      "Where is Andromeda tonight in Earth sky?",
      "Simulate low gravity in Cosmic Mix",
      "Visit the farthest galaxy GN-z11",
    ],
  };
}
