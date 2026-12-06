import type { CelestialKind, CelestialObject } from "./data/catalog";

const ARTWORK_CLASSES: Record<CelestialKind, string> = {
  planet: "celestial-artwork--planet",
  moon: "celestial-artwork--moon",
  "dwarf planet": "celestial-artwork--dwarf-planet",
  exoplanet: "celestial-artwork--exoplanet",
  star: "celestial-artwork--star",
  nebula: "celestial-artwork--nebula",
  "neutron star": "celestial-artwork--neutron-star",
  "black hole": "celestial-artwork--black-hole",
  galaxy: "celestial-artwork--galaxy",
  cluster: "celestial-artwork--cluster",
  supercluster: "celestial-artwork--supercluster",
  constellation: "celestial-artwork--constellation",
  spacecraft: "celestial-artwork--spacecraft",
  signal: "celestial-artwork--signal",
  "asteroid belt": "celestial-artwork--asteroid-belt",
};

// Per-object overrides for specific planet colours
const PLANET_ARTWORK: Record<string, { body: string; band1: string; band2: string; atmo: string; ring?: string }> = {
  mercury: { body: "#b5a99a", band1: "#a09082", band2: "#c0b4a8", atmo: "#c8bfb2" },
  venus: { body: "#e8d5a3", band1: "#d4b97c", band2: "#f0e4be", atmo: "#f5e8c8" },
  earth: { body: "#2f7ec4", band1: "#3ba861", band2: "#1a5e9e", atmo: "#70c0f0" },
  moon: { body: "#c0b8b0", band1: "#a8a098", band2: "#d0c8c0", atmo: "#d8d4ce" },
  mars: { body: "#c1440e", band1: "#8a3008", band2: "#d4604a", atmo: "#e06030" },
  jupiter: { body: "#c88b5a", band1: "#8a4820", band2: "#e0aa7a", atmo: "#e8b880" },
  saturn: { body: "#e4c27a", band1: "#c0963a", band2: "#f4d890", atmo: "#f8e8a8", ring: "#d8b060" },
  uranus: { body: "#7de8e8", band1: "#50c8cc", band2: "#a0f4f4", atmo: "#b0f8f8" },
  neptune: { body: "#3f54ba", band1: "#2a3c9c", band2: "#6070e0", atmo: "#7888e8" },
  pluto: { body: "#c8beb0", band1: "#a8a090", band2: "#dedad2", atmo: "#e8e0d8" },
};

