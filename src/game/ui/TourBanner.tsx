import { ChevronLeft, ChevronRight, Pause, Play, Route, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CosmicTour } from "../data/tours";
import { getCelestialObject } from "../data/catalog";

export function TourBanner({
  tour,
  stopIndex,
  autoAdvance,
  onPrev,
  onNext,
  onToggleAuto,
  onClose,
}: {
  tour: CosmicTour;
  stopIndex: number;
  autoAdvance: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleAuto: () => void;
  onClose: () => void;
}) {
  const stop = tour.stops[stopIndex];
  const obj = stop ? getCelestialObject(stop.objectId) : undefined;
  if (!stop) return null;

  return (
    <div
      aria-label="Active cosmic tour"
      className="search-results pointer-events-auto fixed left-1/2 top-[68px] z-20 hidden w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-white/[0.08] bg-[#0a0c10]/92 px-4 py-2.5 shadow-2xl backdrop-blur-xl md:block"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Route aria-hidden="true" className="size-3.5 shrink-0 text-zinc-300" />
          <span className="truncate font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-100">
            {tour.title}
          </span>
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500">
            {stopIndex + 1} / {tour.stops.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous tour stop"
            disabled={stopIndex <= 0}
            onClick={onPrev}
            className="size-7 text-zinc-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
          >
            <ChevronLeft aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={autoAdvance ? "Pause tour auto-advance" : "Auto-advance tour"}
            title={autoAdvance ? "Pause auto-advance" : "Auto-advance every 6.5s"}
            onClick={onToggleAuto}
            className={`size-7 ${autoAdvance ? "bg-white/[0.1] text-white" : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"}`}
          >
            {autoAdvance ? <Pause aria-hidden="true" className="size-3" /> : <Play aria-hidden="true" className="size-3" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next tour stop"
            disabled={stopIndex >= tour.stops.length - 1}
            onClick={onNext}
            className="size-7 text-zinc-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
          >
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Exit tour"
            onClick={onClose}
            className="size-7 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
          >
            <X aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      </div>

      <p className="mt-1 text-xs leading-4 text-zinc-400">
        {obj ? <span className="font-medium text-zinc-100">{obj.name}: </span> : null}
        <span>{stop.caption}</span>
      </p>

      <div className="mt-2 flex gap-1">
        {tour.stops.map((s, idx) => (
          <span
            key={s.objectId}
            className={`h-0.5 flex-1 rounded-full transition-colors ${
              idx <= stopIndex ? "bg-zinc-200" : "bg-white/[0.1]"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
