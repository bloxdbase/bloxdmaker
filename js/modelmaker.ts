import { downloadText, safeFilename } from "./app.js";

export type Vec3 = [number, number, number];
export type FaceName = "north" | "east" | "south" | "west" | "up" | "down";
export type ModelMode = "edit" | "paint";
export type ModelTool =
  | "select"
  | "move"
  | "resize"
  | "rotate"
  | "paint"
  | "eyedropper";
export type CameraPreset =
  | "iso"
  | "front"
  | "back"
  | "left"
  | "right"
  | "top"
  | "bottom";
export type ModelTemplate =
  | "sword"
  | "pickaxe"
  | "apple"
  | "potion"
  | "crate"
  | "lamp"
  | "cube";
export type Axis = 0 | 1 | 2;

export interface FaceUv {
  uv: [number, number, number, number];
  color: string;
}

export interface CubeElement {
  id: string;
  name: string;
  parentId: string | null;
  from: Vec3;
  to: Vec3;
  origin: Vec3;
  rotation: Vec3;
  inflate: number;
  color: string;
  visible: boolean;
  locked: boolean;
  faces: Record<FaceName, FaceUv>;
}

export interface OutlinerGroup {
  id: string;
  name: string;
  parentId: string | null;
  origin: Vec3;
  rotation: Vec3;
  visible: boolean;
  locked: boolean;
  expanded: boolean;
}

export interface ModelProject {
  name: string;
  resolution: number;
  useTexture: boolean;
  textureData: ImageData;
  elements: CubeElement[];
  groups: OutlinerGroup[];
}

export interface ModelExportFile {
  name: string;
  blob: Blob;
}

export interface ModelMakerDeps {
  uniqueAssetName(
    name: string,
    existingNames: string[],
    fallback: string,
  ): string;
  getActiveTexture(): ImageData | null;
  onChange(): void;
}

export interface ModelMakerApi {
  models: ModelProject[];
  currentModelIndex: number;
  mode: ModelMode;
  tool: ModelTool;
  snap: number;
  selectedElementId: string | null;
  selectedGroupId: string | null;
  selectedFace: FaceName;
  paintColor: string;
  paintSize: number;
  showGrid: boolean;
  showAxes: boolean;
  showWireframe: boolean;
  readonly currentModel: ModelProject;
  readonly selectedElement: CubeElement | null;
  readonly selectedGroup: OutlinerGroup | null;
  selectModel(index: number): void;
  addModel(duplicate?: boolean): void;
  deleteModel(): void;
  renameModel(name: string): void;
  loadTemplate(template: ModelTemplate): void;
  addCube(): void;
  addGroup(): void;
  duplicateSelected(): void;
  deleteSelected(): void;
  clearModel(): void;
  selectElement(id: string | null): void;
  selectGroup(id: string | null): void;
  renameSelected(name: string): void;
  toggleVisibility(kind: "element" | "group", id: string): void;
  toggleLock(kind: "element" | "group", id: string): void;
  toggleGroupExpanded(id: string): void;
  assignElementParent(elementId: string, parentId: string | null): void;
  setMode(mode: ModelMode): void;
  setTool(tool: ModelTool): void;
  setSnap(snap: number): void;
  setFrom(axis: Axis, value: number): void;
  setTo(axis: Axis, value: number): void;
  setSize(axis: Axis, value: number): void;
  setOrigin(axis: Axis, value: number): void;
  setRotation(axis: Axis, value: number): void;
  nudgeRotation(axis: Axis, delta: number): void;
  setInflate(value: number): void;
  centerOrigin(): void;
  mirror(axis: Axis): void;
  setUseTexture(enabled: boolean): void;
  setElementColor(color: string): void;
  setFaceColor(face: FaceName, color: string): void;
  useActiveTexture(): void;
  extrudeActiveTexture(thickness?: number): void;
  paintUvAt(x: number, y: number): void;
  clearModelTexture(): void;
  undo(): void;
  redo(): void;
  setCameraPreset(preset: CameraPreset): void;
  resetView(): void;
  toggleGrid(): void;
  toggleAxes(): void;
  toggleWireframe(): void;
  hasExportableModels(): boolean;
  createGlb(model: ModelProject): Promise<Blob>;
  exportGlb(): Promise<void>;
  exportBbmodel(): void;
  exportBedrockGeo(): void;
  importBbmodel(jsonText: string): void;
  getExportModels(): Promise<ModelExportFile[]>;
  renderAll(): void;
}

const FACE_NAMES: readonly FaceName[] = [
  "north",
  "east",
  "south",
  "west",
  "up",
  "down",
] as const;

const FACE_LABELS: Record<FaceName, string> = {
  north: "N",
  east: "E",
  south: "S",
  west: "W",
  up: "U",
  down: "D",
};

const FACE_SHADE: Record<FaceName, number> = {
  up: 1.1,
  down: 0.56,
  south: 0.96,
  east: 0.85,
  west: 0.72,
  north: 0.66,
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { azimuth: number; elevation: number; distance: number; label: string }
> = {
  iso: { azimuth: Math.PI / 4, elevation: 0.42, distance: 34, label: "Iso" },
  front: { azimuth: 0, elevation: 0.08, distance: 32, label: "Front (S)" },
  back: { azimuth: Math.PI, elevation: 0.08, distance: 32, label: "Back (N)" },
  right: { azimuth: Math.PI / 2, elevation: 0.08, distance: 32, label: "Right (E)" },
  left: { azimuth: -Math.PI / 2, elevation: 0.08, distance: 32, label: "Left (W)" },
  top: { azimuth: 0, elevation: 1.52, distance: 36, label: "Top" },
  bottom: { azimuth: 0, elevation: -1.48, distance: 36, label: "Bottom" },
};

const SWATCH_COLORS = [
  "#64748b",
  "#4f46e5",
  "#3b82f6",
  "#38bdf8",
  "#10b981",
  "#84cc16",
  "#eab308",
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#a855f7",
  "#d4a373",
  "#8d5b34",
  "#f8fafc",
  "#94a3b8",
  "#1e293b",
];

let nextId = 1;
function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
}

function roundTo(value: number, step: number): number {
  if (step <= 0) return Math.round(value * 1000) / 1000;
  return Math.round(value / step) * step;
}

function cloneVec3(v: Vec3): Vec3 {
  return [v[0], v[1], v[2]];
}

function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

function cloneModel(model: ModelProject): ModelProject {
  return {
    name: model.name,
    resolution: model.resolution,
    useTexture: model.useTexture,
    textureData: cloneImageData(model.textureData),
    groups: model.groups.map((g) => ({
      ...g,
      origin: cloneVec3(g.origin),
      rotation: cloneVec3(g.rotation),
    })),
    elements: model.elements.map((e) => ({
      ...e,
      from: cloneVec3(e.from),
      to: cloneVec3(e.to),
      origin: cloneVec3(e.origin),
      rotation: cloneVec3(e.rotation),
      faces: {
        north: { uv: [...e.faces.north.uv], color: e.faces.north.color },
        east: { uv: [...e.faces.east.uv], color: e.faces.east.color },
        south: { uv: [...e.faces.south.uv], color: e.faces.south.color },
        west: { uv: [...e.faces.west.uv], color: e.faces.west.color },
        up: { uv: [...e.faces.up.uv], color: e.faces.up.color },
        down: { uv: [...e.faces.down.uv], color: e.faces.down.color },
      },
    })),
  };
}

function defaultFaces(color: string, res = 64): Record<FaceName, FaceUv> {
  return {
    north: { uv: [0, 0, res / 4, res / 4], color },
    east: { uv: [res / 4, 0, res / 2, res / 4], color },
    south: { uv: [res / 2, 0, (res * 3) / 4, res / 4], color },
    west: { uv: [(res * 3) / 4, 0, res, res / 4], color },
    up: { uv: [0, res / 4, res / 4, res / 2], color },
    down: { uv: [res / 4, res / 4, res / 2, res / 2], color },
  };
}

function makeCube(
  name: string,
  from: Vec3,
  to: Vec3,
  color: string,
  options: Partial<CubeElement> = {},
): CubeElement {
  const origin: Vec3 = options.origin
    ? cloneVec3(options.origin)
    : [
        (from[0] + to[0]) / 2,
        (from[1] + to[1]) / 2,
        (from[2] + to[2]) / 2,
      ];
  return {
    id: options.id ?? makeId("cube"),
    name,
    parentId: options.parentId ?? null,
    from: cloneVec3(from),
    to: cloneVec3(to),
    origin,
    rotation: options.rotation ? cloneVec3(options.rotation) : [0, 0, 0],
    inflate: options.inflate ?? 0,
    color,
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    faces: options.faces ?? defaultFaces(color),
  };
}

function makeGroup(
  name: string,
  origin: Vec3,
  options: Partial<OutlinerGroup> = {},
): OutlinerGroup {
  return {
    id: options.id ?? makeId("group"),
    name,
    parentId: options.parentId ?? null,
    origin: cloneVec3(origin),
    rotation: options.rotation ? cloneVec3(options.rotation) : [0, 0, 0],
    visible: options.visible ?? true,
    locked: options.locked ?? false,
    expanded: options.expanded ?? true,
  };
}

function makeBlankTexture(resolution = 64, fillHex = "#94a3b8"): ImageData {
  const img = new ImageData(resolution, resolution);
  const [r, g, b] = parseHexBytes(fillHex);
  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const checker = ((x >> 2) + (y >> 2)) % 2 === 0 ? 10 : -10;
      const i = (y * resolution + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, r + checker));
      img.data[i + 1] = Math.max(0, Math.min(255, g + checker));
      img.data[i + 2] = Math.max(0, Math.min(255, b + checker));
      img.data[i + 3] = 255;
    }
  }
  return img;
}

interface SpriteDef {
  groupName: string;
  thickness: number;
  rows: readonly string[];
  palette: Record<string, string>;
}

// Exact 10x10 pixel-art sprites & palettes from github.com/bloxdy/texture-packs/tree/main/default/textures
const BLOXD_ITEM_SPRITES: Record<
  "sword" | "pickaxe" | "apple" | "potion",
  SpriteDef
> = {
  sword: {
    groupName: "diamond_sword",
    thickness: 2,
    rows: [
      "..........",
      "......AAA.",
      ".....ABBA.",
      "....ABBBA.",
      ".AAABBBA..",
      ".ACACBA...",
      "..ACAA....",
      ".ADACA....",
      ".AA.AA....",
      "..........",
    ],
    palette: {
      A: "#000000",
      B: "#3fefc9",
      C: "#25abc1",
      D: "#7c5a37",
    },
  },
  pickaxe: {
    groupName: "diamond_pickaxe",
    thickness: 2,
    rows: [
      "..........",
      "...AAAA...",
      "..ABBBBA..",
      "..AAAACBA.",
      "...ADABA..",
      "..AEAABA..",
      ".AEA.ABA..",
      "AEA..AA...",
      "AA........",
      "..........",
    ],
    palette: {
      A: "#000000",
      B: "#3fefc9",
      C: "#25abc1",
      D: "#7c5a37",
      E: "#957246",
    },
  },
  apple: {
    groupName: "apple",
    thickness: 1.6,
    rows: [
      "..........",
      ".....AA...",
      "...AABA...",
      "..ACBADA..",
      ".ADEECDDA.",
      ".ACCCCDCA.",
      ".ACCCDDCA.",
      "..ADDDCA..",
      "...AAAA...",
      "..........",
    ],
    palette: {
      A: "#000000",
      B: "#8f5224",
      C: "#e62b2f",
      D: "#c31915",
      E: "#ff7a87",
    },
  },
  potion: {
    groupName: "heal_potion",
    thickness: 1.6,
    rows: [
      "..........",
      "...AAAA...",
      "...ABBA...",
      "....AA....",
      "...A..A...",
      "..ACCDDA..",
      "..ADDDDA..",
      "..ADDDDA..",
      "...AAAA...",
      "..........",
    ],
    palette: {
      A: "#000000",
      B: "#d47e5f",
      C: "#de73a3",
      D: "#df5490",
    },
  },
};

function renderSpriteToTexture(
  rows: readonly string[],
  palette: Record<string, string>,
  resolution: number,
): ImageData {
  const height = rows.length;
  const width = rows[0]?.length ?? height;
  const src = document.createElement("canvas");
  src.width = width;
  src.height = height;
  const sctx = src.getContext("2d")!;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = rows[y][x];
      const hex = palette[ch];
      if (!hex) continue;
      sctx.fillStyle = hex;
      sctx.fillRect(x, y, 1, 1);
    }
  }
  const dst = document.createElement("canvas");
  dst.width = resolution;
  dst.height = resolution;
  const dctx = dst.getContext("2d")!;
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(src, 0, 0, resolution, resolution);
  return dctx.getImageData(0, 0, resolution, resolution);
}

function buildExtrudedSpriteModel(
  sprite: SpriteDef,
  name: string,
  resolution = 64,
): ModelProject {
  const rows = sprite.rows;
  const height = rows.length;
  const width = rows[0]?.length ?? height;
  const pixelSize = 16 / Math.max(width, height);
  const z0 = 8 - sprite.thickness / 2;
  const z1 = 8 + sprite.thickness / 2;
  const group = makeGroup(sprite.groupName, [8, 8, 8]);
  const elements: CubeElement[] = [];

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      const hex = sprite.palette[ch];
      if (!hex) continue;
      const x0 = x * pixelSize;
      const x1 = (x + 1) * pixelSize;
      const y0 = (height - 1 - y) * pixelSize;
      const y1 = (height - y) * pixelSize;
      elements.push(
        makeCube(`px_${x}_${y}`, [x0, y0, z0], [x1, y1, z1], hex, {
          parentId: group.id,
        }),
      );
    }
  }

  return {
    name,
    resolution,
    useTexture: false,
    textureData: renderSpriteToTexture(rows, sprite.palette, resolution),
    groups: [group],
    elements,
  };
}

