# BloxdMaker

A browser-based toolkit with a landing page, multi-texture and multi-model editor, animation editor, and cutscene editor.

## Project structure

```text
BloxdMaker/
├── index.html
├── tpackmaker.html
├── animationmaker.html
├── cutscenemaker.html
├── help.html
├── terms.html
├── privacy.html
├── updates.html
├── releases.html
├── assets/
│   ├── bloxdmaker-logo.svg
│   ├── favicon.ico
│   └── info-pages.css
├── tsconfig.json
└── js/
    ├── app.ts
    ├── tpackmaker.ts
    ├── animationmaker.ts
    ├── cutscenemaker.ts
    └── build/                # Generated JavaScript
```

## Build TypeScript

Install TypeScript in the project:

```bash
npm install --save-dev typescript
npx tsc
```

The compiler writes browser JavaScript files into `js/build/`.

The Texture Pack Maker supports multiple square textures and voxel models. Its model viewport uses WebGL for shaded 3D block editing, orbit, and zoom. Folder export saves every texture as a PNG under `textures/`, every model as a GLB under `models/`, and an empty CSS file under `css/`; it does not create skybox files or ZIP archives. Folder export requires every model to contain a voxel and uses the browser's directory picker (a supported browser such as Chrome or Edge over HTTPS or localhost).

The Cutscene Maker previews camera movement as a diagram and generates World Code for Bloxd's documented `gameCamera` path option. The preview does not connect to a live game.

## Run the site

Serve the project through a local web server after compiling. Open `index.html` for the landing page; the three editor pages use standard `.html` filenames and do not require URL rewrites.

The pages load Font Awesome from its CDN, so an internet connection is needed for those icons.

## Important API note

The animation and cutscene editors export structured JSON data and example templates. They do not call Bloxd.io runtime functions. Connect the exported data to Bloxd APIs only after checking the current official Bloxd documentation and confirming the exact supported functions and parameters.