function defs(id: string) {
  return (
    <defs>
      <radialGradient id={`${id}-core`} cx="40%" cy="35%">
        <stop offset="0%" stopColor="var(--art-primary)" stopOpacity="1" />
        <stop offset="55%" stopColor="var(--art-secondary)" stopOpacity="0.72" />
        <stop offset="100%" stopColor="var(--art-secondary)" stopOpacity="0.08" />
      </radialGradient>
      <radialGradient id={`${id}-glow`} cx="50%" cy="50%">
        <stop offset="0%" stopColor="var(--art-primary)" stopOpacity="0.55" />
        <stop offset="100%" stopColor="var(--art-primary)" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-atmo`} cx="50%" cy="50%">
        <stop offset="0%" stopColor="var(--art-accent)" stopOpacity="0" />
        <stop offset="78%" stopColor="var(--art-accent)" stopOpacity="0.12" />
        <stop offset="100%" stopColor="var(--art-accent)" stopOpacity="0.4" />
      </radialGradient>
      <filter id={`${id}-blur`}>
        <feGaussianBlur stdDeviation="2.5" />
      </filter>
      <filter id={`${id}-softblur`}>
        <feGaussianBlur stdDeviation="4" />
      </filter>
    </defs>
  );
}

// ─── Planet: specific per-object rendering ────────────────────────────────────
function PlanetForm({ objectId, gradientId }: { objectId: string; gradientId: string }) {
  const p = PLANET_ARTWORK[objectId];
  const cx = 140;
  const cy = 80;
  const r = 44;

  if (!p) {
    // Generic planet
    return (
      <>
        <circle cx={cx} cy={cy} r={r + 10} fill={`url(#${gradientId}-glow)`} filter={`url(#${gradientId}-blur)`} />
        <circle cx={cx} cy={cy} r={r} fill={`url(#${gradientId}-core)`} />
        <circle cx={cx} cy={cy} r={r} fill={`url(#${gradientId}-atmo)`} />
      </>
    );
  }

  const isSaturn = objectId === "saturn";
  const isGasGiant = ["jupiter", "saturn"].includes(objectId);
  const isIceGiant = ["uranus", "neptune"].includes(objectId);

  return (
    <>
      {/* Background glow */}
      <circle cx={cx} cy={cy} r={r + 18} fill={p.atmo} opacity={0.18} filter={`url(#${gradientId}-blur)`} />

      {/* Saturn's rings — behind planet */}
      {isSaturn && (
        <>
          <ellipse cx={cx} cy={cy} rx={r + 42} ry={10} fill="none" stroke={p.ring} strokeWidth="10" opacity="0.5" />
          <ellipse cx={cx} cy={cy} rx={r + 54} ry={13} fill="none" stroke={p.ring} strokeWidth="6" opacity="0.28" />
          <ellipse cx={cx} cy={cy} rx={r + 60} ry={14} fill="none" stroke={p.ring} strokeWidth="3" opacity="0.16" />
        </>
      )}
      {/* Uranus thin rings */}
      {objectId === "uranus" && (
        <ellipse cx={cx} cy={cy} rx={r + 22} ry={r + 2} fill="none" stroke={p.atmo} strokeWidth="2.5" opacity="0.35" transform="rotate(-10, 140, 80)" />
      )}

      {/* Planet body */}
      <defs>
        <radialGradient id={`${gradientId}-pcore`} cx="38%" cy="32%">
          <stop offset="0%" stopColor={p.atmo} />
          <stop offset="50%" stopColor={p.body} />
          <stop offset="100%" stopColor={p.band1} />
        </radialGradient>
        <clipPath id={`${gradientId}-clip`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${gradientId}-pcore)`} />

      {/* Band stripes for gas/ice giants */}
      {(isGasGiant || isIceGiant) &&
        [-26, -16, -6, 4, 14, 24].map((dy, i) => (
          <rect
            key={i}
            x={cx - r}
            y={cy + dy - 3}
            width={r * 2}
            height={5 + (i % 3) * 2}
            fill={i % 2 === 0 ? p.band1 : p.band2}
            opacity={0.22 + (i % 3) * 0.06}
            clipPath={`url(#${gradientId}-clip)`}
          />
        ))}

      {/* Earth continents */}
      {objectId === "earth" && (
        <g clipPath={`url(#${gradientId}-clip)`} opacity="0.75">
          <path d="M110 60 l18-8 l12 4 l-4 14 l-20 2z" fill="#3ba861" />
          <path d="M140 55 l22-4 l8 10 l-6 12 l-18 2 l-8-8z" fill="#3ba861" />
          <path d="M118 85 l14-4 l10 8 l-8 10 l-16-2z" fill="#3ba861" opacity="0.85" />
          <path d="M148 85 l12 2 l4 12 l-14 4 l-6-10z" fill="#3ba861" opacity="0.65" />
        </g>
      )}

      {/* Mars polar caps and dust */}
      {objectId === "mars" && (
        <g clipPath={`url(#${gradientId}-clip)`}>
          <ellipse cx={cx} cy={cy - r + 8} rx={14} ry={6} fill="white" opacity="0.55" />
          <ellipse cx={cx} cy={cy + r - 10} rx={8} ry={4} fill="white" opacity="0.3" />
          <circle cx={cx - 15} cy={cy - 5} r={12} fill={p.band1} opacity="0.3" />
        </g>
      )}

      {/* Terminator (day/night) shadow */}
      <defs>
        <linearGradient id={`${gradientId}-term`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#000020" stopOpacity="0.5" />
          <stop offset="45%" stopColor="#000020" stopOpacity="0.1" />
          <stop offset="55%" stopColor="#000020" stopOpacity="0" />
          <stop offset="100%" stopColor="#000020" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${gradientId}-term)`} />

      {/* Atmosphere rim */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={p.atmo} strokeWidth={5} opacity="0.35" />
      <circle cx={cx} cy={cy} r={r + 2} fill="none" stroke={p.atmo} strokeWidth={4} opacity="0.12" />

      {/* Saturn's rings — in front of planet (bottom half) */}
      {isSaturn && (
        <>
          <ellipse cx={cx} cy={cy + 4} rx={r + 42} ry={10} fill="none" stroke={p.ring} strokeWidth="8" opacity="0.28"
            strokeDasharray={`${Math.PI * (r + 42)} ${Math.PI * (r + 42)}`}
            strokeDashoffset={-Math.PI * (r + 42) / 2}
          />
        </>
      )}
    </>
  );
}

// ─── Star illustration ─────────────────────────────────────────────────────────
function StarForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Outer corona */}
      <circle cx={140} cy={80} r={72} fill={`url(#${gradientId}-glow)`} opacity={0.6} filter={`url(#${gradientId}-softblur)`} />
      {/* Mid corona */}
      <circle cx={140} cy={80} r={48} fill="var(--art-secondary)" opacity={0.22} filter={`url(#${gradientId}-blur)`} />
      {/* Photosphere */}
      <circle cx={140} cy={80} r={28} fill={`url(#${gradientId}-core)`} />
      {/* Convection cell texture */}
      {[...Array(6)].map((_, i) => {
        const angle = (i / 6) * Math.PI * 2;
        const dist = 14 + (i % 2) * 6;
        return (
          <circle
            key={i}
            cx={140 + Math.cos(angle) * dist}
            cy={80 + Math.sin(angle) * dist}
            r={5 + (i % 3) * 2}
            fill="var(--art-primary)"
            opacity={0.18}
          />
        );
      })}
      {/* Spikes / rays */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x1 = 140 + Math.cos(rad) * 32;
        const y1 = 80 + Math.sin(rad) * 32;
        const x2 = 140 + Math.cos(rad) * (52 + (deg % 90 === 0 ? 14 : 6));
        const y2 = 80 + Math.sin(rad) * (52 + (deg % 90 === 0 ? 14 : 6));
        return (
          <line
            key={deg}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="var(--art-primary)"
            strokeWidth={deg % 90 === 0 ? 1.8 : 0.9}
            opacity={0.42}
          />
        );
      })}
    </>
  );
}

