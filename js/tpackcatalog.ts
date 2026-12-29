export type TextureCategory = "blocks" | "tools" | "items";

export interface CatalogTexture {
  id: string;
  name: string;
  category: TextureCategory;
  defaultResolution: number;
  previewKind: "block" | "item";
  draw(ctx: CanvasRenderingContext2D, size: number): void;
}

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x * 374761393 + y * 668265263 + seed * 2147483647, 1274126177);
  n = (n ^ (n >>> 13)) >>> 0;
  return (n % 1000) / 1000;
}

function fillNoisyGrid(
  ctx: CanvasRenderingContext2D,
  size: number,
  grid: number,
  palette: string[],
  seed: number,
): void {
  const step = size / grid;
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const idx = Math.floor(hash(x, y, seed) * palette.length);
      ctx.fillStyle = palette[idx];
      ctx.fillRect(
        Math.floor(x * step),
        Math.floor(y * step),
        Math.ceil(step),
        Math.ceil(step),
      );
    }
  }
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  size: number,
  rows: string[],
  palette: Record<string, string>,
): void {
  ctx.clearRect(0, 0, size, size);
  const grid = rows.length;
  const step = size / grid;
  for (let y = 0; y < grid; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.floor(x * step),
        Math.floor(y * step),
        Math.ceil(step),
        Math.ceil(step),
      );
    }
  }
}

function drawOre(
  ctx: CanvasRenderingContext2D,
  size: number,
  oreColors: [string, string],
  seed: number,
): void {
  fillNoisyGrid(
    ctx,
    size,
    16,
    ["#737882", "#7d828c", "#6a6f78", "#868b95"],
    seed,
  );
  const s = size / 16;
  const specks: [number, number, number, number][] = [
    [3, 3, 2, 2],
    [10, 4, 3, 2],
    [5, 9, 2, 2],
    [11, 10, 2, 2],
    [3, 12, 2, 1],
  ];
  for (const [x, y, w, h] of specks) {
    ctx.fillStyle = oreColors[0];
    ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(w * s), Math.ceil(h * s));
    ctx.fillStyle = oreColors[1];
    ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(s));
  }
}

