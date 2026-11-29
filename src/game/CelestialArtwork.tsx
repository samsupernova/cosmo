import type { CelestialKind, CelestialObject } from "./data/catalog";

const ARTWORK_CLASSES: Record<CelestialKind, string> = {
  planet: "celestial-artwork--planet",
  exoplanet: "celestial-artwork--exoplanet",
  star: "celestial-artwork--star",
  nebula: "celestial-artwork--nebula",
  "neutron star": "celestial-artwork--neutron-star",
  "black hole": "celestial-artwork--black-hole",
  galaxy: "celestial-artwork--galaxy",
  cluster: "celestial-artwork--cluster",
  supercluster: "celestial-artwork--supercluster",
  signal: "celestial-artwork--signal",
};

function CelestialForm({ kind, gradientId }: { kind: CelestialKind; gradientId: string }) {
  return (
    <>
      {kind === "planet" || kind === "exoplanet" ? (
        <>
          <ellipse cx="140" cy="80" rx="65" ry="22" fill="none" opacity="0.57" stroke="var(--art-accent)" strokeWidth="1.4" />
          <circle cx="140" cy="79" r="34" fill={`url(#${gradientId}-core)`} />
          <path d="M109 73c13 4 41 5 61 0M112 87c14-4 36-4 56 1" fill="none" opacity="0.36" stroke="var(--art-primary)" strokeWidth="1.3" />
        </>
      ) : null}
      {kind === "star" ? (
        <>
          <circle cx="140" cy="79" r="50" fill="url(#celestial-halo)" opacity="0.45" />
          <circle cx="140" cy="79" r="20" fill={`url(#${gradientId}-core)`} />
          <path d="M140 25v108M86 79h108M102 41l76 76m0-76-76 76" opacity="0.46" stroke="var(--art-primary)" strokeWidth="1.3" />
        </>
      ) : null}
      {kind === "nebula" ? (
        <>
          <ellipse cx="111" cy="74" rx="59" ry="28" fill="var(--art-secondary)" opacity="0.38" transform="rotate(-22 111 74)" />
          <ellipse cx="158" cy="86" rx="57" ry="25" fill="var(--art-primary)" opacity="0.46" transform="rotate(26 158 86)" />
          <circle cx="142" cy="80" r="11" fill="var(--art-accent)" opacity="0.85" />
        </>
      ) : null}
      {kind === "neutron star" ? (
        <>
          <ellipse cx="140" cy="78" rx="76" ry="18" fill="none" opacity="0.52" stroke="var(--art-primary)" strokeWidth="2" />
          <circle cx="140" cy="79" r="11" fill={`url(#${gradientId}-core)`} />
          <path d="m94 44 14 25m64 18 15 27" opacity="0.68" stroke="var(--art-accent)" strokeWidth="2" />
        </>
      ) : null}
      {kind === "black hole" ? (
        <>
          <ellipse cx="140" cy="80" rx="69" ry="17" fill="none" opacity="0.64" stroke="var(--art-secondary)" strokeWidth="10" />
          <ellipse cx="140" cy="80" rx="47" ry="9" fill="none" opacity="0.9" stroke="var(--art-accent)" strokeWidth="2" />
          <circle cx="140" cy="79" r="22" fill="var(--void)" />
          <circle cx="140" cy="79" r="28" fill="none" opacity="0.68" stroke="var(--art-primary)" strokeWidth="1.4" />
        </>
      ) : null}
      {kind === "galaxy" ? (
        <>
          <ellipse cx="140" cy="80" rx="83" ry="20" fill="none" opacity="0.46" stroke="var(--art-secondary)" strokeWidth="1.2" />
          <path d="M140 80c-14-26-52-30-63-7s15 39 38 29 44-34 75-24c24 8 19 29-1 35" fill="none" opacity="0.88" stroke="var(--art-primary)" strokeWidth="3" />
          <path d="M140 80c10 24 48 30 63 8s-14-39-37-29-44 35-75 24c-25-8-20-29 1-35" fill="none" opacity="0.65" stroke="var(--art-accent)" strokeWidth="2" />
          <circle cx="140" cy="80" r="9" fill="var(--art-primary)" />
        </>
      ) : null}
      {kind === "cluster" || kind === "supercluster" ? (
        <>
          <path d="m69 100 52-40 37 35 48-38m-137 5 83 63 51-45" fill="none" opacity="0.46" stroke="var(--art-secondary)" strokeWidth="1" />
          <circle cx="69" cy="100" r="8" fill="var(--art-accent)" />
          <circle cx="121" cy="60" r="9" fill="var(--art-primary)" />
          <circle cx="158" cy="95" r="10" fill="var(--art-secondary)" />
          <circle cx="206" cy="57" r="7" fill="var(--art-primary)" />
          <circle cx="69" cy="62" r="6" fill="var(--art-secondary)" />
          <circle cx="152" cy="125" r="6" fill="var(--art-accent)" />
        </>
      ) : null}
      {kind === "signal" ? (
        <>
          <path d="M47 80h49l16-18 25 36 21-33 18 15h61" fill="none" opacity="0.89" stroke="var(--art-primary)" strokeWidth="2.5" />
          <circle cx="140" cy="80" r="34" fill="none" opacity="0.28" stroke="var(--art-accent)" />
          <circle cx="140" cy="80" r="6" fill="var(--art-secondary)" />
        </>
      ) : null}
    </>
  );
}

export function CelestialArtwork({ object }: { object: CelestialObject }) {
  const gradientId = `celestial-${object.id}`;

  return (
    <div
      aria-label={`Illustration of ${object.name}`}
      className={`celestial-artwork ${ARTWORK_CLASSES[object.kind]} relative h-full w-full overflow-hidden rounded-md`}
      role="img"
    >
      <svg aria-hidden="true" viewBox="0 0 280 160" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`${gradientId}-core`}>
            <stop offset="0%" stopColor="var(--art-primary)" stopOpacity="0.92" />
            <stop offset="48%" stopColor="var(--art-secondary)" stopOpacity="0.54" />
            <stop offset="100%" stopColor="var(--art-secondary)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${gradientId}-halo`}>
            <stop offset="0%" stopColor="var(--art-secondary)" stopOpacity="0.7" />
            <stop offset="100%" stopColor="var(--art-secondary)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="140" cy="80" r="68" fill={`url(#${gradientId}-halo)`} />
        <g transform="translate(0 1)">
          <CelestialForm kind={object.kind} gradientId={gradientId} />
        </g>
      </svg>
      <span className="absolute bottom-2.5 left-3 font-mono text-[9px] uppercase text-muted-foreground">
        Illustrative sky study
      </span>
    </div>
  );
}