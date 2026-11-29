export type ScaleId = "solar-system" | "milky-way" | "local-group" | "cosmic-web";

export type CelestialKind =
  | "planet"
  | "exoplanet"
  | "star"
  | "nebula"
  | "neutron star"
  | "black hole"
  | "galaxy"
  | "cluster"
  | "supercluster"
  | "signal";

export type CosmicTone = "radiance" | "ember" | "ice" | "rose" | "leaf";

export type CosmicPosition = [number, number, number];

export interface CelestialObject {
  id: string;
  name: string;
  kind: CelestialKind;
  region: string;
  introduction: string;
  description: string;
  distance: string;
  atmosphere: string;
  temperature: string;
  detail: { label: string; value: string };
  note: string;
  tone: CosmicTone;
  scale: Partial<Record<ScaleId, CosmicPosition>>;
  radius?: number;
  secret?: boolean;
}

export const MAP_SCALES: { id: ScaleId; label: string; eyebrow: string }[] = [
  { id: "solar-system", label: "Solar system", eyebrow: "OUR HOME" },
  { id: "milky-way", label: "Milky Way", eyebrow: "OUR GALAXY" },
  { id: "local-group", label: "Local Group", eyebrow: "NEIGHBOURHOOD" },
  { id: "cosmic-web", label: "Cosmic web", eyebrow: "DEEP UNIVERSE" },
];

