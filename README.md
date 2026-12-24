# BloxdMaker

A browser-based toolkit with a landing page, texture editor, animation editor and cutscene editor.

## Project structure

```text
BloxdMaker/
├── index.html
├── tpackmaker.html
├── animationmaker.html
├── cutscenemaker.html
├── assets/
│   └── bloxdmaker-logo.png   # Add your logo image here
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

## Run the site

Serve the project through a local web server after compiling. Open `index.html` for the landing page; the three editor pages use standard `.html` filenames and do not require URL rewrites.

The pages load Font Awesome from its CDN, so an internet connection is needed for those icons.

## Important API note

The animation and cutscene editors export structured JSON data and example templates. They do not call Bloxd.io runtime functions. Connect the exported data to Bloxd APIs only after checking the current official Bloxd documentation and confirming the exact supported functions and parameters.
