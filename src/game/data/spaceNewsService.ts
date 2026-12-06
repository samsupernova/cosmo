// Live Space News & Upcoming Orbital Launch Fetcher
// Sources:
//   1. Spaceflight News API v4 (SNAPI: https://api.spaceflightnewsapi.net/v4/) - NASA, ESA, SpaceNews, Ars, JPL, etc.
//   2. The Space Devs Launch Library 2.2 (https://ll.thespacedevs.com/2.2.0/launch/upcoming/)

export interface SpaceNewsItem {
  id: string;
  title: string;
  url: string;
  imageUrl: string | null;
  newsSite: string;
  summary: string;
  publishedAt: string;
  category: "article" | "blog";
  featured: boolean;
}

export interface UpcomingLaunchItem {
  id: string;
  name: string;
  net: string;
  statusAbbrev: string;
  provider: string;
  padLocation: string;
  missionSummary: string;
}

export interface SpaceNewsBundle {
  items: SpaceNewsItem[];
  launches: UpcomingLaunchItem[];
  fetchedAtMs: number;
  sourceNote: string;
}

const SNAPI_BASE = "https://api.spaceflightnewsapi.net/v4";
const LL2_UPCOMING = "https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=6";
const CACHE_KEY = "europa_space_news_v1";
const ARTICLE_CACHE_MS = 180_000; // 3 min
const LAUNCH_CACHE_MS = 600_000; // 10 min

interface SnapiRaw {
  id: number;
  title: string;
  url: string;
  image_url?: string | null;
  news_site?: string;
  summary?: string;
  published_at: string;
  featured?: boolean;
}

interface Ll2Raw {
  id: string;
  name: string;
  net: string;
  status?: { abbrev?: string };
  launch_service_provider?: { name?: string };
  pad?: { location?: { name?: string } };
  mission?: { description?: string };
}

let memoryBundle: SpaceNewsBundle | null = null;
let memoryLaunchesAtMs = 0;

function mapSnapi(list: SnapiRaw[], category: "article" | "blog"): SpaceNewsItem[] {
  return list.map((raw) => ({
    id: `${category}-${raw.id}`,
    title: raw.title,
    url: raw.url,
    imageUrl: raw.image_url ?? null,
    newsSite: raw.news_site?.trim() || "Space Dispatch",
    summary: raw.summary?.trim() || "",
    publishedAt: raw.published_at,
    category,
    featured: Boolean(raw.featured),
  }));
}

export function formatRelativeSpaceDate(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffSec = Math.round((nowMs - ts) / 1000);
  if (diffSec < 0) {
    // Future (e.g. launch NET)
    const aheadHrs = Math.round(Math.abs(diffSec) / 3600);
    if (aheadHrs < 1) return `T−${Math.max(1, Math.round(Math.abs(diffSec) / 60))}m`;
    if (aheadHrs < 48) return `T−${aheadHrs}h`;
    return `T−${Math.round(aheadHrs / 24)}d`;
  }
  if (diffSec < 3600) return `${Math.max(1, Math.round(diffSec / 60))}m ago`;
  const hrs = Math.round(diffSec / 3600);
  if (hrs < 36) return `${hrs}h ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function loadSessionCache(): SpaceNewsBundle | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpaceNewsBundle;
    if (!Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSessionCache(bundle: SpaceNewsBundle): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(bundle));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchSpaceNewsBundle(forceRefresh = false): Promise<SpaceNewsBundle> {
  const now = Date.now();
  const cached = memoryBundle ?? loadSessionCache();
  if (!forceRefresh && cached && now - cached.fetchedAtMs < ARTICLE_CACHE_MS && cached.items.length > 0) {
    memoryBundle = cached;
    return cached;
  }

  const [articlesRes, blogsRes] = await Promise.all([
    fetch(`${SNAPI_BASE}/articles/?limit=24`),
    fetch(`${SNAPI_BASE}/blogs/?limit=8`),
  ]);

  if (!articlesRes.ok) {
    throw new Error(`Space news API responded with HTTP ${articlesRes.status}`);
  }

  const articlesJson = (await articlesRes.json()) as { results?: SnapiRaw[] };
  const blogsJson = blogsRes.ok ? ((await blogsRes.json()) as { results?: SnapiRaw[] }) : { results: [] };

  const merged = [
    ...mapSnapi(articlesJson.results ?? [], "article"),
    ...mapSnapi(blogsJson.results ?? [], "blog"),
  ].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  // Fetch Launch Library 2 at most every 10 minutes to respect anonymous IP quota
  let launches: UpcomingLaunchItem[] = cached?.launches ?? [];
  if (now - memoryLaunchesAtMs > LAUNCH_CACHE_MS || launches.length === 0) {
    try {
      const lRes = await fetch(LL2_UPCOMING);
      if (lRes.ok) {
        const lJson = (await lRes.json()) as { results?: Ll2Raw[] };
        launches = (lJson.results ?? []).map((x) => ({
          id: x.id,
          name: x.name,
          net: x.net,
          statusAbbrev: x.status?.abbrev ?? "Scheduled",
          provider: x.launch_service_provider?.name ?? "Launch Provider",
          padLocation: x.pad?.location?.name ?? "Orbital Pad",
          missionSummary: x.mission?.description ?? "",
        }));
        memoryLaunchesAtMs = now;
      }
    } catch {
      // Keep cached launches if Launch Library throttles temporarily
    }
  }

  const bundle: SpaceNewsBundle = {
    items: merged,
    launches,
    fetchedAtMs: now,
    sourceNote: "Spaceflight News API v4 (NASA · ESA · SpaceNews · JPL) & Launch Library 2",
  };
  memoryBundle = bundle;
  saveSessionCache(bundle);
  return bundle;
}
