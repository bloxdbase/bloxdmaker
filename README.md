<div align="center">
  <a href="https://bloxdbase.github.io/bloxdmaker/">
    <img src="assets/bloxdmaker-logo.svg" alt="BloxdMaker" width="220">
  </a>
  <p><strong>Creative tools for building Bloxd.io textures, models, animations, and cutscenes.</strong></p>
  <p>
    <a href="https://github.com/bloxdbase/bloxdmaker/releases/latest"><img src="https://img.shields.io/github/v/release/bloxdbase/bloxdmaker?label=release" alt="Latest release"></a>
    <a href="https://github.com/bloxdbase/bloxdmaker/commits/main"><img src="https://img.shields.io/github/last-commit/bloxdbase/bloxdmaker/main" alt="Last commit"></a>
    <a href="https://github.com/bloxdbase/bloxdmaker/issues"><img src="https://img.shields.io/github/issues/bloxdbase/bloxdmaker" alt="Open issues"></a>
  </p>
</div>

## About

BloxdMaker is a browser-based toolkit for creating assets and World Code examples for Bloxd.io. The editors run in your browser; your work is not uploaded to a BloxdMaker server.

## Tools

- **Texture Pack Maker** — Paint multiple square textures, build multiple voxel models, and save pack assets to a folder. Textures export as PNG and models as GLB.
- **Animation Maker** — Pose the head, arms, and legs of the bundled blank Steve-style model. Export editable `api.animateEntity(myId, animation, 0, 1)` JavaScript.
- **Cutscene Maker** — Arrange camera-path keyframes, preview the path, and export a `gameCamera` example.

The Animation Maker needs no model or skin uploads. The Cutscene Maker preview is a diagram and does not connect to a live game. Generated code is for you to review and use in your own World Code.

## Getting started

### Use the hosted app

Open [BloxdMaker](https://bloxdbase.github.io/bloxdmaker/) and choose a tool. Folder export requires a browser with directory access, such as Chrome or Edge, and a secure context (HTTPS or localhost).

### Run locally

Clone the repository and serve its root directory over HTTP:

```bash
git clone https://github.com/bloxdbase/bloxdmaker.git
cd bloxdmaker
python -m http.server 8000
```
or use:
```bash
gh repo clone bloxdbase/bloxdmaker
```

Then open [http://localhost:8000](http://localhost:8000). A local server is needed for browser modules and bundled model assets. Font Awesome icons load from a CDN, so an internet connection is needed for those icons.

### Build after editing TypeScript

The browser-ready JavaScript is checked in under `js/build/`. After changing TypeScript source, regenerate it with TypeScript:

```bash
npx --yes --package typescript tsc -p tsconfig.json
```

## Project layout

```text
BloxdMaker/
├── assets/                 # Logo, favicon, and bundled model
├── js/                     # TypeScript source and browser builds
├── scripts/                # Bundled model generator
├── index.html              # Landing page
├── tpackmaker.html         # Texture and voxel model editor
├── animationmaker.html     # Animation editor
├── cutscenemaker.html      # Camera-path editor
├── help.html               # Editor instructions
├── updates.html            # Feature updates
├── releases.html           # Release overview
└── releases.md             # Versioned release history
```

## Links

- [Open BloxdMaker](https://bloxdbase.github.io/bloxdmaker/)
- [Texture Pack Maker](https://bloxdbase.github.io/bloxdmaker/tpackmaker.html)
- [Animation Maker](https://bloxdbase.github.io/bloxdmaker/animationmaker.html)
- [Cutscene Maker](https://bloxdbase.github.io/bloxdmaker/cutscenemaker.html)
- [Help](https://bloxdbase.github.io/bloxdmaker/help.html)
- [GitHub Releases](https://github.com/bloxdbase/bloxdmaker/releases)
- [Report an issue](https://github.com/bloxdbase/bloxdmaker/issues)

## Contributing

Bug reports and improvements are welcome. Please [open an issue](https://github.com/bloxdbase/bloxdmaker/issues) to report a problem or discuss a larger change before submitting a pull request.
