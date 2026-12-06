# COSMO — The Living Universe

An interactive, true-scale 3D observatory built with **React**, **Three.js / React Three Fiber**, **TanStack Start**, **Tailwind CSS**, and **Supabase**.

- **3D Universe (`/`)**: Travel seamlessly from Solar System ephemerides out across Milky Way stars, nebulae, black holes, galaxies, and the observable cosmic web.
- **Earth Night Sky (`/earth`)**: Topocentric planetarium view with all 88 IAU constellations, horizon terrain occlusion, live satellite passes, and Bortle light-pollution controls.
- **Cosmic Mix (`/cosmicMix`)**: N-body gravitational orbital sandbox with habitability scoring and shareable systems.
- **Space News (`/news`) & Sky Analyzer (`/skyAnalyzer`)**: Live spaceflight dispatches, H-R classification, cluster detection, and constellation plate solving.
- **Observer Profile (`/user`) & About (`/about`)**: Account management, saved targets, field observation logs, open-data credits, and suggestions.

Repository: https://github.com/samsupernova/cosmo

## Local Development

```sh
npm install
npm run dev
```

Create a `.env.local` file with your Supabase project credentials:

```env
VITE_SUPABASE_URL=your-supabase-project-url
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

## Deploying to Vercel

1. Push this repository (`cosmo`) to GitHub.
2. Import `samsupernova/cosmo` in Vercel (Nitro auto-detects Vercel and builds with zero extra config).
3. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (plus optional `LOVABLE_API_KEY` for AI Copilot gateway calls) in Vercel Environment Variables.
4. Add your deployed Vercel domain (`https://<your-app>.vercel.app`) under **Supabase Dashboard -> Authentication -> URL Configuration**.