// ─── Nebula illustration ───────────────────────────────────────────────────────
function NebulaForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Background cloud lobes */}
      <ellipse cx={105} cy={68} rx={72} ry={34} fill="var(--art-secondary)" opacity={0.3}
        transform="rotate(-28, 105, 68)" filter={`url(#${gradientId}-softblur)`} />
      <ellipse cx={168} cy={94} rx={68} ry={30} fill="var(--art-primary)" opacity={0.38}
        transform="rotate(22, 168, 94)" filter={`url(#${gradientId}-blur)`} />
      <ellipse cx={128} cy={56} rx={44} ry={22} fill="var(--art-accent)" opacity={0.28}
        transform="rotate(-15, 128, 56)" filter={`url(#${gradientId}-blur)`} />
      {/* Filaments */}
      <path d="M60 100 Q90 70 140 80 Q185 90 220 60" fill="none" stroke="var(--art-primary)" strokeWidth="2" opacity="0.45" />
      <path d="M70 60 Q100 90 150 85 Q190 80 230 100" fill="none" stroke="var(--art-secondary)" strokeWidth="1.5" opacity="0.35" />
      <path d="M80 85 Q120 65 160 75 Q200 85 240 72" fill="none" stroke="var(--art-accent)" strokeWidth="1" opacity="0.28" />
      {/* Central star */}
      <circle cx={140} cy={80} r={9} fill="white" opacity={0.9} />
      <circle cx={140} cy={80} r={18} fill="var(--art-accent)" opacity={0.4} filter={`url(#${gradientId}-blur)`} />
      {/* Scattered hot stars */}
      {[
        [100, 65], [170, 72], [120, 95], [160, 55], [188, 90],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={2.5 + (i % 2)} fill="white" opacity={0.6 + (i % 3) * 0.1} />
      ))}
    </>
  );
}

