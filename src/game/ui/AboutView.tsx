import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, Mail, Send, Sparkles } from "lucide-react";

const CREATOR_GITHUB_URL = "https://github.com/samsupernova";
const CREATOR_LINKEDIN_URL = "https://www.linkedin.com/in/sameer-kumar-9a9b69278/";
const CREATOR_EMAIL = "karnsameer13@gmail.com";

interface CreditEntry {
  name: string;
  detail: string;
  href?: string;
}

const CATALOG_CREDITS: CreditEntry[] = [
  {
    name: "ESA Gaia DR3 & ESASky TAP",
    detail: "Parallaxes, astrometric positions, Gaia G photometry, BP-RP colors, stellar temperatures, and live cone sync.",
    href: "https://sky.esa.int",
  },
  {
    name: "ESA Hipparcos Catalogue",
    detail: "Bright-sky astrometry (1,800 bundled bright stars), B-V color indices, and constellation vertex stars.",
    href: "https://www.cosmos.esa.int/web/hipparcos",
  },
  {
    name: "ESA Planck PSZ2",
    detail: "Sunyaev-Zel'dovich galaxy cluster redshifts, coordinates, and mass estimates (1,094 clusters).",
    href: "https://www.cosmos.esa.int/web/planck",
  },
  {
    name: "GLADE+ Galaxy Catalogue",
    detail: "Nearby Laniakea and deep extragalactic luminosity distances and redshifts.",
    href: "https://glade.elte.hu",
  },
  {
    name: "ESA/Webb & ESA/Hubble Outreach",
    detail: "Deep-space reference imagery and astrophysical target metadata queried via ESASky.",
    href: "https://esawebb.org",
  },
  {
    name: "IAU Constellations & JPL / Standish (1992)",
    detail: "88 official IAU constellation stick figures/boundaries and J2000 secular Solar System ephemerides.",
    href: "https://www.iau.org/public/themes/constellations/",
  },
];

const FEED_CREDITS: CreditEntry[] = [
  {
    name: "Where The ISS At? API",
    detail: "Live International Space Station orbital state vectors with Keplerian propagation fallback.",
    href: "https://wheretheiss.at",
  },
  {
    name: "Spaceflight News API v4 (SNAPI)",
    detail: "Live dispatches and science updates from NASA, ESA, JPL, and spaceflight journalism.",
    href: "https://spaceflightnewsapi.net",
  },
  {
    name: "The Space Devs (Launch Library 2)",
    detail: "Upcoming orbital launch schedule, launch vehicles, pads, and mission overviews.",
    href: "https://thespacedevs.com/llapi",
  },
];

const STACK_CREDITS: Array<{ name: string; href: string }> = [
  { name: "Three.js", href: "https://threejs.org" },
  { name: "React Three Fiber & drei", href: "https://docs.pmnd.rs/react-three-fiber" },
  { name: "TanStack Start & Router", href: "https://tanstack.com/router" },
  { name: "React", href: "https://react.dev" },
  { name: "Supabase", href: "https://supabase.com" },
  { name: "Tailwind CSS", href: "https://tailwindcss.com" },
  { name: "Recharts", href: "https://recharts.org" },
  { name: "Lucide Icons", href: "https://lucide.dev" },
  { name: "Zod", href: "https://zod.dev" },
];

const SUGGESTION_TOPICS = ["Feature Idea", "Astronomy Data", "Bug Report", "General"] as const;

