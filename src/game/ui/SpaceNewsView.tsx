import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractMentionedCatalogObjects } from "../ai/localCopilotFallback";
import { CopyrightLink } from "./CopyrightLink";
import { PageLoader } from "./PageLoader";
import {
  fetchSpaceNewsBundle,
  formatRelativeSpaceDate,
  type SpaceNewsBundle,
  type SpaceNewsItem,
} from "../data/spaceNewsService";

type NewsFilter = "all" | "agencies" | "science" | "blogs";

function isAgencySource(site: string): boolean {
  const s = site.toLowerCase();
  return (
    s.includes("nasa") ||
    s.includes("esa") ||
    s.includes("european") ||
    s.includes("jaxa") ||
    s.includes("jpl")
  );
}

function isScienceSource(item: SpaceNewsItem): boolean {
  const text = `${item.title} ${item.summary} ${item.newsSite}`.toLowerCase();
  return (
    isAgencySource(item.newsSite) ||
    text.includes("webb") ||
    text.includes("jwst") ||
    text.includes("hubble") ||
    text.includes("gaia") ||
    text.includes("euclid") ||
    text.includes("galaxy") ||
    text.includes("exoplanet") ||
    text.includes("mars") ||
    text.includes("asteroid") ||
    text.includes("black hole")
  );
}

