# EUROPA universe explorer

Build a polished, frontend-only prototype for exploring the observable universe.

## What the app will include
- An immersive, original 3D cosmic map as the first screen, with a mock sign-in gate that enters the local demo without creating accounts.
- Zoom, orbit and pan controls, universe-scale navigation, visible celestial markers, and click-to-open object catalogs with illustrative imagery and sample details.
- A focused social gathering panel with sample conversations and local-only interactions, plus a few discoverable easter eggs.
- A responsive observatory-style interface, using EUROPA branding and the project’s semantic design tokens.

## Technical approach
- Use React Three Fiber with the React 19-compatible Three.js libraries, keeping the browser-only scene on the client to avoid server rendering issues.
- Keep sample astronomical content and presentation components in focused feature files; label illustrative positions and social activity as prototype/demo content.
- Add route-specific metadata for `/`, verify the root-page routing test, and inspect the live experience on desktop and mobile.

## Not included
Real accounts, cloud storage, shared live chat, user-uploaded images, or a scientifically complete, to-scale astronomical catalog are outside the frontend-only scope.
