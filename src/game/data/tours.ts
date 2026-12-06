export interface TourStop {
  objectId: string;
  caption: string;
}

export interface CosmicTour {
  id: string;
  title: string;
  subtitle: string;
  mode: "3d" | "earth";
  durationEstimate: string;
  stops: TourStop[];
}

export const COSMIC_TOURS: CosmicTour[] = [
  {
    id: "solar-oceans",
    title: "Solar System & Ocean Worlds",
    subtitle: "Journey outward from our G-type star past rocky worlds and subsurface-ocean moons to scattered-disc Eris.",
    mode: "3d",
    durationEstimate: "16 stops",
    stops: [
      { objectId: "sun", caption: "Begin at the gravitational heart of our system — fusing 600M tons of hydrogen each second." },
      { objectId: "mercury", caption: "Innermost airless cratered world locked in a 3:2 spin-orbit resonance." },
      { objectId: "venus", caption: "Runaway CO₂ greenhouse under thick sulfuric cloud decks." },
      { objectId: "earth", caption: "Our blue ocean marble orbiting 1.000 AU from the Sun." },
      { objectId: "moon", caption: "Tidally locked natural satellite stabilizing Earth's axial tilt." },
      { objectId: "mars", caption: "Ancient river deltas and Valles Marineris canyonlands." },
      { objectId: "ceres", caption: "Largest body in the Main Asteroid Belt with bright sodium-carbonate salt domes." },
      { objectId: "jupiter", caption: "King of planets — 318 Earth masses shielding the inner system." },
      { objectId: "europa", caption: "Tidal flexing maintains a global saltwater ocean beneath fractured water ice." },
      { objectId: "ganymede", caption: "Solar System's largest moon and the only one generating its own magnetosphere." },
      { objectId: "saturn", caption: "Icy ring system orbiting at 9.5 AU with seasonal polar hexagons." },
      { objectId: "titan", caption: "Nitrogen atmosphere and liquid methane rivers explored by ESA Huygens." },
      { objectId: "uranus", caption: "Sideways ice giant tilted 98° into extreme 42-year polar seasons." },
      { objectId: "neptune", caption: "Supersonic winds swept at 30 AU on the inner edge of the Kuiper Belt." },
      { objectId: "pluto", caption: "Tilted Kuiper dwarf orbiting with nitrogen-ice glacier Tombaugh Regio." },
      { objectId: "eris", caption: "Scattered-disc dwarf world swinging all the way out to 97.7 AU." },
    ],
  },
  {
    id: "milky-way-wonders",
    title: "Wonders of the Milky Way",
    subtitle: "Traverse neighboring stars, dormant Gaia black holes, pulsar remnants, and star nurseries to Sgr A*.",
    mode: "3d",
    durationEstimate: "10 stops",
    stops: [
      { objectId: "proxima-centauri", caption: "Just 4.25 light-years away — our nearest stellar neighbor measured by Gaia DR3." },
      { objectId: "trappist-1e", caption: "Seven Earth-sized planets tightly packed inside an ultra-cool M8V habitable zone." },
      { objectId: "sirius", caption: "Dazzling A1V binary + dense white dwarf companion Sirius B at 8.6 ly." },
      { objectId: "pleiades", caption: "Over a thousand young blue B stars sweeping through dusty reflection filaments." },
      { objectId: "orion-nebula", caption: "Naked-eye stellar nursery forging thousands of protoplanetary disks." },
      { objectId: "crab-nebula", caption: "Expanding remnant of the AD 1054 supernova driven by a 30 Hz pulsar." },
      { objectId: "gaia-bh1", caption: "Closest known black hole to Earth — found invisibly through Gaia star wobble." },
      { objectId: "gaia-bh3", caption: "A 33-solar-mass ancient halo black hole uncovered in ESA Gaia pre-release data." },
      { objectId: "omega-centauri", caption: "Milky Way's most massive globular cluster (~10 million ancient halo stars)." },
      { objectId: "sagittarius-a", caption: "The 4.3-million-solar-mass supermassive black hole anchoring our galaxy." },
    ],
  },
  {
    id: "cosmic-horizons",
    title: "Earth to the Cosmic Dawn",
    subtitle: "Step outward from the Milky Way across the Local Group, Laniakea, Abell clusters, and z = 10.6.",
    mode: "3d",
    durationEstimate: "10 stops",
    stops: [
      { objectId: "earth", caption: "Start from home before pulling back across twenty orders of magnitude." },
      { objectId: "milky-way", caption: "Our 105,700-light-year barred spiral suspended with the Magellanic Clouds." },
      { objectId: "andromeda", caption: "One trillion stars approaching the Milky Way across 2.54 million light-years." },
      { objectId: "centaurus-a", caption: "Closest active radio galaxy slicing dust across a 55M Msun twin-jet core." },
      { objectId: "virgo-cluster", caption: "Gravitational core of the Local Supercluster ~54 Mly away." },
      { objectId: "m87", caption: "Supergiant elliptical launching a 5,000-ly jet from a 6.5B Msun black hole." },
      { objectId: "laniakea", caption: "Our 520-Mly watershed of 100,000 galaxies streaming toward Norma." },
      { objectId: "coma-cluster", caption: "Over 1,000 galaxies bound in ~85% dark matter across the northern sky." },
      { objectId: "quasar-3c273", caption: "Hyperluminous cosmological beacon 2.18 billion light-years away." },
      { objectId: "gn-z11", caption: "Shining ~430 Myr after the Big Bang — carried 32 Gly away by cosmic expansion." },
    ],
  },
  {
    id: "tonights-sky",
    title: "Tonight's Sky Highlights",
    subtitle: "Switch into your Earth Horizon Observatory and slew across naked-eye jewels & deep-sky marvels.",
    mode: "earth",
    durationEstimate: "8 sky targets",
    stops: [
      { objectId: "moon", caption: "Locate the Moon along the ecliptic from your active Earth observer site." },
      { objectId: "jupiter", caption: "Bright gas giant beacon along the zodiac ecliptic plane." },
      { objectId: "pleiades", caption: "The Seven Sisters twinkling clearly in Taurus." },
      { objectId: "orion-nebula", caption: "Fuzzy glowing sword beneath Orion's Belt — home to newborn Trapezium stars." },
      { objectId: "sirius", caption: "Earth's brightest night star blazing in Canis Major." },
      { objectId: "polaris", caption: "Anchored near the North Celestial Pole — your latitude equals its altitude." },
      { objectId: "andromeda", caption: "2.54-million-year-old photons reaching your retina directly from another spiral galaxy." },
      { objectId: "sagittarius-a", caption: "Look toward the core bulge of our own Milky Way in Sagittarius." },
    ],
  },
];