// ─── Black hole ────────────────────────────────────────────────────────────────
function BlackHoleForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Background jet glow */}
      <ellipse cx={140} cy={80} rx={12} ry={72} fill="var(--art-secondary)" opacity={0.14} filter={`url(#${gradientId}-softblur)`} />
      {/* Outer accretion disk rings */}
      <ellipse cx={140} cy={84} rx={82} ry={16} fill="none" stroke="var(--art-accent)" strokeWidth="8" opacity="0.2" />
      <ellipse cx={140} cy={83} rx={72} ry={13} fill="none" stroke="var(--art-accent)" strokeWidth="12" opacity="0.3" />
      <ellipse cx={140} cy={82} rx={60} ry={10} fill="none" stroke="var(--art-primary)" strokeWidth="10" opacity="0.42" />
      {/* Bright inner ring */}
      <ellipse cx={140} cy={81} rx={46} ry={7.5} fill="none" stroke="var(--art-secondary)" strokeWidth="5" opacity="0.7" />
      <ellipse cx={140} cy={81} rx={40} ry={6} fill="none" stroke="white" strokeWidth="1.5" opacity="0.55" />
      {/* Photon sphere */}
      <circle cx={140} cy={80} r={28} fill="none" stroke="var(--art-primary)" strokeWidth="1.5" opacity="0.4" />
      {/* Event horizon */}
      <circle cx={140} cy={80} r={22} fill="#05060a" />
      {/* Lensing arc */}
      <ellipse cx={140} cy={80} rx={30} ry={28} fill="none" stroke="var(--art-accent)" strokeWidth="1" opacity="0.3"
        strokeDasharray="6 4" />
    </>
  );
}

// ─── Neutron star ──────────────────────────────────────────────────────────────
function NeutronStarForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Magnetosphere */}
      <ellipse cx={140} cy={80} rx={88} ry={20} fill="none" stroke="var(--art-primary)" strokeWidth="2.2" opacity="0.42" />
      <ellipse cx={140} cy={80} rx={70} ry={14} fill="none" stroke="var(--art-accent)" strokeWidth="1.5" opacity="0.3" />
      {/* Polar beams */}
      <line x1={140} y1={80} x2={140} y2={18} stroke="var(--art-accent)" strokeWidth="3" opacity="0.65" />
      <line x1={140} y1={80} x2={140} y2={142} stroke="var(--art-accent)" strokeWidth="3" opacity="0.65" />
      <ellipse cx={140} cy={18} rx={12} ry={6} fill="var(--art-accent)" opacity="0.5" />
      <ellipse cx={140} cy={142} rx={12} ry={6} fill="var(--art-accent)" opacity="0.5" />
      {/* Core */}
      <circle cx={140} cy={80} r={16} fill={`url(#${gradientId}-core)`} />
      <circle cx={140} cy={80} r={12} fill="white" opacity={0.9} />
      {/* Field lines */}
      {[30, 70, 110, 150, 190, 230, 270, 310].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return (
          <path
            key={deg}
            d={`M${140 + Math.cos(rad) * 16} ${80 + Math.sin(rad) * 16} Q${140 + Math.cos(rad + 0.4) * 56} ${80 + Math.sin(rad + 0.4) * 56} ${140 + Math.cos(rad + 0.8) * 88} ${80 + Math.sin(rad + 0.8) * 20}`}
            fill="none"
            stroke="var(--art-primary)"
            strokeWidth="0.9"
            opacity="0.22"
          />
        );
      })}
    </>
  );
}