export const CELESTIAL_OBJECTS: CelestialObject[] = [
  {
    id: "sun",
    name: "The Sun",
    kind: "star",
    region: "Solar system · Orion Arm",
    introduction: "The steady star that keeps our small neighbourhood in motion.",
    description:
      "A G-type main-sequence star, the Sun contains nearly all the mass in our solar system. Its light takes about eight minutes to reach Earth.",
    distance: "8 light-minutes from Earth",
    atmosphere: "Hydrogen · helium",
    temperature: "≈ 5,778 K at the surface",
    detail: { label: "Star class", value: "G2V main sequence" },
    note: "The centre is far hotter than the visible surface.",
    tone: "ember",
    scale: {
      "solar-system": [0, 0, 0],
      "milky-way": [-3.7, -1.35, 0.45],
    },
    radius: 0.35,
  },
  {
    id: "earth",
    name: "Earth",
    kind: "planet",
    region: "Solar system · Orion Arm",
    introduction: "Our pale blue home, turning in the quiet of the Milky Way.",
    description:
      "A rocky world wrapped in liquid water and a protective atmosphere. Every known living thing has shared this small, luminous address for billions of years.",
    distance: "1 AU from the Sun",
    atmosphere: "Nitrogen · oxygen",
    temperature: "≈ 15 °C average",
    detail: { label: "Known moons", value: "1" },
    note: "The only known place where the universe has found a way to look back.",
    tone: "ice",
    scale: {
      "solar-system": [4.1, 0.45, 0.3],
      "milky-way": [-2.9, -1.05, 0.5],
    },
    radius: 0.19,
  },
  {
    id: "proxima-b",
    name: "Proxima Centauri b",
    kind: "exoplanet",
    region: "Alpha Centauri · Centaurus",
    introduction: "The nearest known world beyond our solar system.",
    description:
      "A planet orbiting the red-dwarf star Proxima Centauri. It lies in its star's temperate zone, although powerful stellar flares make its surface conditions uncertain.",
    distance: "4.24 light-years",
    atmosphere: "Not yet confirmed",
    temperature: "≈ 234 K model estimate",
    detail: { label: "Year length", value: "11.2 Earth days" },
    note: "That modelled temperature depends on its atmosphere and whether it can retain one.",
    tone: "rose",
    scale: { "milky-way": [-4.25, 0.25, -0.5] },
    radius: 0.21,
  },
  {
    id: "crab-nebula",
    name: "Crab Nebula",
    kind: "nebula",
    region: "Taurus · Orion Arm",
    introduction: "The expanding remnant of a star witnessed by astronomers in 1054.",
    description:
      "A pulsar powers a tangled cloud of gas and dust. Chinese, Japanese and Arabic records describe the supernova that created it as a new, bright star in the daytime sky.",
    distance: "≈ 6,500 light-years",
    atmosphere: "Ionized gas and dust",
    temperature: "≈ 11,000 K in bright filaments",
    detail: { label: "Supernova recorded", value: "1054 CE" },
    note: "The scene position and size are artistic, not to scale.",
    tone: "ember",
    scale: { "milky-way": [1.4, 2.1, -0.6] },
    radius: 0.38,
  },
  {
    id: "crab-pulsar",
    name: "Crab Pulsar",
    kind: "neutron star",
    region: "Crab Nebula · Taurus",
    introduction: "A rapidly spinning neutron star at the centre of a supernova remnant.",
    description:
      "The collapsed core of the star that exploded in 1054 emits regular pulses of radiation. Its spin helps power the brilliant Crab Nebula around it.",
    distance: "≈ 6,500 light-years",
    atmosphere: "An extreme magnetic field",
    temperature: "Over 1 million K at the surface",
    detail: { label: "Rotation", value: "About 30 times per second" },
    note: "Temperatures depend on the age and model of a neutron star.",
    tone: "ice",
    scale: { "milky-way": [1.55, 2.45, -0.5] },
    radius: 0.17,
  },
  {
    id: "sagittarius-a",
    name: "Sagittarius A*",
    kind: "black hole",
    region: "Galactic Centre · Sagittarius",
    introduction: "The compact, radio-bright source at the heart of our galaxy.",
    description:
      "Stars orbit an invisible object at the Milky Way's centre. Tracking those orbits led astronomers to conclude that Sagittarius A* is a supermassive black hole.",
    distance: "≈ 26,000 light-years",
    atmosphere: "Accretion flow, when active",
    temperature: "No surface temperature",
    detail: { label: "Estimated mass", value: "≈ 4.3 million Suns" },
    note: "The event horizon is a boundary, not a solid surface with a temperature.",
    tone: "rose",
    scale: { "milky-way": [0, 0, 0] },
    radius: 0.32,
  },
  {
    id: "betelgeuse",
    name: "Betelgeuse",
    kind: "star",
    region: "Orion · Orion Arm",
    introduction: "A vast red supergiant swelling near the end of its life.",
    description:
      "Betelgeuse marks Orion's shoulder and changes brightness as turbulent outer layers expand and contract. It is relatively close to Earth in our galaxy.",
    distance: "≈ 550 light-years",
    atmosphere: "Extended, turbulent stellar envelope",
    temperature: "≈ 3,600 K at the surface",
    detail: { label: "Star class", value: "Red supergiant" },
    note: "The glow is not a literal photograph or an indication of surface colour.",
    tone: "ember",
    scale: { "milky-way": [2.4, 0.55, -0.3] },
    radius: 0.22,
  },
  {
    id: "andromeda",
    name: "Andromeda Galaxy",
    kind: "galaxy",
    region: "Local Group · Andromeda",
    introduction: "A great spiral galaxy approaching our own at cosmic speed.",
    description:
      "Andromeda and the Milky Way are the two largest members of the Local Group. Their mutual gravity is drawing them together over billions of years.",
    distance: "≈ 2.5 million light-years",
    atmosphere: "Interstellar gas, dust and stars",
    temperature: "Varies across the galaxy",
    detail: { label: "Estimated stars", value: "Around one trillion" },
    note: "Galaxy positions and scales are illustrative; this view is not a navigation chart.",
    tone: "radiance",
    scale: { "local-group": [5.4, 1.25, -1.3] },
    radius: 0.56,
  },
  {
    id: "milky-way",
    name: "Milky Way",
    kind: "galaxy",
    region: "Local Group · Orion Arm",
    introduction: "A barred spiral galaxy; home to our Sun and its planetary family.",
    description:
      "From Earth, the Milky Way appears as a river of light across the night sky. Its disk holds hundreds of billions of stars, while a supermassive black hole sits at its centre.",
    distance: "About 100,000 light-years across",
    atmosphere: "Stellar disk, gas and dark matter",
    temperature: "Varies across the galaxy",
    detail: { label: "Star estimate", value: "100–400 billion" },
    note: "The galaxy in this view is an illustration, not a to-scale map.",
    tone: "radiance",
    scale: {
      "local-group": [0, 0, 0],
      "cosmic-web": [-2.65, -1.85, 0.75],
    },
    radius: 0.55,
  },
  {
    id: "triangulum",
    name: "Triangulum Galaxy",
    kind: "galaxy",
    region: "Local Group · Triangulum",
    introduction: "A smaller spiral neighbour with vivid star-forming regions.",
    description:
      "Also known as M33, Triangulum is a member of the Local Group. Its broad, delicate spiral arms contain luminous clouds where new stars are forming.",
    distance: "≈ 2.7 million light-years",
    atmosphere: "Interstellar gas and dust",
    temperature: "Varies across the galaxy",
    detail: { label: "Catalogue name", value: "M33" },
    note: "Positions in this prototype are arranged for exploration, not measured distance.",
    tone: "ice",
    scale: { "local-group": [-4.5, -0.7, 1.4] },
    radius: 0.38,
  },
  {
    id: "large-magellanic-cloud",
    name: "Large Magellanic Cloud",
    kind: "galaxy",
    region: "Local Group · Dorado",
    introduction: "A satellite galaxy rich in gas, dust and newly formed stars.",
    description:
      "This irregular dwarf galaxy circles the Milky Way. Its Tarantula Nebula is among the brightest and most active star-forming regions nearby.",
    distance: "≈ 160,000 light-years",
    atmosphere: "Interstellar gas and dust",
    temperature: "Varies across the galaxy",
    detail: { label: "Classification", value: "Barred irregular" },
    note: "A nearby companion, not a background decoration.",
    tone: "ember",
    scale: { "local-group": [1.25, -4.25, 0.5] },
    radius: 0.3,
  },
  {
    id: "virgo-cluster",
    name: "Virgo Cluster",
    kind: "cluster",
    region: "Virgo Supercluster · Virgo",
    introduction: "The nearest large cluster of galaxies to the Local Group.",
    description:
      "The cluster's gravity shapes the motions of nearby galaxies. It is a dense destination within the wider Virgo Supercluster region.",
    distance: "≈ 54 million light-years",
    atmosphere: "Hot intracluster plasma",
    temperature: "Several million kelvin",
    detail: { label: "Member galaxies", value: "Over 1,000" },
    note: "The number of galaxies depends on the catalogue and membership criteria.",
    tone: "leaf",
    scale: { "cosmic-web": [4.7, -1.05, 1.15] },
    radius: 0.55,
  },
  {
    id: "laniakea",
    name: "Laniakea Supercluster",
    kind: "supercluster",
    region: "Large-scale structure · Laniakea",
    introduction: "Our galaxy sits on the outskirts of this immense gathering.",
    description:
      "Laniakea is a mapped region of galaxy flows that includes the Milky Way and the Virgo Cluster. Its name comes from a Hawaiian phrase meaning 'immense heaven'.",
    distance: "Roughly 500 million light-years across",
    atmosphere: "Galaxies flowing along filaments",
    temperature: "Varies from node to node",
    detail: { label: "Estimated galaxies", value: "Around 100,000" },
    note: "Supercluster boundaries are useful maps of motion, not solid walls.",
    tone: "leaf",
    scale: { "cosmic-web": [4.15, 2.15, 0.35] },
    radius: 0.46,
  },
  {
    id: "cosmic-web",
    name: "Cosmic web",
    kind: "cluster",
    region: "Observable universe · large-scale structure",
    introduction: "The universe's galaxies gather along a vast web of matter.",
    description:
      "On its largest scales, the universe resembles a network of filaments, nodes and immense voids. Maps of its structure come from surveys across millions of galaxies.",
    distance: "≈ 93 billion light-years across",
    atmosphere: "Dark matter, galaxies and intergalactic gas",
    temperature: "A wide range of environments",
    detail: { label: "View", value: "Illustrative model" },
    note: "This visualization is a playful orientation aid, not a to-scale astronomical dataset.",
    tone: "ice",
    scale: { "cosmic-web": [0, 0, 0] },
    radius: 0.62,
  },
  {
    id: "secret-signal",
    name: "The 42nd signal",
    kind: "signal",
    region: "Solar system · between the stars",
    introduction: "A stray signal, carrying a wink across impossible distances.",
    description:
      "A little cosmic inside joke. You found it; the universe politely declines to explain further.",
    distance: "Just beyond the map",
    atmosphere: "A passing sense of humour",
    temperature: "Comfortably mysterious",
    detail: { label: "Signal strength", value: "42" },
    note: "Some discoveries are better left unexplained.",
    tone: "leaf",
    scale: { "solar-system": [7.6, -2.25, -0.5] },
    radius: 0.14,
    secret: true,
  },
];

export function getCelestialObject(id: string | null | undefined) {
  return CELESTIAL_OBJECTS.find((object) => object.id === id);
}