import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";

const GITHUB_PROFILE_URL = "https://github.com/samsupernova";

export function CopyrightLink({
  variant = "inline",
  showAbout = true,
  className = "",
}: {
  variant?: "inline" | "pill";
  showAbout?: boolean;
  className?: string;
}) {
  const containerClass =
    variant === "pill"
      ? "inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#090b10]/90 px-2.5 py-1.5 font-mono text-[10px] text-zinc-400 shadow-2xl backdrop-blur-xl"
      : "inline-flex items-center gap-2 font-mono text-[10px] text-zinc-400";

  return (
    <span className={`${containerClass} ${className}`.trim()}>
      {showAbout ? (
        <>
          <Link
            to="/about"
            title="About COSMO, data sources, and credits"
            className="transition-colors hover:text-white"
          >
            About
          </Link>
          <span aria-hidden="true" className="text-white/20">
            &middot;
          </span>
        </>
      ) : null}
      <a
        href={GITHUB_PROFILE_URL}
        target="_blank"
        rel="noopener noreferrer"
        title="samsupernova on GitHub"
        aria-label="Copyright samsupernova on GitHub"
        className="inline-flex items-center gap-1 transition-colors hover:text-white"
      >
        <span>&copy; samsupernova</span>
        <ExternalLink aria-hidden="true" className="size-2.5 opacity-60" />
      </a>
    </span>
  );
}