// ─── Galaxy ────────────────────────────────────────────────────────────────────
function GalaxyForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Background disc glow */}
      <ellipse cx={140} cy={80} rx={110} ry={24} fill="var(--art-secondary)" opacity={0.1}
        filter={`url(#${gradientId}-softblur)`} />
      {/* Spiral arm 1 */}
      <path
        d="M140 80 C120 55 80 50 60 70 S70 110 100 100 S140 80 160 60 S200 40 220 60"
        fill="none"
        stroke="var(--art-primary)"
        strokeWidth="4"
        opacity="0.75"
      />
      {/* Spiral arm 2 (opposite) */}
      <path
        d="M140 80 C160 105 200 110 220 90 S210 50 180 60 S140 80 120 100 S80 120 60 100"
        fill="none"
        stroke="var(--art-accent)"
        strokeWidth="3"
        opacity="0.55"
      />
      {/* Companion arm wisps */}
      <path
        d="M140 80 C115 70 90 55 75 65 S85 90 110 88"
        fill="none"
        stroke="var(--art-secondary)"
        strokeWidth="1.8"
        opacity="0.38"
      />
      {/* Bar */}
      <rect x={108} y={77} width={64} height={6} rx={3} fill="var(--art-secondary)" opacity="0.4" />
      {/* Core nucleus */}
      <circle cx={140} cy={80} r={16} fill="var(--art-primary)" opacity="0.5" filter={`url(#${gradientId}-blur)`} />
      <circle cx={140} cy={80} r={8} fill="var(--art-primary)" />
      {/* Star clusters in arms */}
      {[[85, 58], [195, 65], [82, 98], [198, 95], [115, 50], [165, 50]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={3 + (i % 2)} fill="var(--art-accent)" opacity={0.5 + (i % 3) * 0.15} />
      ))}
    </>
  );
}

// ─── Cluster / Supercluster ────────────────────────────────────────────────────
function ClusterForm({ gradientId }: { gradientId: string }) {
  const galaxies: Array<[number, number, number, string]> = [
    [140, 80, 9, "var(--art-primary)"],
    [100, 60, 7, "var(--art-secondary)"],
    [175, 65, 8, "var(--art-accent)"],
    [82, 95, 6, "var(--art-primary)"],
    [163, 100, 7, "var(--art-secondary)"],
    [120, 48, 5, "var(--art-accent)"],
    [195, 90, 6, "var(--art-primary)"],
    [60, 75, 5, "var(--art-secondary)"],
    [210, 60, 5, "var(--art-accent)"],
    [145, 115, 6, "var(--art-primary)"],
    [70, 105, 4, "var(--art-secondary)"],
    [200, 110, 4, "var(--art-accent)"],
  ];

  return (
    <>
      {/* Hot intracluster gas */}
      <ellipse cx={140} cy={80} rx={110} ry={72} fill="var(--art-primary)" opacity={0.05}
        filter={`url(#${gradientId}-softblur)`} />
      {/* Filaments */}
      {galaxies.slice(0, 8).map(([x1, y1], i) => {
        const [x2, y2] = galaxies[(i + 2) % galaxies.length]!;
        return (
          <line
            key={i}
            x1={x1} y1={y1} x2={x2} y2={y2}
            stroke="var(--art-secondary)"
            strokeWidth="0.9"
            opacity="0.22"
          />
        );
      })}
      {/* Galaxies */}
      {galaxies.map(([x, y, r, fill], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 1.6} fill={fill} opacity={0.1} />
          <ellipse cx={x} cy={y} rx={r} ry={r * 0.42} fill={fill} transform={`rotate(${i * 25}, ${x}, ${y})`} />
        </g>
      ))}
    </>
  );
}