function extrudeImageDataToModel(
  source: ImageData,
  name: string,
  resolution = 64,
  thickness = 1.6,
): ModelProject {
  const grid = Math.min(16, Math.max(8, Math.min(source.width, source.height)));
  const src = document.createElement("canvas");
  src.width = source.width;
  src.height = source.height;
  src.getContext("2d")!.putImageData(source, 0, 0);

  const sampled = document.createElement("canvas");
  sampled.width = grid;
  sampled.height = grid;
  const sctx = sampled.getContext("2d")!;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(src, 0, 0, grid, grid);
  const px = sctx.getImageData(0, 0, grid, grid).data;

  const pixelSize = 16 / grid;
  const z0 = 8 - thickness / 2;
  const z1 = 8 + thickness / 2;
  const group = makeGroup(safeFilename(name, "item"), [8, 8, 8]);
  const elements: CubeElement[] = [];

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const i = (y * grid + x) * 4;
      if (px[i + 3] < 128) continue;
      const hex = `#${[px[i], px[i + 1], px[i + 2]]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")}`;
      elements.push(
        makeCube(
          `px_${x}_${y}`,
          [x * pixelSize, (grid - 1 - y) * pixelSize, z0],
          [(x + 1) * pixelSize, (grid - y) * pixelSize, z1],
          hex,
          { parentId: group.id },
        ),
      );
    }
  }

  const dst = document.createElement("canvas");
  dst.width = resolution;
  dst.height = resolution;
  const dctx = dst.getContext("2d")!;
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(src, 0, 0, resolution, resolution);

  return {
    name,
    resolution,
    useTexture: false,
    textureData: dctx.getImageData(0, 0, resolution, resolution),
    groups: [group],
    elements: elements.length
      ? elements
      : [makeCube("cube", [4, 0, 4], [12, 8, 12], "#6366f1")],
  };
}

function buildTemplateModel(template: ModelTemplate, name: string): ModelProject {
  const res = 64;
  if (
    template === "sword" ||
    template === "pickaxe" ||
    template === "apple" ||
    template === "potion"
  ) {
    return buildExtrudedSpriteModel(BLOXD_ITEM_SPRITES[template], name, res);
  }
  if (template === "cube") {
    return {
      name,
      resolution: res,
      useTexture: false,
      textureData: makeBlankTexture(res, "#6366f1"),
      groups: [],
      elements: [makeCube("cube", [4, 0, 4], [12, 8, 12], "#6366f1")],
    };
  }
  if (template === "crate") {
    const body = makeGroup("crate", [8, 6, 8]);
    const trim = makeGroup("trim", [8, 6, 8], { parentId: body.id });
    return {
      name,
      resolution: res,
      useTexture: false,
      textureData: makeBlankTexture(res, "#b07d4b"),
      groups: [body, trim],
      elements: [
        makeCube("core", [3, 1, 3], [13, 11, 13], "#a47148", {
          parentId: body.id,
        }),
        makeCube("base", [2, 0, 2], [14, 2, 14], "#6f4518", {
          parentId: trim.id,
        }),
        makeCube("lid", [2, 10, 2], [14, 12, 14], "#6f4518", {
          parentId: trim.id,
        }),
        makeCube("post_fl", [2, 2, 12], [4, 10, 14], "#583101", {
          parentId: trim.id,
        }),
        makeCube("post_fr", [12, 2, 12], [14, 10, 14], "#583101", {
          parentId: trim.id,
        }),
        makeCube("post_bl", [2, 2, 2], [4, 10, 4], "#583101", {
          parentId: trim.id,
        }),
        makeCube("post_br", [12, 2, 2], [14, 10, 4], "#583101", {
          parentId: trim.id,
        }),
      ],
    };
  }
  // Lamp post prop item
  const lamp = makeGroup("lamp", [8, 0, 8]);
  const head = makeGroup("lantern", [12, 21, 8], { parentId: lamp.id });
  return {
    name,
    resolution: res,
    useTexture: false,
    textureData: makeBlankTexture(res, "#facc15"),
    groups: [lamp, head],
    elements: [
      makeCube("base", [5, 0, 5], [11, 2, 11], "#334155", {
        parentId: lamp.id,
      }),
      makeCube("post", [7, 2, 7], [9, 22, 9], "#475569", {
        parentId: lamp.id,
      }),
      makeCube("arm", [7, 21, 7], [13, 22.5, 9], "#475569", {
        parentId: lamp.id,
      }),
      makeCube("cap", [10, 20, 6], [14, 21, 10], "#1e293b", {
        parentId: head.id,
      }),
      makeCube("glow", [10.5, 16.5, 6.5], [13.5, 20, 9.5], "#fde047", {
        parentId: head.id,
      }),
      makeCube("bottom", [10, 15.5, 6], [14, 16.5, 10], "#1e293b", {
        parentId: head.id,
      }),
    ],
  };
}

// --- Matrix & Vector Math (column-major 4x4) ---
function parseHexBytes(hex: string): [number, number, number] {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#818cf8";
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

function hexToRgbFloat(hex: string, shade = 1): Vec3 {
  const [r, g, b] = parseHexBytes(hex);
  return [
    Math.min(1, (r / 255) * shade),
    Math.min(1, (g / 255) * shade),
    Math.min(1, (b / 255) * shade),
  ];
}

function colorFactor(hex: string): [number, number, number, number] {
  const [r, g, b] = parseHexBytes(hex).map((v) => v / 255);
  const linear = [r, g, b].map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return [linear[0], linear[1], linear[2], 1];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function identityMat4(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mulMat4(a: Float32Array, b: Float32Array): Float32Array {
  const r = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      r[col * 4 + row] =
        a[row] * b[col * 4] +
        a[4 + row] * b[col * 4 + 1] +
        a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return r;
}

function translateMat4(x: number, y: number, z: number): Float32Array {
  const m = identityMat4();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

function rotXMat4(deg: number): Float32Array {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = identityMat4();
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}

function rotYMat4(deg: number): Float32Array {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = identityMat4();
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

function rotZMat4(deg: number): Float32Array {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const m = identityMat4();
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}

function pivotRotationMat4(origin: Vec3, rotation: Vec3): Float32Array {
  if (rotation[0] === 0 && rotation[1] === 0 && rotation[2] === 0) {
    return identityMat4();
  }
  const r = mulMat4(
    rotZMat4(rotation[2]),
    mulMat4(rotYMat4(rotation[1]), rotXMat4(rotation[0])),
  );
  return mulMat4(
    translateMat4(origin[0], origin[1], origin[2]),
    mulMat4(r, translateMat4(-origin[0], -origin[1], -origin[2])),
  );
}

function transformPoint(m: Float32Array, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

function transformNormal(m: Float32Array, n: Vec3): Vec3 {
  return normalize([
    m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
    m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
    m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
  ]);
}

function invertRigidMat4(m: Float32Array): Float32Array {
  // Inverse for orthonormal rotation + translation matrices
  const inv = identityMat4();
  inv[0] = m[0];
  inv[1] = m[4];
  inv[2] = m[8];
  inv[4] = m[1];
  inv[5] = m[5];
  inv[6] = m[9];
  inv[8] = m[2];
  inv[9] = m[6];
  inv[10] = m[10];
  const tx = m[12];
  const ty = m[13];
  const tz = m[14];
  inv[12] = -(inv[0] * tx + inv[4] * ty + inv[8] * tz);
  inv[13] = -(inv[1] * tx + inv[5] * ty + inv[9] * tz);
  inv[14] = -(inv[2] * tx + inv[6] * ty + inv[10] * tz);
  return inv;
}

function isGroupVisible(model: ModelProject, groupId: string | null): boolean {
  let cursor = groupId;
  let guard = 0;
  while (cursor && guard++ < 32) {
    const group = model.groups.find((g) => g.id === cursor);
    if (!group) return true;
    if (!group.visible) return false;
    cursor = group.parentId;
  }
  return true;
}

function getGroupWorldMatrix(
  model: ModelProject,
  groupId: string | null,
): Float32Array {
  const chain: OutlinerGroup[] = [];
  let cursor = groupId;
  let guard = 0;
  while (cursor && guard++ < 32) {
    const group = model.groups.find((g) => g.id === cursor);
    if (!group) break;
    chain.push(group);
    cursor = group.parentId;
  }
  let mat = identityMat4();
  for (let i = chain.length - 1; i >= 0; i--) {
    mat = mulMat4(mat, pivotRotationMat4(chain[i].origin, chain[i].rotation));
  }
  return mat;
}

function getElementWorldMatrix(
  model: ModelProject,
  element: CubeElement,
): Float32Array {
  const parentMat = getGroupWorldMatrix(model, element.parentId);
  return mulMat4(parentMat, pivotRotationMat4(element.origin, element.rotation));
}

function cubeBoundsWithInflate(element: CubeElement): { min: Vec3; max: Vec3 } {
  const inf = element.inflate;
  const x0 = Math.min(element.from[0], element.to[0]) - inf;
  const y0 = Math.min(element.from[1], element.to[1]) - inf;
  const z0 = Math.min(element.from[2], element.to[2]) - inf;
  const x1 = Math.max(element.from[0], element.to[0]) + inf;
  const y1 = Math.max(element.from[1], element.to[1]) + inf;
  const z1 = Math.max(element.from[2], element.to[2]) + inf;
  return { min: [x0, y0, z0], max: [x1, y1, z1] };
}

function getFaceCorners(
  face: FaceName,
  min: Vec3,
  max: Vec3,
): { corners: [Vec3, Vec3, Vec3, Vec3]; normal: Vec3 } {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  switch (face) {
    case "north":
      return {
        normal: [0, 0, -1],
        corners: [
          [x1, y0, z0],
          [x0, y0, z0],
          [x0, y1, z0],
          [x1, y1, z0],
        ],
      };
    case "south":
      return {
        normal: [0, 0, 1],
        corners: [
          [x0, y0, z1],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z1],
        ],
      };
    case "east":
      return {
        normal: [1, 0, 0],
        corners: [
          [x1, y0, z1],
          [x1, y0, z0],
          [x1, y1, z0],
          [x1, y1, z1],
        ],
      };
    case "west":
      return {
        normal: [-1, 0, 0],
        corners: [
          [x0, y0, z0],
          [x0, y0, z1],
          [x0, y1, z1],
          [x0, y1, z0],
        ],
      };
    case "up":
      return {
        normal: [0, 1, 0],
        corners: [
          [x0, y1, z1],
          [x1, y1, z1],
          [x1, y1, z0],
          [x0, y1, z0],
        ],
      };
    case "down":
      return {
        normal: [0, -1, 0],
        corners: [
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y0, z1],
          [x0, y0, z1],
        ],
      };
  }
}

function getFaceUvCoords(
  face: FaceUv,
  resolution: number,
): [[number, number], [number, number], [number, number], [number, number]] {
  const [u0, v0, u1, v1] = face.uv;
  const nu0 = u0 / resolution;
  const nv0 = v0 / resolution;
  const nu1 = u1 / resolution;
  const nv1 = v1 / resolution;
  return [
    [nu0, nv1],
    [nu1, nv1],
    [nu1, nv0],
    [nu0, nv0],
  ];
}

function createViewProjection(
  eye: Vec3,
  target: Vec3,
  aspect: number,
): Float32Array {
  const forward = normalize(sub(target, eye));
  const worldUp: Vec3 =
    Math.abs(forward[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
  const right = normalize(cross(forward, worldUp));
  const up = cross(right, forward);
  const view = new Float32Array([
    right[0],
    up[0],
    -forward[0],
    0,
    right[1],
    up[1],
    -forward[1],
    0,
    right[2],
    up[2],
    -forward[2],
    0,
    -dot(right, eye),
    -dot(up, eye),
    dot(forward, eye),
    1,
  ]);
  const fovRad = (45 * Math.PI) / 180;
  const f = 1 / Math.tan(fovRad / 2);
  const near = 0.2;
  const far = 300;
  const proj = new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) / (near - far),
    -1,
    0,
    0,
    (2 * far * near) / (near - far),
    0,
  ]);
  return mulMat4(proj, view);
}

function projectToScreen(
  vp: Float32Array,
  p: Vec3,
  width: number,
  height: number,
): [number, number, number] | null {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 0.001) return null;
  const ndcX = x / w;
  const ndcY = y / w;
  return [((ndcX + 1) * 0.5) * width, ((1 - ndcY) * 0.5) * height, w];
}

function distancePointToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function imageDataToBlob(img: ImageData): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.putImageData(img, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not encode PNG texture."))),
      "image/png",
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to encode data URL."));
    reader.readAsDataURL(blob);
  });
}

function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function floatBytes(values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((v, i) => view.setFloat32(i * 4, v, true));
  return bytes;
}

function uint32Bytes(values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((v, i) => view.setUint32(i * 4, v, true));
  return bytes;
}

