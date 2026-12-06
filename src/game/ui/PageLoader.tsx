export function PageLoader({
  variant = "viewport",
  label = "Loading...",
  compact = false,
}: {
  variant?: "fullscreen" | "viewport" | "inline";
  label?: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center gap-3 py-1.5 text-zinc-400"
      >
        <div className="origin-left scale-[0.42] -my-4 -mr-14">
          <div className="loader" aria-hidden="true" />
        </div>
        {label ? <span className="font-mono text-[10px] text-zinc-400">{label}</span> : null}
      </div>
    );
  }

  const containerClass =
    variant === "fullscreen"
      ? "fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-[#06070a]"
      : variant === "viewport"
        ? "absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-[#06070a]"
        : "flex min-h-[240px] w-full flex-col items-center justify-center gap-5 py-8";

  return (
    <div role="status" aria-live="polite" className={containerClass}>
      <div className="loader" aria-hidden="true" />
      {label ? (
        <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-zinc-400">
          {label}
        </p>
      ) : null}
    </div>
  );
}