// ─── Exoplanet ─────────────────────────────────────────────────────────────────
function ExoplanetForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Host star glow (distant) */}
      <circle cx={62} cy={45} r={20} fill="var(--art-accent)" opacity={0.5} filter={`url(#${gradientId}-blur)`} />
      <circle cx={62} cy={45} r={10} fill="white" opacity={0.8} />
      {/* Light ray */}
      <line x1={72} y1={50} x2={110} y2={70} stroke="var(--art-accent)" strokeWidth="1.2" opacity="0.3"
        strokeDasharray="4 3" />
      {/* Planet */}
      <circle cx={152} cy={82} r={34} fill="var(--art-secondary)" opacity={0.15} filter={`url(#${gradientId}-blur)`} />
      <circle cx={152} cy={82} r={28} fill={`url(#${gradientId}-core)`} />
      {/* Band stripes — unknown world */}
      {[-10, 0, 10].map((dy, i) => (
        <rect key={i} x={124} y={82 + dy - 2.5} width={56} height={4} fill="var(--art-primary)"
          opacity={0.15 + i * 0.04}
          clipPath={`url(#${gradientId}-clip)`}
        />
      ))}
      <defs>
        <clipPath id={`${gradientId}-clip`}><circle cx={152} cy={82} r={28} /></clipPath>
      </defs>
      {/* Terminator */}
      <defs>
        <linearGradient id={`${gradientId}-term`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#000020" stopOpacity="0.55" />
          <stop offset="40%" stopColor="#000020" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={152} cy={82} r={28} fill={`url(#${gradientId}-term)`} />
      <circle cx={152} cy={82} r={28} fill="none" stroke="var(--art-accent)" strokeWidth="4" opacity="0.22" />
      {/* Orbital path */}
      <ellipse cx={62} cy={45} rx={112} ry={55} fill="none" stroke="var(--art-primary)" strokeWidth="0.8"
        opacity="0.2" strokeDasharray="6 5" />
    </>
  );
}

// ─── Moon illustration ─────────────────────────────────────────────────────────
function MoonForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      <circle cx={140} cy={80} r={48} fill={`url(#${gradientId}-glow)`} opacity={0.3} filter={`url(#${gradientId}-blur)`} />
      <circle cx={140} cy={80} r={38} fill={`url(#${gradientId}-core)`} />
      {/* Craters */}
      {[
        [122, 64, 10], [158, 72, 7], [130, 95, 9], [152, 97, 5],
        [140, 60, 6], [120, 85, 5], [165, 88, 6],
      ].map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill="none"
          stroke="var(--art-secondary)" strokeWidth="1.5" opacity={0.35 + (i % 3) * 0.1} />
      ))}
      {/* Mare regions */}
      <path d="M124 68 Q135 72 140 78 Q132 84 122 80 Z" fill="var(--art-secondary)" opacity="0.22" />
      <path d="M152 72 Q160 76 158 84 Q152 86 148 80 Z" fill="var(--art-secondary)" opacity="0.18" />
      {/* Terminator */}
      <defs>
        <linearGradient id={`${gradientId}-mterm`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#030508" stopOpacity="0.6" />
          <stop offset="38%" stopColor="#030508" stopOpacity="0.1" />
          <stop offset="50%" stopColor="#030508" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={140} cy={80} r={38} fill={`url(#${gradientId}-mterm)`} />
    </>
  );
}

// ─── Asteroid belt ─────────────────────────────────────────────────────────────
function AsteroidBeltForm({ gradientId }: { gradientId: string }) {
  const rocks = Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2 + i * 0.4;
    const r = 70 + (Math.sin(i * 2.3) * 0.5 + 0.5) * 36;
    return { x: 140 + Math.cos(angle) * r * 0.9, y: 80 + Math.sin(angle) * r * 0.38 };
  });

  return (
    <>
      {/* Sun hint */}
      <circle cx={140} cy={80} r={18} fill="var(--art-accent)" opacity={0.5} filter={`url(#${gradientId}-blur)`} />
      <circle cx={140} cy={80} r={10} fill="var(--art-accent)" opacity={0.85} />
      {/* Belt ring */}
      <ellipse cx={140} cy={80} rx={102} ry={40} fill="none" stroke="var(--art-primary)" strokeWidth="18"
        opacity={0.08} />
      {/* Individual rocks */}
      {rocks.map(({ x, y }, i) => (
        <circle key={i} cx={x} cy={y} r={1.2 + (i % 3) * 0.8} fill="var(--art-secondary)"
          opacity={0.45 + (i % 4) * 0.12} />
      ))}
      {/* Ceres */}
      <circle cx={140 + Math.cos(0.8) * 94 * 0.9} cy={80 + Math.sin(0.8) * 94 * 0.38} r={4.5}
        fill="var(--art-primary)" opacity={0.8} />
    </>
  );
}