export function createModelMaker(deps: ModelMakerDeps): ModelMakerApi {
  const canvas = document.querySelector<HTMLCanvasElement>("#modelCanvas")!;
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  const overlayCanvas = document.querySelector<HTMLCanvasElement>(
    "#modelOverlayCanvas",
  )!;
  const overlayCtx = overlayCanvas.getContext("2d")!;
  const uvCanvas = document.querySelector<HTMLCanvasElement>("#modelUvCanvas")!;
  const uvCtx = uvCanvas.getContext("2d", { willReadFrequently: true })!;
  const swatchContainer = document.querySelector<HTMLElement>("#modelSwatches")!;
  const outlinerContainer = document.querySelector<HTMLElement>("#modelOutliner")!;
  const modelSelect = document.querySelector<HTMLSelectElement>("#modelSelect")!;
  const modelNameInput = document.querySelector<HTMLInputElement>("#modelName")!;
  const templateSelect =
    document.querySelector<HTMLSelectElement>("#modelTemplate")!;
  const snapSelect = document.querySelector<HTMLSelectElement>("#modelSnap")!;
  const modeButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-model-mode]"),
  );
  const toolButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-model-tool]"),
  );
  const selectedNameInput =
    document.querySelector<HTMLInputElement>("#elName")!;
  const elFromInputs = [
    document.querySelector<HTMLInputElement>("#elFromX")!,
    document.querySelector<HTMLInputElement>("#elFromY")!,
    document.querySelector<HTMLInputElement>("#elFromZ")!,
  ] as const;
  const elToInputs = [
    document.querySelector<HTMLInputElement>("#elToX")!,
    document.querySelector<HTMLInputElement>("#elToY")!,
    document.querySelector<HTMLInputElement>("#elToZ")!,
  ] as const;
  const elSizeInputs = [
    document.querySelector<HTMLInputElement>("#elSizeX")!,
    document.querySelector<HTMLInputElement>("#elSizeY")!,
    document.querySelector<HTMLInputElement>("#elSizeZ")!,
  ] as const;
  const elOriginInputs = [
    document.querySelector<HTMLInputElement>("#elOriginX")!,
    document.querySelector<HTMLInputElement>("#elOriginY")!,
    document.querySelector<HTMLInputElement>("#elOriginZ")!,
  ] as const;
  const elRotInputs = [
    document.querySelector<HTMLInputElement>("#elRotX")!,
    document.querySelector<HTMLInputElement>("#elRotY")!,
    document.querySelector<HTMLInputElement>("#elRotZ")!,
  ] as const;
  const elInflateInput = document.querySelector<HTMLInputElement>("#elInflate")!;
  const elParentSelect =
    document.querySelector<HTMLSelectElement>("#elParent")!;
  const elColorInput = document.querySelector<HTMLInputElement>("#elColor")!;
  const useTexInput =
    document.querySelector<HTMLInputElement>("#modelUseTexture")!;
  const paintColorInput =
    document.querySelector<HTMLInputElement>("#modelPaintColor")!;
  const paintSizeInput =
    document.querySelector<HTMLInputElement>("#modelPaintSize")!;
  const paintSizeValue =
    document.querySelector<HTMLElement>("#modelPaintSizeValue")!;
  const faceSelect = document.querySelector<HTMLSelectElement>("#modelFace")!;
  const modelInfo = document.querySelector<HTMLElement>("#modelInfo")!;
  const statusBar = document.querySelector<HTMLElement>("#modelStatusBar")!;
  const deleteModelBtn =
    document.querySelector<HTMLButtonElement>("#deleteModel")!;
  const exportGlbBtn =
    document.querySelector<HTMLButtonElement>("#exportModel")!;
  const undoBtn = document.querySelector<HTMLButtonElement>("#modelUndo")!;
  const redoBtn = document.querySelector<HTMLButtonElement>("#modelRedo")!;
  const importInput =
    document.querySelector<HTMLInputElement>("#importBbmodelInput")!;
  const gridBtn = document.querySelector<HTMLButtonElement>("#toggleModelGrid")!;
  const axesBtn = document.querySelector<HTMLButtonElement>("#toggleModelAxes")!;
  const wireBtn = document.querySelector<HTMLButtonElement>("#toggleModelWire")!;
  const inspectorBody =
    document.querySelector<HTMLElement>("#modelInspectorBody")!;
  const elementOnlyControls = Array.from(
    document.querySelectorAll<HTMLElement>("[data-element-only]"),
  );

  // Build WebGL shaders
  let meshProgram: WebGLProgram | null = null;
  let lineProgram: WebGLProgram | null = null;
  let meshBuffer: WebGLBuffer | null = null;
  let lineBuffer: WebGLBuffer | null = null;
  let glTexture: WebGLTexture | null = null;
  const scratchTexCanvas = document.createElement("canvas");
  const scratchTexCtx = scratchTexCanvas.getContext("2d")!;

  function compileProgram(
    vsSrc: string,
    fsSrc: string,
  ): WebGLProgram | null {
    if (!gl) return null;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) return null;
    gl.shaderSource(vs, vsSrc);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(vs);
    gl.compileShader(fs);
    if (
      !gl.getShaderParameter(vs, gl.COMPILE_STATUS) ||
      !gl.getShaderParameter(fs, gl.COMPILE_STATUS)
    ) {
      return null;
    }
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
  }

  if (gl) {
    meshProgram = compileProgram(
      `
        attribute vec3 aPosition;
        attribute vec3 aColor;
        attribute vec2 aUv;
        attribute float aShade;
        uniform mat4 uViewProjection;
        varying vec3 vColor;
        varying vec2 vUv;
        varying float vShade;
        void main() {
          gl_Position = uViewProjection * vec4(aPosition, 1.0);
          vColor = aColor;
          vUv = aUv;
          vShade = aShade;
        }
      `,
      `
        precision mediump float;
        uniform sampler2D uTexture;
        uniform float uUseTexture;
        varying vec3 vColor;
        varying vec2 vUv;
        varying float vShade;
        void main() {
          vec4 base = uUseTexture > 0.5 ? texture2D(uTexture, vUv) : vec4(vColor, 1.0);
          if (base.a < 0.05) discard;
          gl_FragColor = vec4(base.rgb * vShade, base.a);
        }
      `,
    );
    lineProgram = compileProgram(
      `
        attribute vec3 aPosition;
        attribute vec3 aColor;
        uniform mat4 uViewProjection;
        varying vec3 vColor;
        void main() {
          gl_Position = uViewProjection * vec4(aPosition, 1.0);
          vColor = aColor;
        }
      `,
      `
        precision mediump float;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor, 1.0);
        }
      `,
    );
    meshBuffer = gl.createBuffer();
    lineBuffer = gl.createBuffer();
    glTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, glTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  const initialModel = buildTemplateModel("sword", modelNameInput.value || "diamond-sword");
  const models: ModelProject[] = [initialModel];
  const undoStack: ModelProject[] = [];
  const redoStack: ModelProject[] = [];

  let cameraTarget: Vec3 = [8, 8, 8];
  let cameraAzimuth = 0.42;
  let cameraElevation = 0.22;
  let cameraDistance = 26;
  let cameraLabel = "Iso";

  let hoveredAxis: Axis | null = null;
  let hoveredElementId: string | null = null;
  let activeGizmoDrag: {
    axis: Axis;
    startPointerX: number;
    startPointerY: number;
    originScreen: [number, number];
    axisDirScreen: [number, number];
    startFrom: Vec3;
    startTo: Vec3;
    startOrigin: Vec3;
    startRot: Vec3;
    startAngle: number;
  } | null = null;
  let activeOrbit: {
    mode: "orbit" | "pan";
    x: number;
    y: number;
    azimuth: number;
    elevation: number;
    target: Vec3;
    moved: boolean;
  } | null = null;
  let uvPainting = false;
  let lastViewProjection: Float32Array = identityMat4();
  let lastGizmoCenter: Vec3 | null = null;
  let lastGizmoAxisEnd: [Vec3, Vec3, Vec3] | null = null;

  function pushUndo(): void {
    undoStack.push(cloneModel(api.currentModel));
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
  }

  function updateHistoryButtons(): void {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }

  function getCameraVectors(): {
    eye: Vec3;
    forward: Vec3;
    right: Vec3;
    up: Vec3;
  } {
    const horiz = Math.cos(cameraElevation) * cameraDistance;
    const eye: Vec3 = [
      cameraTarget[0] + Math.sin(cameraAzimuth) * horiz,
      cameraTarget[1] + Math.sin(cameraElevation) * cameraDistance,
      cameraTarget[2] + Math.cos(cameraAzimuth) * horiz,
    ];
    const forward = normalize(sub(cameraTarget, eye));
    const worldUp: Vec3 =
      Math.abs(forward[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
    const right = normalize(cross(forward, worldUp));
    const up = cross(right, forward);
    return { eye, forward, right, up };
  }

  function buildRay(clientX: number, clientY: number): { origin: Vec3; dir: Vec3 } {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;
    const ndcX = px * 2 - 1;
    const ndcY = 1 - py * 2;
    const { eye, forward, right, up } = getCameraVectors();
    const tanHalf = Math.tan((45 * Math.PI) / 360);
    const aspect = rect.width / Math.max(1, rect.height);
    const dir = normalize([
      forward[0] + right[0] * ndcX * aspect * tanHalf + up[0] * ndcY * tanHalf,
      forward[1] + right[1] * ndcX * aspect * tanHalf + up[1] * ndcY * tanHalf,
      forward[2] + right[2] * ndcX * aspect * tanHalf + up[2] * ndcY * tanHalf,
    ]);
    return { origin: eye, dir };
  }

  function pickElement(
    clientX: number,
    clientY: number,
  ): {
    element: CubeElement;
    face: FaceName;
    uv: [number, number];
    distance: number;
  } | null {
    const model = api.currentModel;
    const ray = buildRay(clientX, clientY);
    let best: {
      element: CubeElement;
      face: FaceName;
      uv: [number, number];
      distance: number;
    } | null = null;

    for (const element of model.elements) {
      if (!element.visible || !isGroupVisible(model, element.parentId)) continue;
      const worldMat = getElementWorldMatrix(model, element);
      const inv = invertRigidMat4(worldMat);
      const localOrigin = transformPoint(inv, ray.origin);
      const localDir = transformNormal(inv, ray.dir);
      const { min, max } = cubeBoundsWithInflate(element);

      let tMin = 0;
      let tMax = Number.POSITIVE_INFINITY;
      let hitAxis: Axis = 0;
      let hitSign = 1;
      for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(localDir[axis]) < 1e-6) {
          if (localOrigin[axis] < min[axis] || localOrigin[axis] > max[axis]) {
            tMin = Number.POSITIVE_INFINITY;
            break;
          }
          continue;
        }
        const t1 = (min[axis] - localOrigin[axis]) / localDir[axis];
        const t2 = (max[axis] - localOrigin[axis]) / localDir[axis];
        const tNear = Math.min(t1, t2);
        const tFar = Math.max(t1, t2);
        const sign = t1 <= t2 ? -1 : 1;
        if (tNear > tMin) {
          tMin = tNear;
          hitAxis = axis as Axis;
          hitSign = sign;
        }
        tMax = Math.min(tMax, tFar);
      }

      if (tMin <= tMax && tMax >= 0 && (!best || tMin < best.distance)) {
        const face: FaceName =
          hitAxis === 0
            ? hitSign > 0
              ? "east"
              : "west"
            : hitAxis === 1
              ? hitSign > 0
                ? "up"
                : "down"
              : hitSign > 0
                ? "south"
                : "north";
        const hitPos: Vec3 = [
          localOrigin[0] + localDir[0] * tMin,
          localOrigin[1] + localDir[1] * tMin,
          localOrigin[2] + localDir[2] * tMin,
        ];
        const spanX = Math.max(0.001, max[0] - min[0]);
        const spanY = Math.max(0.001, max[1] - min[1]);
        const spanZ = Math.max(0.001, max[2] - min[2]);
        let uFrac = 0.5;
        let vFrac = 0.5;
        if (face === "south") {
          uFrac = (hitPos[0] - min[0]) / spanX;
          vFrac = (max[1] - hitPos[1]) / spanY;
        } else if (face === "north") {
          uFrac = (max[0] - hitPos[0]) / spanX;
          vFrac = (max[1] - hitPos[1]) / spanY;
        } else if (face === "east") {
          uFrac = (max[2] - hitPos[2]) / spanZ;
          vFrac = (max[1] - hitPos[1]) / spanY;
        } else if (face === "west") {
          uFrac = (hitPos[2] - min[2]) / spanZ;
          vFrac = (max[1] - hitPos[1]) / spanY;
        } else if (face === "up") {
          uFrac = (hitPos[0] - min[0]) / spanX;
          vFrac = (hitPos[2] - min[2]) / spanZ;
        } else {
          uFrac = (hitPos[0] - min[0]) / spanX;
          vFrac = (max[2] - hitPos[2]) / spanZ;
        }
        const fUv = element.faces[face].uv;
        const px = Math.floor(fUv[0] + uFrac * (fUv[2] - fUv[0]));
        const py = Math.floor(fUv[1] + vFrac * (fUv[3] - fUv[1]));
        best = {
          element,
          face,
          uv: [
            Math.max(0, Math.min(model.resolution - 1, px)),
            Math.max(0, Math.min(model.resolution - 1, py)),
          ],
          distance: tMin,
        };
      }
    }
    return best;
  }

  function getActiveGizmoPoint(): Vec3 | null {
    const model = api.currentModel;
    const el = api.selectedElement;
    if (el) {
      if (!el.visible || !isGroupVisible(model, el.parentId)) return null;
      const worldMat = getElementWorldMatrix(model, el);
      if (api.tool === "rotate") {
        return transformPoint(worldMat, el.origin);
      }
      const { min, max } = cubeBoundsWithInflate(el);
      const center: Vec3 = [
        (min[0] + max[0]) / 2,
        (min[1] + max[1]) / 2,
        (min[2] + max[2]) / 2,
      ];
      return transformPoint(worldMat, center);
    }
    const group = api.selectedGroup;
    if (group) {
      if (!isGroupVisible(model, group.id)) return null;
      const worldMat = getGroupWorldMatrix(model, group.id);
      return transformPoint(worldMat, group.origin);
    }
    return null;
  }

  function hitTestGizmo(clientX: number, clientY: number): Axis | null {
    if (
      !lastGizmoCenter ||
      !lastGizmoAxisEnd ||
      (api.tool !== "move" && api.tool !== "resize" && api.tool !== "rotate")
    ) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const w = rect.width;
    const h = rect.height;

    if (api.tool === "rotate") {
      // Check proximity to each projected rotation ring
      const radius = Math.max(4, Math.min(12, cameraDistance * 0.2));
      let bestAxis: Axis | null = null;
      let bestDist = 11;
      for (let axis = 0 as Axis; axis < 3; axis = (axis + 1) as Axis) {
        let prev: [number, number, number] | null = null;
        for (let i = 0; i <= 32; i++) {
          const theta = (i / 32) * Math.PI * 2;
          const c = Math.cos(theta) * radius;
          const s = Math.sin(theta) * radius;
          const pt: Vec3 =
            axis === 0
              ? [lastGizmoCenter[0], lastGizmoCenter[1] + c, lastGizmoCenter[2] + s]
              : axis === 1
                ? [lastGizmoCenter[0] + c, lastGizmoCenter[1], lastGizmoCenter[2] + s]
                : [lastGizmoCenter[0] + c, lastGizmoCenter[1] + s, lastGizmoCenter[2]];
          const proj = projectToScreen(lastViewProjection, pt, w, h);
          if (proj && prev) {
            const d = distancePointToSegment2D(px, py, prev[0], prev[1], proj[0], proj[1]);
            if (d < bestDist) {
              bestDist = d;
              bestAxis = axis;
            }
          }
          prev = proj;
        }
      }
      return bestAxis;
    }

    const originScreen = projectToScreen(lastViewProjection, lastGizmoCenter, w, h);
    if (!originScreen) return null;
    let bestAxis: Axis | null = null;
    let bestDist = 12;
    for (let axis = 0 as Axis; axis < 3; axis = (axis + 1) as Axis) {
      const endScreen = projectToScreen(
        lastViewProjection,
        lastGizmoAxisEnd[axis],
        w,
        h,
      );
      if (!endScreen) continue;
      const d = distancePointToSegment2D(
        px,
        py,
        originScreen[0],
        originScreen[1],
        endScreen[0],
        endScreen[1],
      );
      if (d < bestDist) {
        bestDist = d;
        bestAxis = axis;
      }
    }
    return bestAxis;
  }

  function renderViewport(): void {
    const model = api.currentModel;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = Math.max(1, canvas.clientWidth);
    const cssHeight = Math.max(1, canvas.clientHeight);
    const width = Math.max(1, Math.round(cssWidth * pixelRatio));
    const height = Math.max(1, Math.round(cssHeight * pixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
    }

    const { eye } = getCameraVectors();
    const vp = createViewProjection(eye, cameraTarget, width / height);
    lastViewProjection = vp;

    if (!gl || !meshProgram || !lineProgram || !meshBuffer || !lineBuffer) {
      statusBar.textContent = "WebGL unavailable in this browser.";
      return;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0.14, 0.175, 0.245, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    // 1. Grid & axes lines
    const lineVerts: number[] = [];
    const pushLine = (a: Vec3, b: Vec3, color: Vec3) => {
      lineVerts.push(a[0], a[1], a[2], color[0], color[1], color[2]);
      lineVerts.push(b[0], b[1], b[2], color[0], color[1], color[2]);
    };

    if (api.showGrid) {
      // Main 16x16 Blockbench block grid (0..16) plus soft outer grid (-16..32)
      const outer: Vec3 = [0.14, 0.19, 0.3];
      const inner: Vec3 = [0.24, 0.32, 0.48];
      for (let i = -16; i <= 32; i += 4) {
        const inside = i >= 0 && i <= 16;
        pushLine([i, 0, -16], [i, 0, 32], inside ? inner : outer);
        pushLine([-16, 0, i], [32, 0, i], inside ? inner : outer);
      }
      // Subtle 1-unit subdivisions inside the 0..16 block tile
      for (let i = 1; i < 16; i++) {
        if (i % 4 === 0) continue;
        pushLine([i, 0.004, 0], [i, 0.004, 16], [0.17, 0.23, 0.36]);
        pushLine([0, 0.004, i], [16, 0.004, i], [0.17, 0.23, 0.36]);
      }
      // Block bounds outline
      const frame: Vec3 = [0.38, 0.48, 0.72];
      pushLine([0, 0.01, 0], [16, 0.01, 0], frame);
      pushLine([16, 0.01, 0], [16, 0.01, 16], frame);
      pushLine([16, 0.01, 16], [0, 0.01, 16], frame);
      pushLine([0, 0.01, 16], [0, 0.01, 0], frame);
    }

    if (api.showAxes) {
      pushLine([8, 0.02, 8], [26, 0.02, 8], [0.98, 0.44, 0.52]); // X
      pushLine([8, 0, 8], [8, 22, 8], [0.43, 0.91, 0.72]); // Y
      pushLine([8, 0.02, 8], [8, 0.02, 26], [0.38, 0.65, 0.98]); // Z
    }

    // 2. Cubes mesh
    const meshVerts: number[] = [];
    const wireVerts: number[] = [];
    let visibleCubes = 0;

    for (const el of model.elements) {
      if (!el.visible || !isGroupVisible(model, el.parentId)) continue;
      visibleCubes++;
      const worldMat = getElementWorldMatrix(model, el);
      const { min, max } = cubeBoundsWithInflate(el);
      const isSelected = el.id === api.selectedElementId;
      const isHovered = el.id === hoveredElementId && !isSelected;

      for (const faceName of FACE_NAMES) {
        const { corners } = getFaceCorners(faceName, min, max);
        const worldCorners = corners.map((c) => transformPoint(worldMat, c));
        const faceData = el.faces[faceName];
        const uvs = getFaceUvCoords(faceData, model.resolution);
        const baseColor = hexToRgbFloat(faceData.color);
        const shade = FACE_SHADE[faceName] * (isHovered ? 1.12 : 1);

        for (const idx of [0, 1, 2, 0, 2, 3]) {
          const p = worldCorners[idx];
          const uv = uvs[idx];
          meshVerts.push(
            p[0],
            p[1],
            p[2],
            baseColor[0],
            baseColor[1],
            baseColor[2],
            uv[0],
            uv[1],
            shade,
          );
        }

        if (api.showWireframe || isSelected || isHovered) {
          const edgeColor: Vec3 = isSelected
            ? [0.68, 0.74, 1.0]
            : isHovered
              ? [0.95, 0.96, 0.68]
              : [0.06, 0.09, 0.16];
          for (let i = 0; i < 4; i++) {
            const a = worldCorners[i];
            const b = worldCorners[(i + 1) % 4];
            wireVerts.push(a[0], a[1], a[2], edgeColor[0], edgeColor[1], edgeColor[2]);
            wireVerts.push(b[0], b[1], b[2], edgeColor[0], edgeColor[1], edgeColor[2]);
          }
        }
      }
    }

    // Draw grid/axes
    if (lineVerts.length > 0) {
      gl.useProgram(lineProgram);
      gl.uniformMatrix4fv(
        gl.getUniformLocation(lineProgram, "uViewProjection"),
        false,
        vp,
      );
      const posLoc = gl.getAttribLocation(lineProgram, "aPosition");
      const colLoc = gl.getAttribLocation(lineProgram, "aColor");
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(colLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(colLoc, 3, gl.FLOAT, false, 24, 12);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineVerts), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, lineVerts.length / 6);
    }

    // Upload texture
    if (
      scratchTexCanvas.width !== model.resolution ||
      scratchTexCanvas.height !== model.resolution
    ) {
      scratchTexCanvas.width = model.resolution;
      scratchTexCanvas.height = model.resolution;
    }
    scratchTexCtx.putImageData(model.textureData, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, glTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      scratchTexCanvas,
    );

    // Draw meshes
    if (meshVerts.length > 0) {
      gl.useProgram(meshProgram);
      gl.uniformMatrix4fv(
        gl.getUniformLocation(meshProgram, "uViewProjection"),
        false,
        vp,
      );
      gl.uniform1f(
        gl.getUniformLocation(meshProgram, "uUseTexture"),
        model.useTexture ? 1 : 0,
      );
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, glTexture);
      gl.uniform1i(gl.getUniformLocation(meshProgram, "uTexture"), 0);

      const posLoc = gl.getAttribLocation(meshProgram, "aPosition");
      const colLoc = gl.getAttribLocation(meshProgram, "aColor");
      const uvLoc = gl.getAttribLocation(meshProgram, "aUv");
      const shadeLoc = gl.getAttribLocation(meshProgram, "aShade");
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(colLoc);
      gl.enableVertexAttribArray(uvLoc);
      gl.enableVertexAttribArray(shadeLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 36, 0);
      gl.vertexAttribPointer(colLoc, 3, gl.FLOAT, false, 36, 12);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 36, 24);
      gl.vertexAttribPointer(shadeLoc, 1, gl.FLOAT, false, 36, 32);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshVerts), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, meshVerts.length / 9);
    }

    // Draw selection / wireframe outlines
    if (wireVerts.length > 0) {
      gl.useProgram(lineProgram);
      gl.uniformMatrix4fv(
        gl.getUniformLocation(lineProgram, "uViewProjection"),
        false,
        vp,
      );
      const posLoc = gl.getAttribLocation(lineProgram, "aPosition");
      const colLoc = gl.getAttribLocation(lineProgram, "aColor");
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(colLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(colLoc, 3, gl.FLOAT, false, 24, 12);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(wireVerts), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, wireVerts.length / 6);
    }

    // 3. Draw 2D Overlay (Pivot dot, Interactive 3D Gizmo, Orientation Triad)
    drawOverlay(vp, cssWidth, cssHeight, pixelRatio);

    // 4. Status bar & summary
    const selEl = api.selectedElement;
    const selGrp = api.selectedGroup;
    const dimsText = selEl
      ? `${selEl.name} · ${roundTo(selEl.to[0] - selEl.from[0], 0.01)} × ${roundTo(selEl.to[1] - selEl.from[1], 0.01)} × ${roundTo(selEl.to[2] - selEl.from[2], 0.01)}`
      : selGrp
        ? `Group: ${selGrp.name}`
        : "No selection";
    statusBar.textContent = `${api.mode.toUpperCase()} · ${api.tool.toUpperCase()} · ${dimsText} · Snap ${api.snap === 0 ? "Free" : api.snap} · View: ${cameraLabel}`;
    modelInfo.textContent = `${model.name || "Untitled model"} · ${model.elements.length} cube${model.elements.length === 1 ? "" : "s"} (${visibleCubes} visible) · ${model.groups.length} group${model.groups.length === 1 ? "" : "s"} · ${model.resolution}px atlas`;
    exportGlbBtn.disabled = model.elements.length === 0;
  }

  function drawOverlay(
    vp: Float32Array,
    width: number,
    height: number,
    dpr: number,
  ): void {
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlayCtx.clearRect(0, 0, width, height);

    const gizmoCenter = getActiveGizmoPoint();
    lastGizmoCenter = gizmoCenter;
    lastGizmoAxisEnd = null;

    // Draw pivot sphere marker for selected element or group
    const activePivotWorld = (() => {
      const model = api.currentModel;
      if (api.selectedElement) {
        const el = api.selectedElement;
        return transformPoint(getElementWorldMatrix(model, el), el.origin);
      }
      if (api.selectedGroup) {
        const g = api.selectedGroup;
        return transformPoint(getGroupWorldMatrix(model, g.id), g.origin);
      }
      return null;
    })();
    if (activePivotWorld) {
      const sp = projectToScreen(vp, activePivotWorld, width, height);
      if (sp) {
        overlayCtx.beginPath();
        overlayCtx.arc(sp[0], sp[1], 5, 0, Math.PI * 2);
        overlayCtx.fillStyle = "#f8fafc";
        overlayCtx.fill();
        overlayCtx.lineWidth = 2;
        overlayCtx.strokeStyle = "#818cf8";
        overlayCtx.stroke();
      }
    }

    if (
      gizmoCenter &&
      (api.tool === "move" || api.tool === "resize" || api.tool === "rotate")
    ) {
      const axisColors: [string, string, string] = [
        "#fb7185",
        "#6ee7b7",
        "#60a5fa",
      ];
      const axisNames: [string, string, string] = ["X", "Y", "Z"];
      if (api.tool === "rotate") {
        const radius = Math.max(4, Math.min(12, cameraDistance * 0.2));
        for (let axis = 0 as Axis; axis < 3; axis = (axis + 1) as Axis) {
          const active =
            hoveredAxis === axis || activeGizmoDrag?.axis === axis;
          overlayCtx.beginPath();
          let started = false;
          for (let i = 0; i <= 40; i++) {
            const theta = (i / 40) * Math.PI * 2;
            const c = Math.cos(theta) * radius;
            const s = Math.sin(theta) * radius;
            const pt: Vec3 =
              axis === 0
                ? [gizmoCenter[0], gizmoCenter[1] + c, gizmoCenter[2] + s]
                : axis === 1
                  ? [gizmoCenter[0] + c, gizmoCenter[1], gizmoCenter[2] + s]
                  : [gizmoCenter[0] + c, gizmoCenter[1] + s, gizmoCenter[2]];
            const p = projectToScreen(vp, pt, width, height);
            if (!p) continue;
            if (!started) {
              overlayCtx.moveTo(p[0], p[1]);
              started = true;
            } else {
              overlayCtx.lineTo(p[0], p[1]);
            }
          }
          overlayCtx.strokeStyle = active ? "#fde047" : axisColors[axis];
          overlayCtx.lineWidth = active ? 3 : 2;
          overlayCtx.stroke();
        }
        lastGizmoAxisEnd = [
          add(gizmoCenter, [radius, 0, 0]),
          add(gizmoCenter, [0, radius, 0]),
          add(gizmoCenter, [0, 0, radius]),
        ];
      } else {
        const arm = Math.max(4.5, Math.min(14, cameraDistance * 0.22));
        const ends: [Vec3, Vec3, Vec3] = [
          add(gizmoCenter, [arm, 0, 0]),
          add(gizmoCenter, [0, arm, 0]),
          add(gizmoCenter, [0, 0, arm]),
        ];
        lastGizmoAxisEnd = ends;
        const p0 = projectToScreen(vp, gizmoCenter, width, height);
        if (p0) {
          for (let axis = 0 as Axis; axis < 3; axis = (axis + 1) as Axis) {
            const p1 = projectToScreen(vp, ends[axis], width, height);
            if (!p1) continue;
            const active =
              hoveredAxis === axis || activeGizmoDrag?.axis === axis;
            const color = active ? "#fde047" : axisColors[axis];
            overlayCtx.beginPath();
            overlayCtx.moveTo(p0[0], p0[1]);
            overlayCtx.lineTo(p1[0], p1[1]);
            overlayCtx.strokeStyle = color;
            overlayCtx.lineWidth = active ? 3.5 : 2.5;
            overlayCtx.stroke();

            if (api.tool === "resize") {
              overlayCtx.fillStyle = color;
              overlayCtx.fillRect(p1[0] - 5, p1[1] - 5, 10, 10);
            } else {
              const angle = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
              overlayCtx.beginPath();
              overlayCtx.moveTo(p1[0], p1[1]);
              overlayCtx.lineTo(
                p1[0] - Math.cos(angle - 0.45) * 10,
                p1[1] - Math.sin(angle - 0.45) * 10,
              );
              overlayCtx.lineTo(
                p1[0] - Math.cos(angle + 0.45) * 10,
                p1[1] - Math.sin(angle + 0.45) * 10,
              );
              overlayCtx.closePath();
              overlayCtx.fillStyle = color;
              overlayCtx.fill();
            }

            overlayCtx.font = "700 10px ui-monospace, monospace";
            overlayCtx.fillStyle = color;
            overlayCtx.fillText(axisNames[axis], p1[0] + 7, p1[1] + 4);
          }
        }
      }
    }

    // Corner orientation gizmo (Blockbench-style compass)
    const cornerX = width - 48;
    const cornerY = 48;
    const { right, up } = getCameraVectors();
    const axes: { v: Vec3; color: string; label: string }[] = [
      { v: [1, 0, 0], color: "#fb7185", label: "X" },
      { v: [0, 1, 0], color: "#6ee7b7", label: "Y" },
      { v: [0, 0, 1], color: "#60a5fa", label: "Z" },
    ];
    overlayCtx.beginPath();
    overlayCtx.arc(cornerX, cornerY, 34, 0, Math.PI * 2);
    overlayCtx.fillStyle = "rgba(11, 16, 32, 0.72)";
    overlayCtx.fill();
    overlayCtx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    overlayCtx.lineWidth = 1;
    overlayCtx.stroke();
    axes
      .map((a) => ({
        ...a,
        sx: dot(a.v, right) * 23,
        sy: -dot(a.v, up) * 23,
        depth: dot(a.v, normalize(sub(cameraTarget, getCameraVectors().eye))),
      }))
      .sort((a, b) => b.depth - a.depth)
      .forEach((a) => {
        overlayCtx.beginPath();
        overlayCtx.moveTo(cornerX, cornerY);
        overlayCtx.lineTo(cornerX + a.sx, cornerY + a.sy);
        overlayCtx.strokeStyle = a.color;
        overlayCtx.lineWidth = 2;
        overlayCtx.stroke();
        overlayCtx.beginPath();
        overlayCtx.arc(cornerX + a.sx, cornerY + a.sy, 7, 0, Math.PI * 2);
        overlayCtx.fillStyle = a.color;
        overlayCtx.fill();
        overlayCtx.font = "700 9px ui-monospace, monospace";
        overlayCtx.fillStyle = "#0b1020";
        overlayCtx.textAlign = "center";
        overlayCtx.textBaseline = "middle";
        overlayCtx.fillText(a.label, cornerX + a.sx, cornerY + a.sy + 0.5);
      });
    overlayCtx.textAlign = "left";
    overlayCtx.textBaseline = "alphabetic";
  }

  function renderUvCanvas(): void {
    const model = api.currentModel;
    const res = model.resolution;
    if (uvCanvas.width !== res || uvCanvas.height !== res) {
      uvCanvas.width = res;
      uvCanvas.height = res;
    }
    uvCtx.imageSmoothingEnabled = false;
    uvCtx.putImageData(model.textureData, 0, 0);

    // Highlight selected element UV rectangles like Blockbench
    const el = api.selectedElement;
    if (el) {
      for (const faceName of FACE_NAMES) {
        const [u0, v0, u1, v1] = el.faces[faceName].uv;
        const isCurrent = faceName === api.selectedFace;
        uvCtx.strokeStyle = isCurrent ? "#fde047" : "rgba(129, 140, 248, 0.85)";
        uvCtx.lineWidth = isCurrent ? 1.5 : 0.75;
        uvCtx.strokeRect(
          u0 + 0.5,
          v0 + 0.5,
          Math.max(1, u1 - u0 - 1),
          Math.max(1, v1 - v0 - 1),
        );
        uvCtx.fillStyle = isCurrent ? "#fde047" : "#eef2ff";
        uvCtx.font = "700 6px ui-monospace, monospace";
        uvCtx.fillText(FACE_LABELS[faceName], u0 + 2, v0 + 6.5);
      }
    }
  }

  function renderModelSelect(): void {
    modelSelect.replaceChildren();
    models.forEach((m, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `${m.name || "Untitled"} (${m.elements.length} cubes)`;
      opt.selected = i === api.currentModelIndex;
      modelSelect.append(opt);
    });
    deleteModelBtn.disabled = models.length <= 1;
    modelNameInput.value = api.currentModel.name;
  }

  function renderOutliner(): void {
    const model = api.currentModel;
    outlinerContainer.replaceChildren();

    const makeRow = (
      kind: "group" | "element",
      id: string,
      name: string,
      depth: number,
      visible: boolean,
      locked: boolean,
      colorDot?: string,
      expanded?: boolean,
    ) => {
      const row = document.createElement("div");
      const selected =
        (kind === "element" && api.selectedElementId === id) ||
        (kind === "group" && api.selectedGroupId === id);
      row.className = `bb-tree-row${selected ? " selected" : ""}`;
      row.style.paddingLeft = `${8 + depth * 14}px`;

      if (kind === "group") {
        const expBtn = document.createElement("button");
        expBtn.type = "button";
        expBtn.className = "bb-icon-btn";
        expBtn.title = expanded ? "Collapse group" : "Expand group";
        expBtn.innerHTML = `<i class="fa-solid fa-chevron-${expanded ? "down" : "right"}"></i>`;
        expBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          api.toggleGroupExpanded(id);
        });
        row.append(expBtn);
      } else {
        const dotEl = document.createElement("span");
        dotEl.className = "bb-cube-swatch";
        dotEl.style.background = colorDot || "#818cf8";
        row.append(dotEl);
      }

      const icon = document.createElement("i");
      icon.className =
        kind === "group" ? "fa-solid fa-folder bb-tree-icon" : "fa-solid fa-cube bb-tree-icon";
      const label = document.createElement("span");
      label.className = "bb-tree-label";
      label.textContent = name || (kind === "group" ? "group" : "cube");

      const controls = document.createElement("span");
      controls.className = "bb-tree-actions";

      const visBtn = document.createElement("button");
      visBtn.type = "button";
      visBtn.className = `bb-icon-btn${visible ? "" : " dim"}`;
      visBtn.title = visible ? "Hide" : "Show";
      visBtn.innerHTML = `<i class="fa-solid fa-eye${visible ? "" : "-slash"}"></i>`;
      visBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        api.toggleVisibility(kind, id);
      });

      const lockBtn = document.createElement("button");
      lockBtn.type = "button";
      lockBtn.className = `bb-icon-btn${locked ? " warn" : ""}`;
      lockBtn.title = locked ? "Unlock" : "Lock";
      lockBtn.innerHTML = `<i class="fa-solid fa-${locked ? "lock" : "lock-open"}"></i>`;
      lockBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        api.toggleLock(kind, id);
      });

      controls.append(visBtn, lockBtn);
      row.append(icon, label, controls);
      row.addEventListener("click", () => {
        if (kind === "group") api.selectGroup(id);
        else api.selectElement(id);
      });
      return row;
    };

    const appendBranch = (parentId: string | null, depth: number) => {
      const childGroups = model.groups.filter((g) => g.parentId === parentId);
      for (const group of childGroups) {
        outlinerContainer.append(
          makeRow(
            "group",
            group.id,
            group.name,
            depth,
            group.visible,
            group.locked,
            undefined,
            group.expanded,
          ),
        );
        if (group.expanded) {
          appendBranch(group.id, depth + 1);
        }
      }
      const childElements = model.elements.filter((e) => e.parentId === parentId);
      for (const el of childElements) {
        outlinerContainer.append(
          makeRow(
            "element",
            el.id,
            el.name,
            depth,
            el.visible,
            el.locked,
            el.color,
          ),
        );
      }
    };

    appendBranch(null, 0);
    if (model.groups.length === 0 && model.elements.length === 0) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.style.padding = "8px";
      empty.textContent = "Empty model. Click + Cube to begin.";
      outlinerContainer.append(empty);
    }
  }

  function renderInspector(): void {
    const model = api.currentModel;
    const el = api.selectedElement;
    const group = api.selectedGroup;

    // Parent dropdown options
    elParentSelect.replaceChildren();
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "(Root)";
    elParentSelect.append(rootOpt);
    for (const g of model.groups) {
      if (group && g.id === group.id) continue;
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = g.name;
      elParentSelect.append(opt);
    }

    useTexInput.checked = model.useTexture;
    faceSelect.value = api.selectedFace;
    snapSelect.value = String(api.snap);

    modeButtons.forEach((b) =>
      b.classList.toggle("active", b.dataset.modelMode === api.mode),
    );
    toolButtons.forEach((b) =>
      b.classList.toggle("active", b.dataset.modelTool === api.tool),
    );
    gridBtn.classList.toggle("active", api.showGrid);
    axesBtn.classList.toggle("active", api.showAxes);
    wireBtn.classList.toggle("active", api.showWireframe);

    const hasSelection = Boolean(el || group);
    inspectorBody.classList.toggle("disabled-panel", !hasSelection);
    elementOnlyControls.forEach((node) => {
      node.style.display = el ? "" : "none";
    });

    if (el) {
      selectedNameInput.value = el.name;
      elParentSelect.value = el.parentId ?? "";
      for (let i = 0; i < 3; i++) {
        elFromInputs[i].value = String(roundTo(el.from[i], 0.01));
        elToInputs[i].value = String(roundTo(el.to[i], 0.01));
        elSizeInputs[i].value = String(roundTo(el.to[i] - el.from[i], 0.01));
        elOriginInputs[i].value = String(roundTo(el.origin[i], 0.01));
        elRotInputs[i].value = String(roundTo(el.rotation[i], 0.1));
      }
      elInflateInput.value = String(roundTo(el.inflate, 0.01));
      elColorInput.value = el.faces[api.selectedFace].color;
    } else if (group) {
      selectedNameInput.value = group.name;
      elParentSelect.value = group.parentId ?? "";
      for (let i = 0; i < 3; i++) {
        elOriginInputs[i].value = String(roundTo(group.origin[i], 0.01));
        elRotInputs[i].value = String(roundTo(group.rotation[i], 0.1));
      }
    } else {
      selectedNameInput.value = "";
    }
    updateHistoryButtons();
  }

  // Swatches
  SWATCH_COLORS.forEach((hex) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bb-swatch-btn";
    btn.style.background = hex;
    btn.title = hex;
    btn.addEventListener("click", () => {
      if (api.mode === "paint" || api.tool === "paint") {
        api.paintColor = hex;
        paintColorInput.value = hex;
      } else if (api.selectedElement) {
        api.setElementColor(hex);
      } else {
        api.paintColor = hex;
        paintColorInput.value = hex;
      }
    });
    swatchContainer.append(btn);
  });

  const api: ModelMakerApi = {
    models,
    currentModelIndex: 0,
    mode: "edit",
    tool: "move",
    snap: 1,
    selectedElementId: initialModel.elements[0]?.id ?? null,
    selectedGroupId: null,
    selectedFace: "south",
    paintColor: paintColorInput.value,
    paintSize: Number(paintSizeInput.value) || 1,
    showGrid: true,
    showAxes: true,
    showWireframe: false,
    get currentModel() {
      return models[this.currentModelIndex];
    },
    get selectedElement() {
      if (!this.selectedElementId) return null;
      return (
        this.currentModel.elements.find((e) => e.id === this.selectedElementId) ??
        null
      );
    },
    get selectedGroup() {
      if (!this.selectedGroupId) return null;
      return (
        this.currentModel.groups.find((g) => g.id === this.selectedGroupId) ??
        null
      );
    },
    selectModel(index) {
      if (index < 0 || index >= models.length) return;
      this.currentModelIndex = index;
      this.selectedElementId = this.currentModel.elements[0]?.id ?? null;
      this.selectedGroupId = null;
      undoStack.length = 0;
      redoStack.length = 0;
      this.renderAll();
      deps.onChange();
    },
    addModel(duplicate = false) {
      const name = deps.uniqueAssetName(
        duplicate ? `${this.currentModel.name}-copy` : `model-${models.length + 1}`,
        models.map((m) => m.name),
        "model",
      );
      const next = duplicate
        ? { ...cloneModel(this.currentModel), name }
        : buildTemplateModel("cube", name);
      models.push(next);
      this.selectModel(models.length - 1);
    },
    deleteModel() {
      if (models.length <= 1) return;
      models.splice(this.currentModelIndex, 1);
      this.selectModel(Math.min(this.currentModelIndex, models.length - 1));
    },
    renameModel(name) {
      this.currentModel.name = name;
      renderModelSelect();
      renderViewport();
      deps.onChange();
    },
    loadTemplate(template) {
      pushUndo();
      const built = buildTemplateModel(template, this.currentModel.name);
      this.currentModel.resolution = built.resolution;
      this.currentModel.useTexture = built.useTexture;
      this.currentModel.textureData = built.textureData;
      this.currentModel.groups = built.groups;
      this.currentModel.elements = built.elements;
      this.selectedElementId = built.elements[0]?.id ?? null;
      this.selectedGroupId = null;
      this.renderAll();
      deps.onChange();
    },
    addCube() {
      pushUndo();
      const parentId =
        this.selectedGroupId ?? this.selectedElement?.parentId ?? null;
      const count = this.currentModel.elements.length + 1;
      const cube = makeCube(`cube_${count}`, [4, 0, 4], [12, 8, 12], elColorInput.value || "#6366f1", {
        parentId,
      });
      this.currentModel.elements.push(cube);
      this.selectedElementId = cube.id;
      this.selectedGroupId = null;
      this.renderAll();
      deps.onChange();
    },
    addGroup() {
      pushUndo();
      const parentId = this.selectedGroupId ?? null;
      const group = makeGroup(`group_${this.currentModel.groups.length + 1}`, [8, 8, 8], {
        parentId,
      });
      this.currentModel.groups.push(group);
      this.selectedGroupId = group.id;
      this.selectedElementId = null;
      this.renderAll();
    },
    duplicateSelected() {
      if (this.selectedElement) {
        pushUndo();
        const src = this.selectedElement;
        const copy = makeCube(
          `${src.name}_copy`,
          [src.from[0] + 1, src.from[1], src.from[2] + 1],
          [src.to[0] + 1, src.to[1], src.to[2] + 1],
          src.color,
          {
            parentId: src.parentId,
            origin: [src.origin[0] + 1, src.origin[1], src.origin[2] + 1],
            rotation: src.rotation,
            inflate: src.inflate,
            faces: {
              north: { ...src.faces.north, uv: [...src.faces.north.uv] },
              east: { ...src.faces.east, uv: [...src.faces.east.uv] },
              south: { ...src.faces.south, uv: [...src.faces.south.uv] },
              west: { ...src.faces.west, uv: [...src.faces.west.uv] },
              up: { ...src.faces.up, uv: [...src.faces.up.uv] },
              down: { ...src.faces.down, uv: [...src.faces.down.uv] },
            },
          },
        );
        this.currentModel.elements.push(copy);
        this.selectedElementId = copy.id;
        this.renderAll();
        deps.onChange();
      } else if (this.selectedGroup) {
        pushUndo();
        const src = this.selectedGroup;
        const grp = makeGroup(`${src.name}_copy`, src.origin, {
          parentId: src.parentId,
          rotation: src.rotation,
        });
        this.currentModel.groups.push(grp);
        this.selectedGroupId = grp.id;
        this.renderAll();
      }
    },
    deleteSelected() {
      if (this.selectedElement) {
        pushUndo();
        const idx = this.currentModel.elements.findIndex(
          (e) => e.id === this.selectedElementId,
        );
        if (idx >= 0) this.currentModel.elements.splice(idx, 1);
        this.selectedElementId = this.currentModel.elements[0]?.id ?? null;
        this.renderAll();
        deps.onChange();
      } else if (this.selectedGroup) {
        pushUndo();
        const targetId = this.selectedGroup.id;
        const toRemove = new Set<string>([targetId]);
        let changed = true;
        while (changed) {
          changed = false;
          for (const g of this.currentModel.groups) {
            if (g.parentId && toRemove.has(g.parentId) && !toRemove.has(g.id)) {
              toRemove.add(g.id);
              changed = true;
            }
          }
        }
        this.currentModel.groups = this.currentModel.groups.filter(
          (g) => !toRemove.has(g.id),
        );
        this.currentModel.elements = this.currentModel.elements.filter(
          (e) => !e.parentId || !toRemove.has(e.parentId),
        );
        this.selectedGroupId = null;
        this.selectedElementId = this.currentModel.elements[0]?.id ?? null;
        this.renderAll();
        deps.onChange();
      }
    },
    clearModel() {
      pushUndo();
      this.currentModel.elements = [];
      this.currentModel.groups = [];
      this.selectedElementId = null;
      this.selectedGroupId = null;
      this.renderAll();
      deps.onChange();
    },
    selectElement(id) {
      this.selectedElementId = id;
      this.selectedGroupId = null;
      this.renderAll();
    },
    selectGroup(id) {
      this.selectedGroupId = id;
      this.selectedElementId = null;
      this.renderAll();
    },
    renameSelected(name) {
      if (this.selectedElement) this.selectedElement.name = name;
      else if (this.selectedGroup) this.selectedGroup.name = name;
      renderOutliner();
      renderViewport();
    },
    toggleVisibility(kind, id) {
      if (kind === "element") {
        const el = this.currentModel.elements.find((e) => e.id === id);
        if (el) el.visible = !el.visible;
      } else {
        const g = this.currentModel.groups.find((gr) => gr.id === id);
        if (g) g.visible = !g.visible;
      }
      this.renderAll();
    },
    toggleLock(kind, id) {
      if (kind === "element") {
        const el = this.currentModel.elements.find((e) => e.id === id);
        if (el) el.locked = !el.locked;
      } else {
        const g = this.currentModel.groups.find((gr) => gr.id === id);
        if (g) g.locked = !g.locked;
      }
      renderOutliner();
    },
    toggleGroupExpanded(id) {
      const g = this.currentModel.groups.find((gr) => gr.id === id);
      if (g) g.expanded = !g.expanded;
      renderOutliner();
    },
    assignElementParent(elementId, parentId) {
      const el = this.currentModel.elements.find((e) => e.id === elementId);
      if (!el) return;
      pushUndo();
      el.parentId = parentId;
      this.renderAll();
    },
    setMode(mode) {
      this.mode = mode;
      if (mode === "paint" && this.tool !== "eyedropper") this.tool = "paint";
      if (mode === "edit" && this.tool === "paint") this.tool = "move";
      this.renderAll();
    },
    setTool(tool) {
      this.tool = tool;
      if (tool === "paint") this.mode = "paint";
      else if (tool === "move" || tool === "resize" || tool === "rotate") {
        this.mode = "edit";
      }
      this.renderAll();
    },
    setSnap(snap) {
      this.snap = snap;
      renderViewport();
    },
    setFrom(axis, value) {
      const el = this.selectedElement;
      if (!el || el.locked || Number.isNaN(value)) return;
      pushUndo();
      el.from[axis] = value;
      this.renderAll();
    },
    setTo(axis, value) {
      const el = this.selectedElement;
      if (!el || el.locked || Number.isNaN(value)) return;
      pushUndo();
      el.to[axis] = value;
      this.renderAll();
    },
    setSize(axis, value) {
      const el = this.selectedElement;
      if (!el || el.locked || Number.isNaN(value)) return;
      pushUndo();
      el.to[axis] = el.from[axis] + value;
      this.renderAll();
    },
    setOrigin(axis, value) {
      if (Number.isNaN(value)) return;
      if (this.selectedElement && !this.selectedElement.locked) {
        pushUndo();
        this.selectedElement.origin[axis] = value;
        this.renderAll();
      } else if (this.selectedGroup && !this.selectedGroup.locked) {
        pushUndo();
        this.selectedGroup.origin[axis] = value;
        this.renderAll();
      }
    },
    setRotation(axis, value) {
      if (Number.isNaN(value)) return;
      const clamped = Math.max(-180, Math.min(180, value));
      if (this.selectedElement && !this.selectedElement.locked) {
        pushUndo();
        this.selectedElement.rotation[axis] = clamped;
        this.renderAll();
      } else if (this.selectedGroup && !this.selectedGroup.locked) {
        pushUndo();
        this.selectedGroup.rotation[axis] = clamped;
        this.renderAll();
      }
    },
    nudgeRotation(axis, delta) {
      const target = this.selectedElement ?? this.selectedGroup;
      if (!target || target.locked) return;
      const next = delta === 0 ? 0 : target.rotation[axis] + delta;
      this.setRotation(axis, next);
    },
    setInflate(value) {
      const el = this.selectedElement;
      if (!el || el.locked || Number.isNaN(value)) return;
      pushUndo();
      el.inflate = Math.max(-8, Math.min(8, value));
      this.renderAll();
    },
    centerOrigin() {
      const el = this.selectedElement;
      if (!el || el.locked) return;
      pushUndo();
      el.origin = [
        (el.from[0] + el.to[0]) / 2,
        (el.from[1] + el.to[1]) / 2,
        (el.from[2] + el.to[2]) / 2,
      ];
      this.renderAll();
    },
    mirror(axis) {
      const el = this.selectedElement;
      if (!el || el.locked) return;
      pushUndo();
      const pivot = 16; // mirror across center plane x/y/z = 8
      const newFrom = pivot - el.to[axis];
      const newTo = pivot - el.from[axis];
      el.from[axis] = newFrom;
      el.to[axis] = newTo;
      el.origin[axis] = pivot - el.origin[axis];
      if (axis === 0) {
        el.rotation[1] = -el.rotation[1];
        el.rotation[2] = -el.rotation[2];
      } else if (axis === 1) {
        el.rotation[0] = -el.rotation[0];
        el.rotation[2] = -el.rotation[2];
      } else {
        el.rotation[0] = -el.rotation[0];
        el.rotation[1] = -el.rotation[1];
      }
      this.renderAll();
    },
    setUseTexture(enabled) {
      this.currentModel.useTexture = enabled;
      this.renderAll();
    },
    setElementColor(color) {
      const el = this.selectedElement;
      if (!el) return;
      pushUndo();
      el.color = color;
      for (const f of FACE_NAMES) el.faces[f].color = color;
      this.renderAll();
    },
    setFaceColor(face, color) {
      const el = this.selectedElement;
      if (!el) return;
      pushUndo();
      el.faces[face].color = color;
      if (face === "south") el.color = color;
      this.renderAll();
    },
    useActiveTexture() {
      const tex = deps.getActiveTexture();
      if (!tex) return;
      pushUndo();
      const model = this.currentModel;
      const res = model.resolution;
      const src = document.createElement("canvas");
      src.width = tex.width;
      src.height = tex.height;
      src.getContext("2d")!.putImageData(tex, 0, 0);
      const dst = document.createElement("canvas");
      dst.width = res;
      dst.height = res;
      const ctx = dst.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, 0, 0, res, res);
      model.textureData = ctx.getImageData(0, 0, res, res);
      model.useTexture = true;
      this.renderAll();
    },
    extrudeActiveTexture(thickness = 1.6) {
      const tex = deps.getActiveTexture();
      if (!tex) return;
      pushUndo();
      const extruded = extrudeImageDataToModel(
        tex,
        this.currentModel.name,
        this.currentModel.resolution,
        thickness,
      );
      this.currentModel.textureData = extruded.textureData;
      this.currentModel.useTexture = false;
      this.currentModel.groups = extruded.groups;
      this.currentModel.elements = extruded.elements;
      this.selectedElementId = extruded.elements[0]?.id ?? null;
      this.selectedGroupId = null;
      this.renderAll();
      deps.onChange();
    },
    paintUvAt(x, y) {
      const model = this.currentModel;
      const res = model.resolution;
      const [r, g, b] = parseHexBytes(this.paintColor);
      const size = Math.max(1, Math.min(16, this.paintSize));
      const startX = x - Math.floor(size / 2);
      const startY = y - Math.floor(size / 2);
      const data = model.textureData.data;
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const px = startX + dx;
          const py = startY + dy;
          if (px < 0 || py < 0 || px >= res || py >= res) continue;
          const idx = (py * res + px) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
      }
      if (!model.useTexture) model.useTexture = true;
      renderUvCanvas();
      renderViewport();
      renderInspector();
    },
    clearModelTexture() {
      pushUndo();
      this.currentModel.textureData = makeBlankTexture(
        this.currentModel.resolution,
        "#94a3b8",
      );
      this.renderAll();
    },
    undo() {
      const prev = undoStack.pop();
      if (!prev) return;
      redoStack.push(cloneModel(this.currentModel));
      models[this.currentModelIndex] = prev;
      if (
        this.selectedElementId &&
        !prev.elements.some((e) => e.id === this.selectedElementId)
      ) {
        this.selectedElementId = prev.elements[0]?.id ?? null;
      }
      if (
        this.selectedGroupId &&
        !prev.groups.some((g) => g.id === this.selectedGroupId)
      ) {
        this.selectedGroupId = null;
      }
      this.renderAll();
      deps.onChange();
    },
    redo() {
      const next = redoStack.pop();
      if (!next) return;
      undoStack.push(cloneModel(this.currentModel));
      models[this.currentModelIndex] = next;
      this.renderAll();
      deps.onChange();
    },
    setCameraPreset(preset) {
      const cfg = CAMERA_PRESETS[preset];
      cameraAzimuth = cfg.azimuth;
      cameraElevation = cfg.elevation;
      cameraDistance = cfg.distance;
      cameraLabel = cfg.label;
      renderViewport();
    },
    resetView() {
      cameraTarget = [8, 8, 8];
      cameraAzimuth = 0.42;
      cameraElevation = 0.22;
      cameraDistance = 26;
      cameraLabel = "Iso";
      renderViewport();
    },
    toggleGrid() {
      this.showGrid = !this.showGrid;
      this.renderAll();
    },
    toggleAxes() {
      this.showAxes = !this.showAxes;
      this.renderAll();
    },
    toggleWireframe() {
      this.showWireframe = !this.showWireframe;
      this.renderAll();
    },
    hasExportableModels() {
      return models.length > 0 && models.every((m) => m.elements.length > 0);
    },
    async createGlb(model) {
      // Scale from Blockbench units (16 units = 1 block) to meters (divide by 16), centered on X/Z = 8
      const scale = 1 / 16;
      const toWorldMeters = (p: Vec3): Vec3 => [
        (p[0] - 8) * scale,
        p[1] * scale,
        (p[2] - 8) * scale,
      ];

      interface PrimGeo {
        positions: number[];
        normals: number[];
        uvs: number[];
        indices: number[];
        min: Vec3;
        max: Vec3;
      }

      const geos = new Map<string, PrimGeo>();
      const ensureGeo = (key: string): PrimGeo => {
        let g = geos.get(key);
        if (!g) {
          g = {
            positions: [],
            normals: [],
            uvs: [],
            indices: [],
            min: [Infinity, Infinity, Infinity],
            max: [-Infinity, -Infinity, -Infinity],
          };
          geos.set(key, g);
        }
        return g;
      };

      for (const el of model.elements) {
        if (!el.visible || !isGroupVisible(model, el.parentId)) continue;
        const mat = getElementWorldMatrix(model, el);
        const { min, max } = cubeBoundsWithInflate(el);
        for (const faceName of FACE_NAMES) {
          const { corners, normal } = getFaceCorners(faceName, min, max);
          const fData = el.faces[faceName];
          const key = model.useTexture ? "__tex__" : fData.color.toLowerCase();
          const geo = ensureGeo(key);
          const first = geo.positions.length / 3;
          const wn = transformNormal(mat, normal);
          const uvPts = getFaceUvCoords(fData, model.resolution);
          for (let i = 0; i < 4; i++) {
            const wp = toWorldMeters(transformPoint(mat, corners[i]));
            geo.positions.push(wp[0], wp[1], wp[2]);
            geo.normals.push(wn[0], wn[1], wn[2]);
            geo.uvs.push(uvPts[i][0], uvPts[i][1]);
            for (let a = 0; a < 3; a++) {
              geo.min[a] = Math.min(geo.min[a], wp[a]);
              geo.max[a] = Math.max(geo.max[a], wp[a]);
            }
          }
          geo.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
        }
      }

      const bufferViews: {
        buffer: number;
        byteOffset: number;
        byteLength: number;
        target?: number;
      }[] = [];
      const accessors: Record<string, unknown>[] = [];
      const parts: Uint8Array[] = [];
      let byteOffset = 0;
      const addView = (bytes: Uint8Array, target?: number): number => {
        const pad = (4 - (byteOffset % 4)) % 4;
        if (pad) {
          parts.push(new Uint8Array(pad));
          byteOffset += pad;
        }
        const idx = bufferViews.length;
        const bv: {
          buffer: number;
          byteOffset: number;
          byteLength: number;
          target?: number;
        } = { buffer: 0, byteOffset, byteLength: bytes.byteLength };
        if (target !== undefined) bv.target = target;
        bufferViews.push(bv);
        parts.push(bytes);
        byteOffset += bytes.byteLength;
        return idx;
      };
      const addAcc = (
        bv: number,
        componentType: number,
        count: number,
        type: string,
        bounds?: { min: number[]; max: number[] },
      ) => {
        const acc: Record<string, unknown> = {
          bufferView: bv,
          componentType,
          count,
          type,
        };
        if (bounds) {
          acc.min = bounds.min;
          acc.max = bounds.max;
        }
        accessors.push(acc);
        return accessors.length - 1;
      };

      const materials: Record<string, unknown>[] = [];
      const primitives: Record<string, unknown>[] = [];
      const images: Record<string, unknown>[] = [];
      const textures: Record<string, unknown>[] = [];
      const samplers: Record<string, unknown>[] = [];

      if (model.useTexture) {
        const pngBlob = await imageDataToBlob(model.textureData);
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
        const imgView = addView(pngBytes);
        images.push({ bufferView: imgView, mimeType: "image/png" });
        samplers.push({ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 });
        textures.push({ sampler: 0, source: 0 });
      }

      for (const [key, geo] of geos) {
        if (geo.positions.length === 0) continue;
        const posView = addView(floatBytes(geo.positions), 34962);
        const normView = addView(floatBytes(geo.normals), 34962);
        const idxView = addView(uint32Bytes(geo.indices), 34963);
        const attrs: Record<string, number> = {
          POSITION: addAcc(posView, 5126, geo.positions.length / 3, "VEC3", {
            min: geo.min,
            max: geo.max,
          }),
          NORMAL: addAcc(normView, 5126, geo.normals.length / 3, "VEC3"),
        };
        const matIdx = materials.length;
        if (key === "__tex__") {
          const uvView = addView(floatBytes(geo.uvs), 34962);
          attrs.TEXCOORD_0 = addAcc(uvView, 5126, geo.uvs.length / 2, "VEC2");
          materials.push({
            pbrMetallicRoughness: {
              baseColorTexture: { index: 0 },
              metallicFactor: 0,
              roughnessFactor: 0.5,
            },
            alphaMode: "OPAQUE",
            alphaCutoff: 0.5,
          });
        } else {
          materials.push({
            pbrMetallicRoughness: {
              baseColorFactor: colorFactor(key),
              metallicFactor: 0,
              roughnessFactor: 0.5,
            },
            alphaMode: "OPAQUE",
            alphaCutoff: 0.5,
          });
        }
        primitives.push({
          attributes: attrs,
          indices: addAcc(idxView, 5125, geo.indices.length, "SCALAR"),
          material: matIdx,
          mode: 4,
        });
      }

      const binLen = byteOffset;
      const binPadded = (binLen + 3) & ~3;
      const binary = new Uint8Array(binPadded);
      let cursor = 0;
      for (const part of parts) {
        binary.set(part, cursor);
        cursor += part.byteLength;
      }

      const doc: Record<string, unknown> = {
        asset: { version: "2.0", generator: "BloxdMaker Blockbench Editor" },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: safeFilename(model.name, "model"), mesh: 0 }],
        meshes: [{ primitives }],
        materials,
        buffers: [{ byteLength: binLen }],
        bufferViews,
        accessors,
      };
      if (images.length) doc.images = images;
      if (textures.length) doc.textures = textures;
      if (samplers.length) doc.samplers = samplers;

      const jsonBytes = new TextEncoder().encode(JSON.stringify(doc));
      const jsonPadded = (jsonBytes.byteLength + 3) & ~3;
      const total = 12 + 8 + jsonPadded + 8 + binPadded;
      const glb = new Uint8Array(total);
      const dv = new DataView(glb.buffer);
      dv.setUint32(0, 0x46546c67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, total, true);
      dv.setUint32(12, jsonPadded, true);
      dv.setUint32(16, 0x4e4f534a, true);
      glb.set(jsonBytes, 20);
      glb.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonPadded);
      const binHeader = 20 + jsonPadded;
      dv.setUint32(binHeader, binPadded, true);
      dv.setUint32(binHeader + 4, 0x004e4942, true);
      glb.set(binary, binHeader + 8);
      return new Blob([glb], { type: "model/gltf-binary" });
    },
    async exportGlb() {
      const model = this.currentModel;
      if (!model.elements.length) return;
      const blob = await this.createGlb(model);
      triggerDownload(`${safeFilename(model.name, "model")}.glb`, blob);
    },
    exportBbmodel() {
      const model = this.currentModel;
      void (async () => {
        const pngBlob = await imageDataToBlob(model.textureData);
        const dataUrl = await blobToDataUrl(pngBlob);
        const buildOutliner = (parentId: string | null): unknown[] => {
          const out: unknown[] = [];
          for (const g of model.groups.filter((gr) => gr.parentId === parentId)) {
            out.push({
              name: g.name,
              origin: g.origin,
              rotation: g.rotation,
              uuid: g.id,
              isOpen: g.expanded,
              visibility: g.visible,
              locked: g.locked,
              children: buildOutliner(g.id),
            });
          }
          for (const el of model.elements.filter((e) => e.parentId === parentId)) {
            out.push(el.id);
          }
          return out;
        };
        const project = {
          meta: {
            format_version: "4.10",
            model_format: "bedrock",
            box_uv: false,
          },
          name: model.name,
          resolution: { width: model.resolution, height: model.resolution },
          elements: model.elements.map((el) => ({
            name: el.name,
            type: "cube",
            from: el.from,
            to: el.to,
            origin: el.origin,
            rotation: el.rotation,
            inflate: el.inflate,
            visibility: el.visible,
            locked: el.locked,
            color: 0,
            uuid: el.id,
            faces: {
              north: { uv: el.faces.north.uv, texture: 0 },
              east: { uv: el.faces.east.uv, texture: 0 },
              south: { uv: el.faces.south.uv, texture: 0 },
              west: { uv: el.faces.west.uv, texture: 0 },
              up: { uv: el.faces.up.uv, texture: 0 },
              down: { uv: el.faces.down.uv, texture: 0 },
            },
          })),
          outliner: buildOutliner(null),
          textures: [
            {
              name: `${safeFilename(model.name, "model")}.png`,
              id: "0",
              width: model.resolution,
              height: model.resolution,
              source: dataUrl,
            },
          ],
        };
        downloadText(
          `${safeFilename(model.name, "model")}.bbmodel`,
          JSON.stringify(project, null, 2),
          "application/json",
        );
      })();
    },
    exportBedrockGeo() {
      const model = this.currentModel;
      const toBedrock = (p: Vec3): Vec3 => [p[0] - 8, p[1], p[2] - 8];
      const bones: Record<string, unknown>[] = [];
      const addBone = (g: OutlinerGroup) => {
        const cubes = model.elements
          .filter((e) => e.parentId === g.id && e.visible)
          .map((el) => {
            const size: Vec3 = [
              el.to[0] - el.from[0],
              el.to[1] - el.from[1],
              el.to[2] - el.from[2],
            ];
            return {
              origin: toBedrock(el.from),
              size,
              inflate: el.inflate || undefined,
              pivot: toBedrock(el.origin),
              rotation:
                el.rotation[0] || el.rotation[1] || el.rotation[2]
                  ? el.rotation
                  : undefined,
            };
          });
        const bone: Record<string, unknown> = {
          name: g.name,
          pivot: toBedrock(g.origin),
          cubes,
        };
        if (g.parentId) {
          const parent = model.groups.find((p) => p.id === g.parentId);
          if (parent) bone.parent = parent.name;
        }
        if (g.rotation[0] || g.rotation[1] || g.rotation[2]) {
          bone.rotation = g.rotation;
        }
        bones.push(bone);
      };
      model.groups.forEach(addBone);
      const looseCubes = model.elements.filter((e) => !e.parentId && e.visible);
      if (looseCubes.length > 0) {
        bones.push({
          name: "root",
          pivot: [0, 0, 0],
          cubes: looseCubes.map((el) => ({
            origin: toBedrock(el.from),
            size: [
              el.to[0] - el.from[0],
              el.to[1] - el.from[1],
              el.to[2] - el.from[2],
            ],
            inflate: el.inflate || undefined,
            pivot: toBedrock(el.origin),
            rotation:
              el.rotation[0] || el.rotation[1] || el.rotation[2]
                ? el.rotation
                : undefined,
          })),
        });
      }
      const geo = {
        format_version: "1.12.0",
        "minecraft:geometry": [
          {
            description: {
              identifier: `geometry.${safeFilename(model.name, "model")}`,
              texture_width: model.resolution,
              texture_height: model.resolution,
            },
            bones,
          },
        ],
      };
      downloadText(
        `${safeFilename(model.name, "model")}.geo.json`,
        JSON.stringify(geo, null, 2),
        "application/json",
      );
    },
    importBbmodel(jsonText) {
      try {
        const data = JSON.parse(jsonText) as Record<string, unknown>;
        const resObj = data.resolution as { width?: number } | undefined;
        const resolution = Math.max(16, Math.min(256, resObj?.width ?? 64));
        const rawElements = Array.isArray(data.elements)
          ? (data.elements as Record<string, unknown>[])
          : [];
        const rawOutliner = Array.isArray(data.outliner) ? data.outliner : [];
        const groups: OutlinerGroup[] = [];
        const parentMap = new Map<string, string>();
        const parseOutliner = (nodes: unknown[], parentId: string | null) => {
          for (const node of nodes) {
            if (typeof node === "string") {
              if (parentId) parentMap.set(node, parentId);
            } else if (node && typeof node === "object") {
              const g = node as Record<string, unknown>;
              const id = typeof g.uuid === "string" ? g.uuid : makeId("group");
              const origin = Array.isArray(g.origin)
                ? (g.origin.slice(0, 3).map(Number) as Vec3)
                : ([8, 8, 8] as Vec3);
              const rotation = Array.isArray(g.rotation)
                ? (g.rotation.slice(0, 3).map(Number) as Vec3)
                : ([0, 0, 0] as Vec3);
              groups.push(
                makeGroup(String(g.name || "group"), origin, {
                  id,
                  parentId,
                  rotation,
                  visible: g.visibility !== false,
                  locked: g.locked === true,
                  expanded: g.isOpen !== false,
                }),
              );
              if (Array.isArray(g.children)) parseOutliner(g.children, id);
            }
          }
        };
        parseOutliner(rawOutliner, null);
        const elements: CubeElement[] = rawElements.map((raw, i) => {
          const id = typeof raw.uuid === "string" ? raw.uuid : makeId("cube");
          const from = Array.isArray(raw.from)
            ? (raw.from.slice(0, 3).map(Number) as Vec3)
            : ([4, 0, 4] as Vec3);
          const to = Array.isArray(raw.to)
            ? (raw.to.slice(0, 3).map(Number) as Vec3)
            : ([12, 8, 12] as Vec3);
          const origin = Array.isArray(raw.origin)
            ? (raw.origin.slice(0, 3).map(Number) as Vec3)
            : ([
                (from[0] + to[0]) / 2,
                (from[1] + to[1]) / 2,
                (from[2] + to[2]) / 2,
              ] as Vec3);
          const rotation = Array.isArray(raw.rotation)
            ? (raw.rotation.slice(0, 3).map(Number) as Vec3)
            : ([0, 0, 0] as Vec3);
          const swatch = SWATCH_COLORS[i % SWATCH_COLORS.length];
          const faces = defaultFaces(swatch, resolution);
          const rawFaces = raw.faces as Record<string, { uv?: number[] }> | undefined;
          if (rawFaces) {
            for (const f of FACE_NAMES) {
              const uv = rawFaces[f]?.uv;
              if (Array.isArray(uv) && uv.length >= 4) {
                faces[f].uv = [
                  Number(uv[0]),
                  Number(uv[1]),
                  Number(uv[2]),
                  Number(uv[3]),
                ];
              }
            }
          }
          return makeCube(String(raw.name || `cube_${i + 1}`), from, to, swatch, {
            id,
            parentId: parentMap.get(id) ?? null,
            origin,
            rotation,
            inflate: Number(raw.inflate) || 0,
            visible: raw.visibility !== false,
            locked: raw.locked === true,
            faces,
          });
        });

        pushUndo();
        const name =
          typeof data.name === "string" && data.name.trim()
            ? data.name.trim()
            : this.currentModel.name;
        this.currentModel.name = name;
        this.currentModel.resolution = resolution;
        this.currentModel.groups = groups;
        this.currentModel.elements = elements.length
          ? elements
          : [makeCube("cube", [4, 0, 4], [12, 8, 12], "#6366f1")];
        this.currentModel.useTexture = false;
        this.selectedElementId = this.currentModel.elements[0]?.id ?? null;
        this.selectedGroupId = null;

        // Load embedded texture if present
        const rawTextures = Array.isArray(data.textures)
          ? (data.textures as { source?: string }[])
          : [];
        const srcUrl = rawTextures[0]?.source;
        if (srcUrl && srcUrl.startsWith("data:image/")) {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = resolution;
            c.height = resolution;
            const ctx = c.getContext("2d")!;
            ctx.drawImage(img, 0, 0, resolution, resolution);
            this.currentModel.textureData = ctx.getImageData(
              0,
              0,
              resolution,
              resolution,
            );
            this.currentModel.useTexture = true;
            this.renderAll();
          };
          img.src = srcUrl;
        }
        this.renderAll();
        deps.onChange();
        statusBar.textContent = `Imported ${elements.length} cubes and ${groups.length} groups from .bbmodel`;
      } catch (error) {
        statusBar.textContent = `Import failed: ${error instanceof Error ? error.message : String(error)}`;
      }
    },
    async getExportModels() {
      const usedNames: string[] = [];
      const out: ModelExportFile[] = [];
      for (const m of models) {
        const fileName = deps.uniqueAssetName(m.name, usedNames, "model");
        usedNames.push(fileName);
        out.push({ name: fileName, blob: await this.createGlb(m) });
      }
      return out;
    },
    renderAll() {
      renderModelSelect();
      renderOutliner();
      renderInspector();
      renderUvCanvas();
      renderViewport();
    },
  };

  // --- Viewport Pointer Events ---
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const axisHit =
      e.button === 0 && !e.shiftKey ? hitTestGizmo(e.clientX, e.clientY) : null;
    if (axisHit !== null && lastGizmoCenter && lastGizmoAxisEnd) {
      const target = api.selectedElement ?? api.selectedGroup;
      if (target && !target.locked) {
        pushUndo();
        const o = projectToScreen(
          lastViewProjection,
          lastGizmoCenter,
          rect.width,
          rect.height,
        );
        const end = projectToScreen(
          lastViewProjection,
          lastGizmoAxisEnd[axisHit],
          rect.width,
          rect.height,
        );
        if (o && end) {
          const dx = end[0] - o[0];
          const dy = end[1] - o[1];
          const len = Math.hypot(dx, dy) || 1;
          activeGizmoDrag = {
            axis: axisHit,
            startPointerX: e.clientX,
            startPointerY: e.clientY,
            originScreen: [o[0], o[1]],
            axisDirScreen: [dx / len, dy / len],
            startFrom: api.selectedElement
              ? cloneVec3(api.selectedElement.from)
              : [0, 0, 0],
            startTo: api.selectedElement
              ? cloneVec3(api.selectedElement.to)
              : [0, 0, 0],
            startOrigin: cloneVec3(target.origin),
            startRot: cloneVec3(target.rotation),
            startAngle: Math.atan2(
              e.clientY - rect.top - o[1],
              e.clientX - rect.left - o[0],
            ),
          };
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // Paint directly on 3D face if in paint mode
    if (
      e.button === 0 &&
      !e.shiftKey &&
      (api.mode === "paint" || api.tool === "paint" || api.tool === "eyedropper")
    ) {
      const hit = pickElement(e.clientX, e.clientY);
      if (hit) {
        api.selectedElementId = hit.element.id;
        api.selectedGroupId = null;
        api.selectedFace = hit.face;
        if (api.tool === "eyedropper") {
          const model = api.currentModel;
          if (model.useTexture) {
            const idx = (hit.uv[1] * model.resolution + hit.uv[0]) * 4;
            const d = model.textureData.data;
            const hex = `#${[d[idx], d[idx + 1], d[idx + 2]]
              .map((v) => v.toString(16).padStart(2, "0"))
              .join("")}`;
            api.paintColor = hex;
            paintColorInput.value = hex;
          } else {
            api.paintColor = hit.element.faces[hit.face].color;
            paintColorInput.value = api.paintColor;
          }
          api.renderAll();
          return;
        }
        pushUndo();
        if (api.currentModel.useTexture) {
          api.paintUvAt(hit.uv[0], hit.uv[1]);
        } else {
          hit.element.faces[hit.face].color = api.paintColor;
          api.renderAll();
        }
        return;
      }
    }

    const panMode = e.button === 1 || e.button === 2 || e.shiftKey;
    activeOrbit = {
      mode: panMode ? "pan" : "orbit",
      x: e.clientX,
      y: e.clientY,
      azimuth: cameraAzimuth,
      elevation: cameraElevation,
      target: cloneVec3(cameraTarget),
      moved: false,
    };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (activeGizmoDrag) {
      const target = api.selectedElement ?? api.selectedGroup;
      if (!target) return;
      const d = activeGizmoDrag;
      const axis = d.axis;
      if (api.tool === "rotate") {
        const rect = canvas.getBoundingClientRect();
        const curAngle = Math.atan2(
          e.clientY - rect.top - d.originScreen[1],
          e.clientX - rect.left - d.originScreen[0],
        );
        const degDelta = ((curAngle - d.startAngle) * 180) / Math.PI;
        const rotStep = api.snap > 0 ? (api.snap === 1 ? 15 : 5) : 0;
        const val = roundTo(d.startRot[axis] + degDelta, rotStep);
        target.rotation[axis] = Math.max(-180, Math.min(180, val));
      } else {
        const movePx =
          (e.clientX - d.startPointerX) * d.axisDirScreen[0] +
          (e.clientY - d.startPointerY) * d.axisDirScreen[1];
        const units = movePx * (cameraDistance / 420);
        const snapped = roundTo(units, api.snap);
        if (api.selectedElement) {
          if (api.tool === "move") {
            api.selectedElement.from[axis] = d.startFrom[axis] + snapped;
            api.selectedElement.to[axis] = d.startTo[axis] + snapped;
            api.selectedElement.origin[axis] = d.startOrigin[axis] + snapped;
          } else if (api.tool === "resize") {
            api.selectedElement.to[axis] = Math.max(
              d.startFrom[axis] + (api.snap || 0.1),
              d.startTo[axis] + snapped,
            );
          }
        } else if (api.selectedGroup && api.tool === "move") {
          api.selectedGroup.origin[axis] = d.startOrigin[axis] + snapped;
        }
      }
      renderInspector();
      renderViewport();
      return;
    }

    if (activeOrbit) {
      const dx = e.clientX - activeOrbit.x;
      const dy = e.clientY - activeOrbit.y;
      if (Math.hypot(dx, dy) > 3) activeOrbit.moved = true;
      if (!activeOrbit.moved) return;
      if (activeOrbit.mode === "orbit") {
        cameraAzimuth = activeOrbit.azimuth - dx * 0.008;
        cameraElevation = Math.max(
          -1.52,
          Math.min(1.52, activeOrbit.elevation + dy * 0.008),
        );
        cameraLabel = "Free";
      } else {
        const { right, up } = getCameraVectors();
        const scale = cameraDistance * 0.0018;
        cameraTarget = [
          activeOrbit.target[0] - right[0] * dx * scale + up[0] * dy * scale,
          activeOrbit.target[1] - right[1] * dx * scale + up[1] * dy * scale,
          activeOrbit.target[2] - right[2] * dx * scale + up[2] * dy * scale,
        ];
      }
      renderViewport();
      return;
    }

    // Hover feedback
    const prevAxis = hoveredAxis;
    const prevEl = hoveredElementId;
    hoveredAxis = hitTestGizmo(e.clientX, e.clientY);
    if (hoveredAxis !== null) {
      hoveredElementId = null;
      canvas.style.cursor = api.tool === "rotate" ? "grab" : "move";
    } else {
      const hit = pickElement(e.clientX, e.clientY);
      hoveredElementId = hit?.element.id ?? null;
      canvas.style.cursor =
        api.mode === "paint" || api.tool === "paint"
          ? "crosshair"
          : hit
            ? "pointer"
            : "grab";
    }
    if (prevAxis !== hoveredAxis || prevEl !== hoveredElementId) {
      renderViewport();
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    if (activeGizmoDrag) {
      activeGizmoDrag = null;
      api.renderAll();
      return;
    }
    if (activeOrbit) {
      const wasClick = !activeOrbit.moved && activeOrbit.mode === "orbit";
      activeOrbit = null;
      if (wasClick) {
        const hit = pickElement(e.clientX, e.clientY);
        if (hit) {
          api.selectedElementId = hit.element.id;
          api.selectedGroupId = null;
          api.selectedFace = hit.face;
          api.renderAll();
        }
      }
    }
  });
  canvas.addEventListener("pointercancel", () => {
    activeGizmoDrag = null;
    activeOrbit = null;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      cameraDistance = Math.max(
        8,
        Math.min(120, cameraDistance * Math.exp(e.deltaY * 0.001)),
      );
      renderViewport();
    },
    { passive: false },
  );

  // --- UV Canvas Painting ---
  const paintUvEvent = (e: PointerEvent) => {
    const rect = uvCanvas.getBoundingClientRect();
    const x = Math.floor(
      ((e.clientX - rect.left) / rect.width) * api.currentModel.resolution,
    );
    const y = Math.floor(
      ((e.clientY - rect.top) / rect.height) * api.currentModel.resolution,
    );
    api.paintUvAt(x, y);
  };
  uvCanvas.addEventListener("pointerdown", (e) => {
    pushUndo();
    uvPainting = true;
    uvCanvas.setPointerCapture(e.pointerId);
    paintUvEvent(e);
  });
  uvCanvas.addEventListener("pointermove", (e) => {
    if (uvPainting) paintUvEvent(e);
  });
  uvCanvas.addEventListener("pointerup", () => {
    uvPainting = false;
  });
  uvCanvas.addEventListener("pointercancel", () => {
    uvPainting = false;
  });

  // --- Controls Binding ---
  modelSelect.addEventListener("change", () =>
    api.selectModel(Number(modelSelect.value)),
  );
  modelNameInput.addEventListener("input", () =>
    api.renameModel(modelNameInput.value),
  );
  document
    .querySelector("#addModel")!
    .addEventListener("click", () => api.addModel(false));
  document
    .querySelector("#duplicateModel")!
    .addEventListener("click", () => api.addModel(true));
  deleteModelBtn.addEventListener("click", () => api.deleteModel());
  document.querySelector("#loadModelTemplate")!.addEventListener("click", () => {
    api.loadTemplate(templateSelect.value as ModelTemplate);
  });
  document
    .querySelector("#extrudeTextureBtn")!
    .addEventListener("click", () => {
      api.extrudeActiveTexture(1.6);
    });
  modeButtons.forEach((btn) =>
    btn.addEventListener("click", () =>
      api.setMode(btn.dataset.modelMode as ModelMode),
    ),
  );
  toolButtons.forEach((btn) =>
    btn.addEventListener("click", () =>
      api.setTool(btn.dataset.modelTool as ModelTool),
    ),
  );
  snapSelect.addEventListener("change", () =>
    api.setSnap(Number(snapSelect.value)),
  );
  document.querySelector("#addCubeBtn")!.addEventListener("click", () => api.addCube());
  document.querySelector("#addGroupBtn")!.addEventListener("click", () => api.addGroup());
  document
    .querySelector("#duplicateElBtn")!
    .addEventListener("click", () => api.duplicateSelected());
  document
    .querySelector("#deleteElBtn")!
    .addEventListener("click", () => api.deleteSelected());
  document
    .querySelector("#clearModel")!
    .addEventListener("click", () => api.clearModel());
  undoBtn.addEventListener("click", () => api.undo());
  redoBtn.addEventListener("click", () => api.redo());
  gridBtn.addEventListener("click", () => api.toggleGrid());
  axesBtn.addEventListener("click", () => api.toggleAxes());
  wireBtn.addEventListener("click", () => api.toggleWireframe());
  document
    .querySelector("#resetModelView")!
    .addEventListener("click", () => api.resetView());
  document
    .querySelectorAll<HTMLButtonElement>("[data-cam-preset]")
    .forEach((btn) =>
      btn.addEventListener("click", () =>
        api.setCameraPreset(btn.dataset.camPreset as CameraPreset),
      ),
    );
  selectedNameInput.addEventListener("input", () =>
    api.renameSelected(selectedNameInput.value),
  );
  elParentSelect.addEventListener("change", () => {
    const val = elParentSelect.value || null;
    if (api.selectedElement) api.assignElementParent(api.selectedElement.id, val);
    else if (api.selectedGroup && val !== api.selectedGroup.id) {
      pushUndo();
      api.selectedGroup.parentId = val;
      api.renderAll();
    }
  });
  for (let i = 0 as Axis; i < 3; i = (i + 1) as Axis) {
    elFromInputs[i].addEventListener("change", () =>
      api.setFrom(i, Number(elFromInputs[i].value)),
    );
    elToInputs[i].addEventListener("change", () =>
      api.setTo(i, Number(elToInputs[i].value)),
    );
    elSizeInputs[i].addEventListener("change", () =>
      api.setSize(i, Number(elSizeInputs[i].value)),
    );
    elOriginInputs[i].addEventListener("change", () =>
      api.setOrigin(i, Number(elOriginInputs[i].value)),
    );
    elRotInputs[i].addEventListener("change", () =>
      api.setRotation(i, Number(elRotInputs[i].value)),
    );
  }
  elInflateInput.addEventListener("change", () =>
    api.setInflate(Number(elInflateInput.value)),
  );
  document
    .querySelector("#centerOriginBtn")!
    .addEventListener("click", () => api.centerOrigin());
  document.querySelector("#mirrorXBtn")!.addEventListener("click", () => api.mirror(0));
  document.querySelector("#mirrorYBtn")!.addEventListener("click", () => api.mirror(1));
  document.querySelector("#mirrorZBtn")!.addEventListener("click", () => api.mirror(2));
  document
    .querySelectorAll<HTMLButtonElement>("[data-rot-nudge]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.rotNudge);
        const axis = Number(btn.dataset.rotAxis) as Axis;
        api.nudgeRotation(axis, delta);
      }),
    );
  elColorInput.addEventListener("input", () =>
    api.setFaceColor(api.selectedFace, elColorInput.value),
  );
  document
    .querySelector("#applyColorAllFaces")!
    .addEventListener("click", () => api.setElementColor(elColorInput.value));
  useTexInput.addEventListener("change", () =>
    api.setUseTexture(useTexInput.checked),
  );
  paintColorInput.addEventListener("input", () => {
    api.paintColor = paintColorInput.value;
  });
  paintSizeInput.addEventListener("input", () => {
    api.paintSize = Number(paintSizeInput.value) || 1;
    paintSizeValue.textContent = paintSizeInput.value;
  });
  faceSelect.addEventListener("change", () => {
    api.selectedFace = faceSelect.value as FaceName;
    renderInspector();
    renderUvCanvas();
  });
  document
    .querySelector("#useTextureCanvasForModel")!
    .addEventListener("click", () => api.useActiveTexture());
  document
    .querySelector("#clearModelTexture")!
    .addEventListener("click", () => api.clearModelTexture());
  exportGlbBtn.addEventListener("click", () => void api.exportGlb());
  document
    .querySelector("#exportBbmodel")!
    .addEventListener("click", () => api.exportBbmodel());
  document
    .querySelector("#exportBedrockGeo")!
    .addEventListener("click", () => api.exportBedrockGeo());
  document
    .querySelector("#importBbmodelBtn")!
    .addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((txt) => api.importBbmodel(txt));
    importInput.value = "";
  });

  // Keyboard shortcuts (Blockbench-style)
  window.addEventListener("keydown", (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") {
      e.preventDefault();
      if (e.shiftKey) api.redo();
      else api.undo();
      return;
    }
    if (mod && key === "y") {
      e.preventDefault();
      api.redo();
      return;
    }
    if (mod && key === "d") {
      e.preventDefault();
      api.duplicateSelected();
      return;
    }
    if (key === "v") api.setTool("select");
    else if (key === "g") api.setTool("move");
    else if (key === "s") api.setTool("resize");
    else if (key === "r") api.setTool("rotate");
    else if (key === "p") api.setTool("paint");
    else if (key === "e") api.setTool("eyedropper");
    else if (key === "delete" || key === "backspace") api.deleteSelected();
  });

  window.addEventListener("resize", () => renderViewport());
  api.renderAll();
  return api;
}