export const BLOXD_TEXTURE_CATALOG: CatalogTexture[] = [
  // Blocks
  {
    id: "grass_top",
    name: "grass_top",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#4ea843", "#5bb84f", "#45963b", "#64c456"], 11);
    },
  },
  {
    id: "grass_side",
    name: "grass_side",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#7a5536", "#6b492e", "#875f3d", "#5e3f27"], 12);
      const s = size / 16;
      const grass = ["#4ea843", "#5bb84f", "#45963b"];
      for (let x = 0; x < 16; x++) {
        const drop = 3 + Math.floor(hash(x, 1, 99) * 3);
        for (let y = 0; y < drop; y++) {
          ctx.fillStyle = grass[Math.floor(hash(x, y, 77) * grass.length)];
          ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(s));
        }
      }
    },
  },
  {
    id: "dirt",
    name: "dirt",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#7a5536", "#6b492e", "#875f3d", "#5e3f27", "#916946"], 13);
    },
  },
  {
    id: "stone",
    name: "stone",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#737882", "#7d828c", "#6a6f78", "#868b95", "#60656e"], 14);
    },
  },
  {
    id: "cobblestone",
    name: "cobblestone",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#6f747c", "#838891", "#5b6068", "#90969e"], 15);
      const s = size / 16;
      ctx.fillStyle = "#484d54";
      for (const y of [0, 5, 11]) {
        ctx.fillRect(0, Math.floor(y * s), size, Math.ceil(s));
      }
      for (const [x, y, h] of [
        [7, 0, 5],
        [4, 5, 6],
        [12, 5, 6],
        [9, 11, 5],
      ]) {
        ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(h * s));
      }
    },
  },
  {
    id: "oak_planks",
    name: "oak_planks",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#b58b57", "#a97e4c", "#c09661", "#9c7243"], 16);
      const s = size / 16;
      ctx.fillStyle = "#6e4d29";
      for (const y of [3, 7, 11, 15]) {
        ctx.fillRect(0, Math.floor(y * s), size, Math.ceil(s));
      }
      for (const [x, y] of [
        [4, 0],
        [11, 4],
        [2, 8],
        [13, 12],
      ]) {
        ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(3 * s));
      }
    },
  },
  {
    id: "oak_log",
    name: "oak_log",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      const s = size / 16;
      const bark = ["#5e4326", "#4f371e", "#6e4f2d", "#453019"];
      for (let x = 0; x < 16; x++) {
        for (let y = 0; y < 16; y++) {
          const streak = Math.floor((hash(x, 0, 21) * 3 + hash(x, y, 22)) % bark.length);
          ctx.fillStyle = bark[streak];
          ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(s));
        }
      }
    },
  },
  {
    id: "diamond_ore",
    name: "diamond_ore",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      drawOre(ctx, size, ["#28b9c9", "#6ef9e3"], 23);
    },
  },
  {
    id: "gold_ore",
    name: "gold_ore",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      drawOre(ctx, size, ["#d89d22", "#ffe56a"], 24);
    },
  },
  {
    id: "bricks",
    name: "bricks",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      ctx.fillStyle = "#b8b3a8";
      ctx.fillRect(0, 0, size, size);
      const s = size / 16;
      const tones = ["#a64b3a", "#964030", "#b35542"];
      for (let row = 0; row < 4; row++) {
        const y = row * 4;
        const offset = row % 2 === 0 ? 0 : -4;
        for (let bx = offset; bx < 16; bx += 8) {
          ctx.fillStyle = tones[(row + Math.abs(bx)) % tones.length];
          ctx.fillRect(
            Math.floor((bx + 0.2) * s),
            Math.floor((y + 0.2) * s),
            Math.ceil(7 * s),
            Math.ceil(3 * s),
          );
        }
      }
    },
  },
  {
    id: "glass",
    name: "glass",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      const s = size / 16;
      ctx.fillStyle = "#bae6fd55";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = Math.max(1, s);
      ctx.strokeRect(s / 2, s / 2, size - s, size - s);
      ctx.fillStyle = "#f0f9ff";
      ctx.fillRect(Math.floor(3 * s), Math.floor(3 * s), Math.ceil(3 * s), Math.ceil(s));
      ctx.fillRect(Math.floor(3 * s), Math.floor(4 * s), Math.ceil(s), Math.ceil(2 * s));
      ctx.fillRect(Math.floor(11 * s), Math.floor(11 * s), Math.ceil(2 * s), Math.ceil(s));
    },
  },
  {
    id: "sand",
    name: "sand",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      fillNoisyGrid(ctx, size, 16, ["#e3cf91", "#d9c282", "#ebd9a2", "#ccb474"], 27);
    },
  },
  {
    id: "leaves",
    name: "leaves",
    category: "blocks",
    defaultResolution: 16,
    previewKind: "block",
    draw(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      const s = size / 16;
      const palette = ["#2b7a2f", "#38943a", "#216125", "#47a846"];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (hash(x, y, 33) < 0.14) continue;
          ctx.fillStyle = palette[Math.floor(hash(x, y, 34) * palette.length)];
          ctx.fillRect(Math.floor(x * s), Math.floor(y * s), Math.ceil(s), Math.ceil(s));
        }
      }
    },
  },

  // Tools (exact 10×10 Bloxd.io sprites!)
  {
    id: "diamond_sword",
    name: "diamond_sword",
    category: "tools",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          ".......AAA",
          "......ABBA",
          ".....ABCBA",
          "....ABCBA.",
          ".AAABCBA..",
          ".ACBCBA...",
          "..ACCA....",
          ".ADACC....",
          "ADA..AA...",
          "AA........",
        ],
        { A: "#000000", B: "#3fefc9", C: "#25abc1", D: "#7c5a37" },
      );
    },
  },
  {
    id: "diamond_pickaxe",
    name: "diamond_pickaxe",
    category: "tools",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "..AAAAAA..",
          ".ABBBBBCA.",
          ".ACCCCBBAA",
          "....AADBCA",
          "...ADA.BCA",
          "..AEA..BCA",
          ".ADA...ACA",
          "AEA.....A.",
          "AA........",
          "..........",
        ],
        { A: "#000000", B: "#3fefc9", C: "#25abc1", D: "#7c5a37", E: "#957246" },
      );
    },
  },
  {
    id: "gold_sword",
    name: "gold_sword",
    category: "tools",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          ".......AAA",
          "......ABBA",
          ".....ABCBA",
          "....ABCBA.",
          ".AAABCBA..",
          ".ACBCBA...",
          "..ACCA....",
          ".ADACC....",
          "ADA..AA...",
          "AA........",
        ],
        { A: "#000000", B: "#fde047", C: "#ca8a04", D: "#7c5a37" },
      );
    },
  },
  {
    id: "iron_pickaxe",
    name: "iron_pickaxe",
    category: "tools",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "..AAAAAA..",
          ".ABBBBBCA.",
          ".ACCCCBBAA",
          "....AADBCA",
          "...ADA.BCA",
          "..AEA..BCA",
          ".ADA...ACA",
          "AEA.....A.",
          "AA........",
          "..........",
        ],
        { A: "#000000", B: "#e2e8f0", C: "#94a3b8", D: "#7c5a37", E: "#957246" },
      );
    },
  },

  // Items & Food / Potions
  {
    id: "apple",
    name: "apple",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          ".....AA...",
          "....AB....",
          "..AA.AA...",
          ".ACCAACCA.",
          "ACECCCCCCA",
          "ACCCCCCCDA",
          "ACCCCCCDDA",
          ".ACCDDDDA.",
          "..ADDDDA..",
          "...AAAA...",
        ],
        { A: "#000000", B: "#8f5224", C: "#e62b2f", D: "#c31915", E: "#ff7a87" },
      );
    },
  },
  {
    id: "golden_apple",
    name: "golden_apple",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          ".....AA...",
          "....AB....",
          "..AA.AA...",
          ".ACCAACCA.",
          "ACECCCCCCA",
          "ACCCCCCCDA",
          "ACCCCCCDDA",
          ".ACCDDDDA.",
          "..ADDDDA..",
          "...AAAA...",
        ],
        { A: "#000000", B: "#8f5224", C: "#facc15", D: "#ca8a04", E: "#fef9c3" },
      );
    },
  },
  {
    id: "heal_potion",
    name: "heal_potion",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "...AAAA...",
          "...ABBA...",
          "...ABBA...",
          "...AAAA...",
          "..A....A..",
          ".ACCCCCCA.",
          ".ACCDCCCA.",
          ".ACCDDDCA.",
          ".ACDDDDDA.",
          "..AAAAAA..",
        ],
        { A: "#000000", B: "#d47e5f", C: "#de73a3", D: "#df5490" },
      );
    },
  },
  {
    id: "speed_potion",
    name: "speed_potion",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "...AAAA...",
          "...ABBA...",
          "...ABBA...",
          "...AAAA...",
          "..A....A..",
          ".ACCCCCCA.",
          ".ACCDCCCA.",
          ".ACCDDDCA.",
          ".ACDDDDDA.",
          "..AAAAAA..",
        ],
        { A: "#000000", B: "#d47e5f", C: "#38bdf8", D: "#0284c7" },
      );
    },
  },
  {
    id: "diamond",
    name: "diamond",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "..........",
          "...AAAA...",
          "..ABCCBA..",
          ".ABDEECBA.",
          ".ABCEECBA.",
          "..ACDDCA..",
          "...ACCA...",
          "....AA....",
          "..........",
          "..........",
        ],
        { A: "#000000", B: "#25abc1", C: "#3fefc9", D: "#0e7490", E: "#ccfbf1" },
      );
    },
  },
  {
    id: "gold_ingot",
    name: "gold_ingot",
    category: "items",
    defaultResolution: 16,
    previewKind: "item",
    draw(ctx, size) {
      drawSprite(
        ctx,
        size,
        [
          "..........",
          "..........",
          "...AAAAA..",
          "..ABBBBCA.",
          ".ABEEBBCA.",
          ".ACCCCCDA.",
          ".ADDDDDDA.",
          "..AAAAAA..",
          "..........",
          "..........",
        ],
        { A: "#000000", B: "#fde047", C: "#eab308", D: "#a16207", E: "#fef9c3" },
      );
    },
  },
];

export function renderCatalogImageData(
  entry: CatalogTexture,
  resolution: number,
): ImageData {
  const c = document.createElement("canvas");
  c.width = resolution;
  c.height = resolution;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  entry.draw(ctx, resolution);
  return ctx.getImageData(0, 0, resolution, resolution);
}