// ─── Dwarf planet ──────────────────────────────────────────────────────────────
function DwarfPlanetForm({ objectId, gradientId }: { objectId: string; gradientId: string }) {
  const p = PLANET_ARTWORK[objectId] ?? { body: "#c8beb0", atmo: "#ddd8cc" };
  return (
    <>
      <circle cx={140} cy={80} r={44} fill={p.atmo} opacity={0.15} filter={`url(#${gradientId}-blur)`} />
      <defs>
        <radialGradient id={`${gradientId}-dcore`} cx="38%" cy="32%">
          <stop offset="0%" stopColor={p.atmo} />
          <stop offset="60%" stopColor={p.body} />
          <stop offset="100%" stopColor={p.body} stopOpacity="0.8" />
        </radialGradient>
      </defs>
      <circle cx={140} cy={80} r={34} fill={`url(#${gradientId}-dcore)`} />
      {/* Heart feature for Pluto */}
      {objectId === "pluto" && (
        <path
          d="M128 76 Q140 64 152 76 Q158 84 140 96 Q122 84 128 76z"
          fill="white"
          opacity={0.45}
        />
      )}
      {/* Craters */}
      {[[125, 68, 7], [155, 75, 5], [132, 92, 6], [150, 90, 4]].map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill="none"
          stroke={p.body} strokeWidth="1.5" opacity="0.4" />
      ))}
      {/* Terminator */}
      <defs>
        <linearGradient id={`${gradientId}-dterm`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#030508" stopOpacity="0.5" />
          <stop offset="42%" stopColor="#030508" stopOpacity="0.05" />
          <stop offset="55%" stopColor="#030508" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={140} cy={80} r={34} fill={`url(#${gradientId}-dterm)`} />
    </>
  );
}

// ─── Signal ────────────────────────────────────────────────────────────────────
function SignalForm({ gradientId }: { gradientId: string }) {
  return (
    <>
      {/* Radio wave rings */}
      {[24, 44, 64, 84, 104].map((r, i) => (
        <circle
          key={i}
          cx={140}
          cy={80}
          r={r}
          fill="none"
          stroke="var(--art-primary)"
          strokeWidth="1.4"
          opacity={0.55 - i * 0.09}
          strokeDasharray={i % 2 === 0 ? "none" : "8 5"}
        />
      ))}
      {/* Waveform */}
      <path
        d="M48 80h32l12-22 20 44 16-33 14 22 12-11h56"
        fill="none"
        stroke="var(--art-accent)"
        strokeWidth="2.5"
        opacity="0.85"
      />
      {/* Source */}
      <circle cx={140} cy={80} r={8} fill="var(--art-secondary)" />
      <circle cx={140} cy={80} r={5} fill="white" opacity={0.9} />
      {/* "42" label */}
      <text x={184} y={58} fontFamily="monospace" fontSize="13" fill="var(--art-accent)" opacity="0.7">42</text>
    </>
  );
}

