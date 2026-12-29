# NIGHT RUN — Midnight Circuit

A procedural, browser-based 3D motorcycle racer built with vanilla JavaScript, Three.js, and Vite. The entire track, city, bikes, materials, and effects are generated at runtime; no game assets need to be downloaded.

## Project structure

```text
.
├── index.html
├── package.json
└── src/
    ├── AudioSynth.js
    ├── BikePhysics.js
    ├── Engine.js
    ├── PostProcessing.js
    ├── TrackGenerator.js
    ├── UI.js
    ├── main.js
    └── style.css
```

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` to create a production build.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake |
| A / ←, D / → | Steer and lean |
| Shift | Nitro boost |
| Space | Wheelie |
| Esc | Pause / resume |