export function SpaceNewsView({
  onSelectSpaceObject,
}: {
  onSelectSpaceObject?: (id: string) => void;
} = {}) {
  const [bundle, setBundle] = useState<SpaceNewsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<NewsFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadNews = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchSpaceNewsBundle(force);
      setBundle(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not reach live space news feeds.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadNews(false);
  }, [loadNews]);

  const filteredItems = useMemo(() => {
    if (!bundle) return [];
    const q = searchQuery.trim().toLowerCase();
    return bundle.items.filter((item) => {
      if (filter === "agencies" && !isAgencySource(item.newsSite)) return false;
      if (filter === "science" && !isScienceSource(item)) return false;
      if (filter === "blogs" && item.category !== "blog") return false;
      if (!q) return true;
      return `${item.title} ${item.summary} ${item.newsSite}`.toLowerCase().includes(q);
    });
  }, [bundle, filter, searchQuery]);

  const leadItem = filteredItems[0] ?? null;
  const gridItems = filteredItems.slice(1);

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto bg-[#06070a] px-4 pb-12 pt-[76px] sm:px-8 sm:pt-[84px]">
      <div className="mx-auto w-full max-w-[1360px] space-y-6">
        {/* Header Bar */}
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 sm:flex-row sm:items-center sm:p-6">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              Space & Astronomy Dispatch
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Cosmic News & Mission Log
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              {bundle?.sourceNote ?? "Fetching dispatches from NASA, ESA, JPL, SpaceNews, and global mission logs..."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[210px] flex-1 sm:w-64 sm:flex-none">
              <Search aria-hidden="true" className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter headlines..."
                aria-label="Filter space news"
                className="h-9 border-white/[0.09] bg-white/[0.03] pl-8 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadNews(true)}
              className="flex h-9 items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-medium text-zinc-100 transition-colors hover:border-white/25 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <RefreshCw aria-hidden="true" className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Updating..." : "Refresh"}</span>
            </button>
          </div>
        </section>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all" as const, label: "All Dispatches" },
            { id: "agencies" as const, label: "Agencies" },
            { id: "science" as const, label: "Webb · Gaia · Science" },
            { id: "blogs" as const, label: "Mission Blogs" },
          ].map(({ id, label }) => {
            const active = filter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-white/[0.12] text-white"
                    : "border border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {label}
              </button>
            );
          })}
          {bundle ? (
            <span className="ml-auto font-mono text-[10px] tabular-nums text-zinc-500">
              {filteredItems.length} dispatches
            </span>
          ) : null}
        </div>

        {/* Upcoming Launches Strip */}
        {bundle && bundle.launches.length > 0 ? (
          <section aria-label="Upcoming orbital launches" className="space-y-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              Global Launch Manifest
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {bundle.launches.slice(0, 6).map((launch) => (
                <div
                  key={launch.id}
                  className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#0a0c10] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate font-mono text-[9.5px] uppercase text-zinc-500">
                      {launch.provider}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                        launch.statusAbbrev === "Go" || launch.statusAbbrev === "Success"
                          ? "bg-emerald-400/10 text-emerald-300"
                          : "bg-amber-300/10 text-amber-200"
                      }`}
                    >
                      {launch.statusAbbrev} · {formatRelativeSpaceDate(launch.net)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-1 font-display text-sm font-semibold text-zinc-100">
                    {launch.name}
                  </p>
                  <p className="mt-1 truncate font-mono text-[10px] text-zinc-500">
                    {launch.padLocation}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Loading / Error State */}
        {loading && !bundle ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0a0c10]">
            <PageLoader variant="inline" label="Fetching live space dispatches..." />
          </div>
        ) : null}

        {errorMsg && !bundle ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#0a0c10] p-10 text-center">
            <AlertCircle aria-hidden="true" className="size-8 text-rose-300" />
            <h2 className="mt-3 font-display text-lg font-semibold text-white">Live feed unavailable</h2>
            <p className="mt-1 max-w-md text-xs text-zinc-400">{errorMsg}</p>
            <Button type="button" onClick={() => void loadNews(true)} className="mt-4 bg-zinc-100 text-zinc-950 hover:bg-white">
              Retry Live Fetch
            </Button>
          </div>
        ) : null}

        {/* Lead Featured Story */}
        {leadItem ? (
          <article className="overflow-hidden rounded-xl border border-white/[0.09] bg-[#0a0c10]">
            <div className="grid md:grid-cols-[1.2fr_1fr]">
              <div className="relative min-h-[220px] bg-[#050608]">
                {leadItem.imageUrl ? (
                  <img
                    src={leadItem.imageUrl}
                    alt={leadItem.title}
                    className="h-full max-h-[360px] w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[220px] items-center justify-center text-zinc-600">
                    <Newspaper className="size-10 opacity-40" />
                  </div>
                )}
              </div>
              <div className="flex flex-col justify-between p-5 sm:p-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className="rounded border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 uppercase text-zinc-200">
                      {leadItem.newsSite}
                    </span>
                    <span className="text-zinc-500">
                      {formatRelativeSpaceDate(leadItem.publishedAt)}
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-xl font-semibold leading-snug tracking-tight text-white sm:text-2xl">
                    {leadItem.title}
                  </h2>
                  <p className="mt-3 line-clamp-5 text-sm leading-6 text-zinc-400">
                    {leadItem.summary}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onSelectSpaceObject
                      ? extractMentionedCatalogObjects(`${leadItem.title} ${leadItem.summary}`, 3).map((obj) => (
                          <button
                            key={obj.id}
                            type="button"
                            onClick={() => onSelectSpaceObject(obj.id)}
                            className="rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 font-mono text-[9.5px] uppercase text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                          >
                            3D: {obj.name}
                          </button>
                        ))
                      : null}
                  </div>
                  <a
                    href={leadItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
                  >
                    Read Full Story
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </article>
        ) : null}

        {/* Article Grid */}
        {gridItems.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gridItems.map((item) => (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0c10] transition-colors hover:border-white/[0.18]"
              >
                <div className="relative h-44 bg-[#050608]">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-zinc-700">
                      <Newspaper className="size-8" />
                    </div>
                  )}
                  <span className="absolute left-3 top-3 rounded border border-white/[0.12] bg-[#07080c]/88 px-2 py-0.5 font-mono text-[9px] uppercase text-zinc-200 backdrop-blur-sm">
                    {item.newsSite}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <p className="font-mono text-[9.5px] uppercase text-zinc-500">
                      {formatRelativeSpaceDate(item.publishedAt)} · {item.category}
                    </p>
                    <h3 className="mt-1.5 line-clamp-2 font-display text-base font-semibold leading-snug text-white">
                      {item.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-xs leading-5 text-zinc-400">
                      {item.summary}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <div className="flex flex-wrap gap-1">
                      {onSelectSpaceObject
                        ? extractMentionedCatalogObjects(`${item.title} ${item.summary}`, 2).map((obj) => (
                            <button
                              key={obj.id}
                              type="button"
                              onClick={() => onSelectSpaceObject(obj.id)}
                              className="rounded border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 font-mono text-[9px] uppercase text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                            >
                              {obj.name}
                            </button>
                          ))
                        : null}
                    </div>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 underline-offset-4 hover:text-white hover:underline"
                    >
                      Open Dispatch
                      <ExternalLink aria-hidden="true" className="size-3" />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
          <span>COSMO Observatory</span>
          <CopyrightLink />
        </footer>
      </div>
    </div>
  );
}