// ─── Constellation ─────────────────────────────────────────────────────────────
function ConstellationForm({ gradientId }: { gradientId: string }) {
  const nodes: Array<[number, number, number]> = [
    [68, 44, 3.2],
    [104, 38, 2.4],
    [130, 72, 3.6],
    [152, 74, 3.4],
    [174, 70, 3.1],
    [194, 42, 3.8],
    [186, 118, 3.3],
    [106, 116, 2.8],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 7], [4, 6], [7, 6], [0, 2],
  ];
  return (
    <>
      {edges.map(([a, b], i) => {
        const na = nodes[a]!;
        const nb = nodes[b]!;
        return (
          <line
            key={i}
            x1={na[0]}
            y1={na[1]}
            x2={nb[0]}
            y2={nb[1]}
            stroke="var(--art-secondary)"
            strokeWidth="1.2"
            opacity="0.48"
          />
        );
      })}
      {nodes.map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 3.2} fill={`url(#${gradientId}-glow)`} opacity="0.45" />
          <circle cx={x} cy={y} r={r} fill="white" opacity="0.92" />
        </g>
      ))}
    </>
  );
}

// ─── Spacecraft ────────────────────────────────────────────────────────────────
function SpacecraftForm() {
  return (
    <>
      <path d="M24 128 Q140 88 256 128" fill="none" stroke="var(--art-secondary)" strokeWidth="1.2" opacity="0.35" strokeDasharray="4 4" />
      <g transform="translate(140 76) rotate(-18)">
        <rect x="-38" y="-13" width="22" height="26" rx="1.5" fill="none" stroke="var(--art-primary)" strokeWidth="1.2" opacity="0.7" />
        <rect x="16" y="-13" width="22" height="26" rx="1.5" fill="none" stroke="var(--art-primary)" strokeWidth="1.2" opacity="0.7" />
        <line x1="-16" y1="0" x2="16" y2="0" stroke="var(--art-accent)" strokeWidth="2.5" opacity="0.85" />
        <rect x="-7" y="-8" width="14" height="16" rx="2" fill="var(--art-accent)" opacity="0.9" />
      </g>
    </>
  );
}

// ─── Render dispatcher ─────────────────────────────────────────────────────────
function CelestialForm({ object, gradientId }: { object: CelestialObject; gradientId: string }) {
  const { kind, id } = object;
  if (kind === "planet") return <PlanetForm objectId={id} gradientId={gradientId} />;
  if (kind === "moon") return <MoonForm gradientId={gradientId} />;
  if (kind === "dwarf planet") return <DwarfPlanetForm objectId={id} gradientId={gradientId} />;
  if (kind === "exoplanet") return <ExoplanetForm gradientId={gradientId} />;
  if (kind === "star") return <StarForm gradientId={gradientId} />;
  if (kind === "nebula") return <NebulaForm gradientId={gradientId} />;
  if (kind === "neutron star") return <NeutronStarForm gradientId={gradientId} />;
  if (kind === "black hole") return <BlackHoleForm gradientId={gradientId} />;
  if (kind === "galaxy") return <GalaxyForm gradientId={gradientId} />;
  if (kind === "cluster" || kind === "supercluster") return <ClusterForm gradientId={gradientId} />;
  if (kind === "constellation") return <ConstellationForm gradientId={gradientId} />;
  if (kind === "spacecraft") return <SpacecraftForm />;
  if (kind === "asteroid belt") return <AsteroidBeltForm gradientId={gradientId} />;
  if (kind === "signal") return <SignalForm gradientId={gradientId} />;
  return null;
}

// ─── Main export ───────────────────────────────────────────────────────────────
export function CelestialArtwork({ object }: { object: CelestialObject }) {
  const gradientId = `celestial-${object.id}`;

  return (
    <div
      aria-label={`Illustration of ${object.name}`}
      className={`celestial-artwork ${ARTWORK_CLASSES[object.kind]} relative h-full w-full overflow-hidden rounded-md`}
      role="img"
    >
      <svg aria-hidden="true" viewBox="0 0 280 160" preserveAspectRatio="xMidYMid slice">
        {defs(gradientId)}
        <g transform="translate(0 1)">
          <CelestialForm object={object} gradientId={gradientId} />
        </g>
      </svg>
      <span className="absolute bottom-2.5 left-3 font-mono text-[9px] uppercase text-muted-foreground">
        Artistic sky study
      </span>
    </div>
  );
}