export function AboutView() {
  const [topic, setTopic] = useState<(typeof SUGGESTION_TOPICS)[number]>("Feature Idea");
  const [senderName, setSenderName] = useState("");
  const [message, setMessage] = useState("");
  const [copiedEmail, setCopiedEmail] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard?.writeText(CREATOR_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  }

  function handleSendSuggestion(e: FormEvent) {
    e.preventDefault();
    const cleanMsg = message.trim();
    const who = senderName.trim() ? `From: ${senderName.trim()}\n\n` : "";
    const subject = encodeURIComponent(`[COSMO · ${topic}] Suggestion`);
    const body = encodeURIComponent(`${who}${cleanMsg || "Hi Sameer, here is a suggestion for COSMO:"}`);
    if (typeof window !== "undefined") {
      window.location.href = `mailto:${CREATOR_EMAIL}?subject=${subject}&body=${body}`;
    }
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto bg-[#06070a] px-4 pb-12 pt-[76px] sm:px-8 sm:pt-[84px]">
      <div className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col gap-6">
        {/* Creator Intro Hero */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                About COSMO &middot; Creator &amp; Credits
              </p>
              <h1 className="mt-2.5 font-display text-2xl font-semibold tracking-tight text-white sm:text-[34px] sm:leading-[1.12]">
                Hello! I am Sameer. Welll, EXPLORE!!
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                COSMO is a real-scale interactive observatory built to let anyone seamlessly roam from Solar System worlds and local night skies out across Gaia stars, nebulae, galaxies, and large-scale cosmic structure.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={CREATOR_LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white text-xs font-semibold text-zinc-950 px-3.5 transition-colors hover:bg-zinc-200"
              >
                <span>LinkedIn</span>
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
              <a
                href={CREATOR_GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0d1016] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
              >
                <span>GitHub (samsupernova)</span>
                <ExternalLink aria-hidden="true" className="size-3.5 opacity-70" />
              </a>
              <a
                href={`mailto:${CREATOR_EMAIL}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0d1016] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
              >
                <Mail aria-hidden="true" className="size-3.5 text-zinc-400" />
                <span>{CREATOR_EMAIL}</span>
              </a>
            </div>
          </div>
        </section>

        {/* Suggest Us + Open Data Credits Split */}
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          {/* Suggest Us Card */}
          <section className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-6">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles aria-hidden="true" className="size-4 text-zinc-300" />
                <h2 className="font-display text-lg font-semibold text-white">Suggest Us</h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Have a celestial object request, accuracy note, or feature idea? Send a suggestion directly to{" "}
                <a
                  href={`mailto:${CREATOR_EMAIL}`}
                  className="text-zinc-200 underline underline-offset-2 hover:text-white"
                >
                  {CREATOR_EMAIL}
                </a>
                .
              </p>

              <form onSubmit={handleSendSuggestion} className="mt-5 space-y-4">
                <div>
                  <span className="block text-[11px] font-medium text-zinc-400">Topic</span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {SUGGESTION_TOPICS.map((item) => {
                      const active = topic === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setTopic(item)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            active
                              ? "bg-white/[0.12] text-white"
                              : "border border-white/[0.08] bg-[#0d1016] text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="suggest-name" className="block text-[11px] font-medium text-zinc-400">
                    Your name (optional)
                  </label>
                  <input
                    id="suggest-name"
                    type="text"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Observer name"
                    maxLength={60}
                    className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0d1016] px-3 text-xs text-white placeholder:text-zinc-600 focus:border-white/25 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="suggest-message" className="block text-[11px] font-medium text-zinc-400">
                    Suggestion
                  </label>
                  <textarea
                    id="suggest-message"
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share features, stars, catalogs, or UX feedback..."
                    className="w-full resize-none rounded-lg border border-white/[0.1] bg-[#0d1016] px-3 py-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-600 focus:border-white/25 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    <Send className="size-3.5" />
                    <span>Email Suggestion</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    title="Copy email address"
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0d1016] px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="size-3.5 text-emerald-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        <span>Copy email</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            <div className="mt-6 border-t border-white/[0.07] pt-4 text-xs text-zinc-500">
              Direct contact:{" "}
              <a href={`mailto:${CREATOR_EMAIL}`} className="font-mono text-zinc-300 hover:text-white hover:underline">
                {CREATOR_EMAIL}
              </a>
            </div>
          </section>

          {/* Scientific Archives & Open-Source Credits */}
          <div className="space-y-6">
            <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-6">
              <h2 className="font-display text-lg font-semibold text-white">
                Astronomical Catalogs &amp; Ephemerides
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Real positions, photometry, and physical constants powered by open scientific archives.
              </p>

              <div className="mt-4 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0d1016]">
                {CATALOG_CREDITS.map((item) => (
                  <div key={item.name} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100">{item.name}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{item.detail}</p>
                    </div>
                    {item.href ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${item.name}`}
                        className="mt-0.5 shrink-0 text-zinc-500 transition-colors hover:text-white"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-6">
              <h2 className="font-display text-lg font-semibold text-white">
                Live Feeds &amp; Open-Source Stack
              </h2>
              <div className="mt-4 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0d1016]">
                {FEED_CREDITS.map((item) => (
                  <div key={item.name} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100">{item.name}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{item.detail}</p>
                    </div>
                    {item.href ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${item.name}`}
                        className="mt-0.5 shrink-0 text-zinc-500 transition-colors hover:text-white"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {STACK_CREDITS.map((lib) => (
                  <a
                    key={lib.name}
                    href={lib.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0d1016] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                  >
                    <span>{lib.name}</span>
                    <ExternalLink aria-hidden="true" className="size-2.5 opacity-55" />
                  </a>
                ))}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
          <Link to="/" className="text-zinc-400 transition-colors hover:text-white">
            &larr; Back to 3D Universe
          </Link>
          <a
            href={CREATOR_GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 transition-colors hover:text-white"
          >
            <span>&copy; samsupernova</span>
            <ExternalLink aria-hidden="true" className="size-2.5 opacity-60" />
          </a>
        </footer>
      </div>
    </div>
  );
}
