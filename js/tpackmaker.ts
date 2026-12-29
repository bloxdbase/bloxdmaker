import { safeFilename } from "./app.js";
import { createModelMaker, type ModelMakerApi } from "./modelmaker.js";
import { createSkyboxMaker, type SkyboxApi } from "./skyboxmaker.js";
import { initBmAi } from "./bmai.js";
import {
  BLOXD_TEXTURE_CATALOG,
  renderCatalogImageData,
  type CatalogTexture,
  type TextureCategory,
} from "./tpackcatalog.js";

interface TextureAsset {
  name: string;
  resolution: number;
  imageData: ImageData;
  category: TextureCategory | "custom";
  previewKind: "block" | "item";
  catalogId?: string;
  modified?: boolean;
}

export interface TPackApi {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  resolution: number;
  color: string;
  brushSize: number;
  tool: "brush" | "fill" | "eraser" | "eyedropper";
  setResolution(size: number): void;
  paint(event: PointerEvent): void;
  clearTexture(): void;
  undo(): void;
  redo(): void;
  exportTexture(): void;
  renderInfo(): void;
}

const SWATCHES = [
  "#000000", "#ffffff", "#e2e8f0", "#64748b",
  "#4ea843", "#69dfa3", "#3fefc9", "#25abc1",
  "#38bdf8", "#4f46e5", "#e62b2f", "#f97316",
  "#facc15", "#a16207", "#7c5a37", "#df5490",
];

const canvas = document.querySelector<HTMLCanvasElement>("#textureCanvas")!;
const context = canvas.getContext("2d", { willReadFrequently: true })!;
const gridOverlay =
  document.querySelector<HTMLCanvasElement>("#textureGridOverlay")!;
const gridCtx = gridOverlay.getContext("2d")!;
const livePreviewCanvas =
  document.querySelector<HTMLCanvasElement>("#textureLivePreview")!;
const livePreviewCtx = livePreviewCanvas.getContext("2d")!;
const resolutionInput =
  document.querySelector<HTMLSelectElement>("#textureResolution")!;
const colorInput = document.querySelector<HTMLInputElement>("#textureColor")!;
const brushInput = document.querySelector<HTMLInputElement>("#brushSize")!;
const brushSizeValue = document.querySelector<HTMLElement>("#brushSizeValue")!;
const toolInput = document.querySelector<HTMLSelectElement>("#toolMode")!;
const mirrorXInput = document.querySelector<HTMLInputElement>("#mirrorX")!;
const showGridInput = document.querySelector<HTMLInputElement>("#showGrid")!;
const nameInput = document.querySelector<HTMLInputElement>("#textureName")!;
const info = document.querySelector<HTMLElement>("#textureInfo")!;
const textureList = document.querySelector<HTMLElement>("#textureList")!;
const deleteTextureButton =
  document.querySelector<HTMLButtonElement>("#deleteTexture")!;
const catalogGrid = document.querySelector<HTMLElement>("#textureCatalog")!;
const searchInput =
  document.querySelector<HTMLInputElement>("#textureSearch")!;
const categoryButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>("[data-tex-category]"),
);
const swatchContainer = document.querySelector<HTMLElement>("#textureSwatches")!;
const importFileInput =
  document.querySelector<HTMLInputElement>("#importTextureFile")!;
const packAuthorInput =
  document.querySelector<HTMLInputElement>("#packAuthor")!;
const packVersionInput =
  document.querySelector<HTMLInputElement>("#packVersion")!;
const packDescInput =
  document.querySelector<HTMLInputElement>("#packDescription")!;
const customCssInput =
  document.querySelector<HTMLTextAreaElement>("#customCssEditor")!;
const modifiedCountBadge =
  document.querySelector<HTMLElement>("#modifiedCountBadge")!;

const textureAssets: TextureAsset[] = [];
let selectedTextureIndex = 0;
let activeCategory: "all" | TextureCategory | "custom" = "all";
const undoStack: ImageData[] = [];
const redoStack: ImageData[] = [];
let drawing = false;
let lastCell = "";

// Seed starter catalog asset (grass_top)
const starter = BLOXD_TEXTURE_CATALOG[0];
canvas.width = starter.defaultResolution;
canvas.height = starter.defaultResolution;
context.imageSmoothingEnabled = false;
const starterData = renderCatalogImageData(starter, starter.defaultResolution);
context.putImageData(starterData, 0, 0);
textureAssets.push({
  name: starter.name,
  resolution: starter.defaultResolution,
  imageData: starterData,
  category: starter.category,
  previewKind: starter.previewKind,
  catalogId: starter.id,
  modified: false,
});

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0");
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
    255,
  ];
}

function floodFill(startX: number, startY: number, fillColor: string): void {
  const w = canvas.width;
  const h = canvas.height;
  if (startX < 0 || startY < 0 || startX >= w || startY >= h) return;
  const img = context.getImageData(0, 0, w, h);
  const data = img.data;
  const idx = (startY * w + startX) * 4;
  const target: [number, number, number, number] = [
    data[idx],
    data[idx + 1],
    data[idx + 2],
    data[idx + 3],
  ];
  const rep = hexToRgba(fillColor);
  if (
    target[0] === rep[0] &&
    target[1] === rep[1] &&
    target[2] === rep[2] &&
    target[3] === rep[3]
  ) {
    return;
  }
  const stack: [number, number][] = [[startX, startY]];
  const match = (i: number): boolean =>
    data[i] === target[0] &&
    data[i + 1] === target[1] &&
    data[i + 2] === target[2] &&
    data[i + 3] === target[3];
  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = (y * w + x) * 4;
    if (!match(i)) continue;
    data[i] = rep[0];
    data[i + 1] = rep[1];
    data[i + 2] = rep[2];
    data[i + 3] = rep[3];
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  context.putImageData(img, 0, 0);
}

function drawGridOverlay(): void {
  const size = 256;
  if (gridOverlay.width !== size || gridOverlay.height !== size) {
    gridOverlay.width = size;
    gridOverlay.height = size;
  }
  gridCtx.clearRect(0, 0, size, size);
  if (!showGridInput.checked || canvas.width > 64) return;
  const step = size / canvas.width;
  gridCtx.strokeStyle = "#ffffff26";
  gridCtx.lineWidth = 1;
  gridCtx.beginPath();
  for (let i = 1; i < canvas.width; i++) {
    const pos = Math.round(i * step) + 0.5;
    gridCtx.moveTo(pos, 0);
    gridCtx.lineTo(pos, size);
    gridCtx.moveTo(0, pos);
    gridCtx.lineTo(size, pos);
  }
  gridCtx.stroke();
}

function renderLivePreview(): void {
  const w = livePreviewCanvas.width;
  const h = livePreviewCanvas.height;
  livePreviewCtx.clearRect(0, 0, w, h);
  livePreviewCtx.imageSmoothingEnabled = false;
  const active = textureAssets[selectedTextureIndex];
  const kind = active?.previewKind ?? "block";

  if (kind === "item") {
    const pad = 16;
    livePreviewCtx.drawImage(canvas, pad, pad, w - pad * 2, h - pad * 2);
    return;
  }

  // Crisp isometric 3D block preview using active texture
  const cx = w / 2;
  const cy = h / 2 + 4;
  const half = Math.min(w, h) * 0.34;
  const isoY = half * 0.52;

  const drawFace = (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    shade: number,
  ): void => {
    livePreviewCtx.save();
    livePreviewCtx.setTransform(a, b, c, d, e, f);
    livePreviewCtx.drawImage(canvas, 0, 0, 1, 1);
    if (shade > 0) {
      livePreviewCtx.fillStyle = `rgba(0,0,0,${shade})`;
      livePreviewCtx.fillRect(0, 0, 1, 1);
    }
    livePreviewCtx.restore();
  };

  // Top face
  drawFace(half, -isoY, -half, -isoY, cx, cy, 0);
  // Left face
  drawFace(half, isoY, 0, half * 1.05, cx - half, cy - isoY, 0.16);
  // Right face
  drawFace(half, -isoY, 0, half * 1.05, cx, cy, 0.34);
}

const api: TPackApi = {
  canvas,
  context,
  resolution: starter.defaultResolution,
  color: colorInput.value,
  brushSize: 1,
  tool: "brush",
  setResolution(size) {
    saveCurrentTexture();
    const tmp = document.createElement("canvas");
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    tmp.getContext("2d")!.drawImage(canvas, 0, 0);
    this.resolution = size;
    canvas.width = size;
    canvas.height = size;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, size, size);
    context.drawImage(tmp, 0, 0, size, size);
    undoStack.length = 0;
    redoStack.length = 0;
    saveCurrentTexture();
    drawGridOverlay();
    renderLivePreview();
    this.renderInfo();
    renderTextureList();
  },
  paint(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(
      ((event.clientX - rect.left) / rect.width) * canvas.width,
    );
    const y = Math.floor(
      ((event.clientY - rect.top) / rect.height) * canvas.height,
    );
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;

    if (this.tool === "eyedropper") {
      const px = context.getImageData(x, y, 1, 1).data;
      if (px[3] > 0) {
        const hex = rgbToHex(px[0], px[1], px[2]);
        this.color = hex;
        colorInput.value = hex;
      }
      return;
    }

    if (this.tool === "fill") {
      floodFill(x, y, this.color);
      markModified();
      renderLivePreview();
      return;
    }

    const cell = `${x}:${y}`;
    if (cell === lastCell) return;
    lastCell = cell;
    const size = this.brushSize;
    const left = x - Math.floor(size / 2);
    const top = y - Math.floor(size / 2);
    const drawAt = (lx: number): void => {
      if (this.tool === "eraser") {
        context.clearRect(lx, top, size, size);
      } else {
        context.fillStyle = this.color;
        context.fillRect(lx, top, size, size);
      }
    };
    drawAt(left);
    if (mirrorXInput.checked) {
      drawAt(canvas.width - left - size);
    }
    markModified();
    renderLivePreview();
  },
  clearTexture() {
    pushUndo();
    context.clearRect(0, 0, canvas.width, canvas.height);
    markModified();
    saveCurrentTexture();
    renderLivePreview();
  },
  undo() {
    const previous = undoStack.pop();
    if (previous) {
      redoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
      context.putImageData(previous, 0, 0);
      saveCurrentTexture();
      renderLivePreview();
    }
  },
  redo() {
    const next = redoStack.pop();
    if (next) {
      undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
      context.putImageData(next, 0, 0);
      saveCurrentTexture();
      renderLivePreview();
    }
  },
  exportTexture() {
    saveCurrentTexture();
    const link = document.createElement("a");
    link.download = `${safeFilename(nameInput.value, "texture")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  },
  renderInfo() {
    const active = textureAssets[selectedTextureIndex];
    const kindLabel = active?.previewKind === "item" ? "item sprite" : "block texture";
    info.textContent = `${canvas.width} × ${canvas.height} pixels · ${kindLabel}`;
  },
};

function pushUndo(): void {
  undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
  if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0;
}

function markModified(): void {
  const cur = textureAssets[selectedTextureIndex];
  if (cur && !cur.modified) {
    cur.modified = true;
    updateModifiedBadge();
    renderCatalog();
  }
}

function updateModifiedBadge(): void {
  const count = textureAssets.filter((t) => t.modified || t.category === "custom").length;
  modifiedCountBadge.textContent = `${textureAssets.length} in pack · ${count} edited`;
}

function uniqueAssetName(
  name: string,
  existingNames: string[],
  fallback: string,
): string {
  const baseName = safeFilename(name, fallback);
  const used = new Set(
    existingNames.map((value) => safeFilename(value, fallback).toLowerCase()),
  );
  let candidate = baseName;
  let suffix = 2;
  while (used.has(candidate.toLowerCase()))
    candidate = `${baseName}-${suffix++}`;
  return candidate;
}

function saveCurrentTexture(): void {
  const currentTexture = textureAssets[selectedTextureIndex];
  if (!currentTexture) return;
  currentTexture.name = nameInput.value;
  currentTexture.resolution = canvas.width;
  currentTexture.imageData = context.getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  );
}

function renderTextureList(): void {
  textureList.replaceChildren();
  textureAssets.forEach((texture, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `list-item${index === selectedTextureIndex ? " selected" : ""}`;
    const thumb = document.createElement("canvas");
    thumb.width = texture.resolution;
    thumb.height = texture.resolution;
    thumb.className = "tex-list-thumb";
    thumb.getContext("2d")!.putImageData(texture.imageData, 0, 0);
    const label = document.createElement("span");
    label.textContent = `${texture.name || "Untitled"} · ${texture.resolution}×${texture.resolution}`;
    button.append(thumb, label);
    button.addEventListener("click", () => selectTexture(index));
    textureList.append(button);
  });
  deleteTextureButton.disabled = textureAssets.length <= 1;
  updateModifiedBadge();
}

function loadTexture(index: number): void {
  const texture = textureAssets[index];
  selectedTextureIndex = index;
  canvas.width = texture.resolution;
  canvas.height = texture.resolution;
  context.imageSmoothingEnabled = false;
  context.putImageData(texture.imageData, 0, 0);
  nameInput.value = texture.name;
  resolutionInput.value = String(texture.resolution);
  api.resolution = texture.resolution;
  undoStack.length = 0;
  redoStack.length = 0;
  drawGridOverlay();
  renderLivePreview();
  api.renderInfo();
  renderTextureList();
  renderCatalog();
}

function selectTexture(index: number): void {
  if (
    index < 0 ||
    index >= textureAssets.length ||
    index === selectedTextureIndex
  )
    return;
  saveCurrentTexture();
  loadTexture(index);
}

function openCatalogEntry(entry: CatalogTexture): void {
  saveCurrentTexture();
  const existingIdx = textureAssets.findIndex((t) => t.catalogId === entry.id);
  if (existingIdx >= 0) {
    loadTexture(existingIdx);
    return;
  }
  const data = renderCatalogImageData(entry, entry.defaultResolution);
  textureAssets.push({
    name: entry.name,
    resolution: entry.defaultResolution,
    imageData: data,
    category: entry.category,
    previewKind: entry.previewKind,
    catalogId: entry.id,
    modified: false,
  });
  loadTexture(textureAssets.length - 1);
  updatePackExportState();
}

function renderCatalog(): void {
  const q = searchInput.value.trim().toLowerCase();
  catalogGrid.replaceChildren();

  const items: {
    id: string;
    name: string;
    category: TextureCategory | "custom";
    inPack: boolean;
    modified: boolean;
    selected: boolean;
    drawThumb(c: HTMLCanvasElement): void;
    onClick(): void;
  }[] = [];

  for (const entry of BLOXD_TEXTURE_CATALOG) {
    if (activeCategory !== "all" && activeCategory !== entry.category) continue;
    if (q && !entry.name.toLowerCase().includes(q)) continue;
    const packIdx = textureAssets.findIndex((t) => t.catalogId === entry.id);
    const packAsset = packIdx >= 0 ? textureAssets[packIdx] : null;
    items.push({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      inPack: packIdx >= 0,
      modified: Boolean(packAsset?.modified),
      selected: packIdx === selectedTextureIndex && packIdx >= 0,
      drawThumb(c) {
        const res = packAsset ? packAsset.resolution : entry.defaultResolution;
        c.width = res;
        c.height = res;
        const ctx = c.getContext("2d")!;
        ctx.imageSmoothingEnabled = false;
        if (packAsset) ctx.putImageData(packAsset.imageData, 0, 0);
        else entry.draw(ctx, res);
      },
      onClick() {
        openCatalogEntry(entry);
      },
    });
  }

  if (activeCategory === "all" || activeCategory === "custom") {
    textureAssets.forEach((asset, idx) => {
      if (asset.catalogId) return;
      if (q && !asset.name.toLowerCase().includes(q)) return;
      items.push({
        id: `custom-${idx}`,
        name: asset.name,
        category: "custom",
        inPack: true,
        modified: true,
        selected: idx === selectedTextureIndex,
        drawThumb(c) {
          c.width = asset.resolution;
          c.height = asset.resolution;
          c.getContext("2d")!.putImageData(asset.imageData, 0, 0);
        },
        onClick() {
          selectTexture(idx);
        },
      });
    });
  }

  for (const item of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `tex-card${item.selected ? " selected" : ""}${item.modified ? " modified" : ""}`;
    const thumb = document.createElement("canvas");
    thumb.className = "tex-card-thumb";
    item.drawThumb(thumb);
    const label = document.createElement("span");
    label.className = "tex-card-name";
    label.textContent = item.name;
    card.append(thumb, label);
    if (item.modified) {
      const badge = document.createElement("span");
      badge.className = "tex-card-dot";
      badge.title = "Edited in pack";
      card.append(badge);
    }
    card.addEventListener("click", item.onClick);
    catalogGrid.append(card);
  }
}

function renderSwatches(): void {
  swatchContainer.replaceChildren();
  for (const hex of SWATCHES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bb-swatch";
    btn.style.background = hex;
    btn.title = hex;
    btn.addEventListener("click", () => {
      api.color = hex;
      colorInput.value = hex;
      if (api.tool === "eraser") {
        api.tool = "brush";
        toolInput.value = "brush";
      }
    });
    swatchContainer.append(btn);
  }
}

function applyCanvasTransform(mode: "fliph" | "flipv" | "rot90" | "noise"): void {
  pushUndo();
  const w = canvas.width;
  const h = canvas.height;
  if (mode === "noise") {
    const img = context.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      const delta = Math.round((Math.random() - 0.5) * 24);
      d[i] = Math.max(0, Math.min(255, d[i] + delta));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + delta));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + delta));
    }
    context.putImageData(img, 0, 0);
  } else {
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    tmp.getContext("2d")!.drawImage(canvas, 0, 0);
    context.clearRect(0, 0, w, h);
    context.save();
    if (mode === "fliph") {
      context.translate(w, 0);
      context.scale(-1, 1);
    } else if (mode === "flipv") {
      context.translate(0, h);
      context.scale(1, -1);
    } else if (mode === "rot90") {
      context.translate(w / 2, h / 2);
      context.rotate(Math.PI / 2);
      context.translate(-w / 2, -h / 2);
    }
    context.drawImage(tmp, 0, 0);
    context.restore();
  }
  markModified();
  saveCurrentTexture();
  renderLivePreview();
}

function makeBlankTexture(name: string, resolution: number): TextureAsset {
  const imageData = context.createImageData(resolution, resolution);
  return {
    name,
    resolution,
    imageData,
    category: "custom",
    previewKind: "item",
    modified: true,
  };
}

function addTexture(duplicate: boolean): void {
  saveCurrentTexture();
  const currentTexture = textureAssets[selectedTextureIndex];
  const desiredName = duplicate
    ? `${currentTexture.name}-copy`
    : `texture-${textureAssets.length + 1}`;
  const name = uniqueAssetName(
    desiredName,
    textureAssets.map((texture) => texture.name),
    "texture",
  );
  const newTexture = makeBlankTexture(name, currentTexture.resolution);
  if (duplicate) {
    newTexture.imageData.data.set(currentTexture.imageData.data);
    newTexture.previewKind = currentTexture.previewKind;
  }
  textureAssets.push(newTexture);
  loadTexture(textureAssets.length - 1);
  updatePackExportState();
}

function deleteTexture(): void {
  if (textureAssets.length <= 1) return;
  saveCurrentTexture();
  textureAssets.splice(selectedTextureIndex, 1);
  selectedTextureIndex = Math.min(
    selectedTextureIndex,
    textureAssets.length - 1,
  );
  loadTexture(selectedTextureIndex);
  updatePackExportState();
}

// Init UI
renderSwatches();
resolutionInput.value = String(starter.defaultResolution);
drawGridOverlay();
renderLivePreview();
renderTextureList();
renderCatalog();
api.renderInfo();

canvas.addEventListener("pointerdown", (event) => {
  if (api.tool !== "eyedropper") pushUndo();
  drawing = true;
  lastCell = "";
  canvas.setPointerCapture(event.pointerId);
  api.paint(event);
});
canvas.addEventListener("pointermove", (event) => {
  if (drawing && api.tool !== "fill") api.paint(event);
});
canvas.addEventListener("pointerup", () => {
  drawing = false;
  lastCell = "";
  saveCurrentTexture();
  renderTextureList();
});
canvas.addEventListener("pointercancel", () => {
  drawing = false;
  lastCell = "";
  saveCurrentTexture();
});

resolutionInput.addEventListener("change", () =>
  api.setResolution(Number(resolutionInput.value)),
);
nameInput.addEventListener("input", () => {
  const currentTexture = textureAssets[selectedTextureIndex];
  if (currentTexture) currentTexture.name = nameInput.value;
  renderTextureList();
  renderCatalog();
});
colorInput.addEventListener("input", () => {
  api.color = colorInput.value;
});
brushInput.addEventListener("input", () => {
  api.brushSize = Number(brushInput.value);
  brushSizeValue.textContent = brushInput.value;
});
toolInput.addEventListener("change", () => {
  api.tool = toolInput.value as TPackApi["tool"];
});
showGridInput.addEventListener("change", drawGridOverlay);
searchInput.addEventListener("input", renderCatalog);
categoryButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    activeCategory = (btn.dataset.texCategory || "all") as typeof activeCategory;
    categoryButtons.forEach((b) => b.classList.toggle("active", b === btn));
    renderCatalog();
  });
});

document.querySelector("#clearTexture")!.addEventListener("click", () => api.clearTexture());
document.querySelector("#undoTexture")!.addEventListener("click", () => api.undo());
document.querySelector("#redoTexture")!.addEventListener("click", () => api.redo());
document.querySelector("#exportTexture")!.addEventListener("click", () => api.exportTexture());
document.querySelector("#addTexture")!.addEventListener("click", () => addTexture(false));
document.querySelector("#duplicateTexture")!.addEventListener("click", () => addTexture(true));
deleteTextureButton.addEventListener("click", deleteTexture);
document.querySelector("#flipTexH")!.addEventListener("click", () => applyCanvasTransform("fliph"));
document.querySelector("#flipTexV")!.addEventListener("click", () => applyCanvasTransform("flipv"));
document.querySelector("#rotTex90")!.addEventListener("click", () => applyCanvasTransform("rot90"));
document.querySelector("#noiseTex")!.addEventListener("click", () => applyCanvasTransform("noise"));
document.querySelector("#importTextureBtn")!.addEventListener("click", () => importFileInput.click());
importFileInput.addEventListener("change", () => {
  const file = importFileInput.files?.[0];
  if (!file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    pushUndo();
    const size = Math.min(256, Math.max(16, canvas.width));
    context.clearRect(0, 0, size, size);
    context.imageSmoothingEnabled = false;
    context.drawImage(img, 0, 0, size, size);
    const baseName = file.name.replace(/\.[^.]+$/, "");
    nameInput.value = safeFilename(baseName, "imported");
    markModified();
    saveCurrentTexture();
    renderTextureList();
    renderLivePreview();
    URL.revokeObjectURL(url);
  };
  img.src = url;
  importFileInput.value = "";
});

// Pack export & folder writing
interface PackWritable {
  write(data: Blob | Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface PackFileHandle {
  createWritable(): Promise<PackWritable>;
}
interface PackDirectoryHandle {
  name: string;
  getDirectoryHandle(name: string, options: { create: boolean }): Promise<PackDirectoryHandle>;
  getFileHandle(name: string, options: { create: boolean }): Promise<PackFileHandle>;
}
interface FolderPickerWindow extends Window {
  showDirectoryPicker?: (options: { mode: "readwrite" }) => Promise<PackDirectoryHandle>;
}

const packNameInput = document.querySelector<HTMLInputElement>("#packName")!;
const cssFileNameInput = document.querySelector<HTMLInputElement>("#cssFileName")!;
const packInfo = document.querySelector<HTMLElement>("#packInfo")!;
const exportPackButton = document.querySelector<HTMLButtonElement>("#exportPack")!;
const insertCssPresetBtn = document.querySelector<HTMLButtonElement>("#insertCssPreset")!;
const downloadAllTexturesBtn = document.querySelector<HTMLButtonElement>("#downloadAllTextures")!;

insertCssPresetBtn.addEventListener("click", () => {
  customCssInput.value = [
    "/* Bloxd.io UI & Hotbar customization */",
    ".HotBarItem {",
    "  border-radius: 6px;",
    "  border: 2px solid #69dfa3aa;",
    "  background: rgba(11, 16, 32, 0.72);",
    "}",
    ".CrossHair {",
    "  filter: drop-shadow(0 0 2px #3fefc9);",
    "}",
  ].join("\n");
});

let modelApi: ModelMakerApi | null = null;
let skyboxApi: SkyboxApi | null = null;

function isPackReady(): boolean {
  return textureAssets.length > 0 && Boolean(modelApi?.hasExportableModels());
}

function updatePackExportState(): void {
  exportPackButton.disabled = !isPackReady();
  const emptyModels = modelApi
    ? modelApi.models.filter((model) => model.elements.length === 0).length
    : 0;
  const modelCount = modelApi ? modelApi.models.length : 0;
  const skyboxCount = skyboxApi ? skyboxApi.skyboxes.length : 0;
  packInfo.textContent =
    emptyModels === 0
      ? `Ready to save ${textureAssets.length} texture${textureAssets.length === 1 ? "" : "s"}, ${modelCount} model${modelCount === 1 ? "" : "s"}, ${skyboxCount} skybox${skyboxCount === 1 ? "" : "es"}, CSS, and manifest.json.`
      : `Add at least one cube to each of the ${emptyModels} empty model${emptyModels === 1 ? "" : "s"} to save the pack.`;
}

async function writePackFile(
  directory: PackDirectoryHandle,
  fileName: string,
  contents: Blob | Uint8Array,
): Promise<void> {
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(contents);
    await writable.close();
  } catch (error) {
    await writable.abort();
    throw error;
  }
}

async function textureToBlob(texture: TextureAsset): Promise<Blob> {
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = texture.resolution;
  exportCanvas.height = texture.resolution;
  const exportContext = exportCanvas.getContext("2d");
  if (!exportContext) throw new Error("Could not create export canvas.");
  exportContext.putImageData(texture.imageData, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    exportCanvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error(`Could not encode ${texture.name} as PNG.`)),
      "image/png",
    );
  });
}

downloadAllTexturesBtn.addEventListener("click", () => {
  saveCurrentTexture();
  textureAssets.forEach((tex, i) => {
    window.setTimeout(() => {
      const c = document.createElement("canvas");
      c.width = tex.resolution;
      c.height = tex.resolution;
      c.getContext("2d")!.putImageData(tex.imageData, 0, 0);
      const a = document.createElement("a");
      a.download = `${safeFilename(tex.name, `texture-${i + 1}`)}.png`;
      a.href = c.toDataURL("image/png");
      a.click();
    }, i * 160);
  });
});

async function exportTexturePack(): Promise<void> {
  if (!isPackReady() || !modelApi || !skyboxApi) return;
  const pickerWindow = window as FolderPickerWindow;
  if (typeof pickerWindow.showDirectoryPicker !== "function") {
    packInfo.textContent =
      "Folder saving requires a browser with directory access (Chrome/Edge). Use 'Download all PNGs' above as a fallback.";
    return;
  }

  saveCurrentTexture();
  exportPackButton.disabled = true;
  packInfo.textContent = "Choose a parent folder for the texture pack.";
  try {
    const parentDirectory = await pickerWindow.showDirectoryPicker({ mode: "readwrite" });
    const packName = safeFilename(packNameInput.value, "texture-pack");
    const packDirectory = await parentDirectory.getDirectoryHandle(packName, { create: true });
    const textureDirectory = await packDirectory.getDirectoryHandle("textures", { create: true });
    const modelDirectory = await packDirectory.getDirectoryHandle("models", { create: true });
    const skyboxDirectory = await packDirectory.getDirectoryHandle("skyboxes", { create: true });
    const cssDirectory = await packDirectory.getDirectoryHandle("css", { create: true });

    const usedTextureNames: string[] = [];
    for (const texture of textureAssets) {
      const fileName = uniqueAssetName(texture.name, usedTextureNames, "texture");
      usedTextureNames.push(fileName);
      await writePackFile(textureDirectory, `${fileName}.png`, await textureToBlob(texture));
    }
    const modelFiles = await modelApi.getExportModels();
    for (const modelFile of modelFiles) {
      await writePackFile(modelDirectory, `${modelFile.name}.glb`, modelFile.blob);
    }
    const skyboxFolders = await skyboxApi.getExportFolders();
    for (const folder of skyboxFolders) {
      const targetDirectory = await skyboxDirectory.getDirectoryHandle(folder.folderName, {
        create: true,
      });
      for (const file of folder.files) {
        await writePackFile(targetDirectory, file.fileName, file.blob);
      }
    }
    await writePackFile(
      cssDirectory,
      `${safeFilename(cssFileNameInput.value, "styles")}.css`,
      new Blob([customCssInput.value], { type: "text/css" }),
    );
    const manifest = {
      name: packNameInput.value.trim() || "Bloxd Texture Pack",
      author: packAuthorInput.value.trim() || "Creator",
      version: packVersionInput.value.trim() || "1.0.0",
      description: packDescInput.value.trim() || "Custom Bloxd.io texture pack built with BloxdMaker.",
      textures: usedTextureNames.map((n) => `${n}.png`),
      models: modelFiles.map((m) => `${m.name}.glb`),
      skyboxes: skyboxFolders.map((s) => s.folderName),
    };
    await writePackFile(
      packDirectory,
      "manifest.json",
      new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }),
    );
    packInfo.textContent = `Saved ${textureAssets.length} textures, ${modelFiles.length} models, ${skyboxFolders.length} skyboxes, CSS, and manifest.json in ${packName}.`;
  } catch (error) {
    packInfo.textContent =
      error instanceof DOMException && error.name === "AbortError"
        ? "Folder selection cancelled."
        : `Folder save failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    exportPackButton.disabled = !isPackReady();
  }
}

exportPackButton.addEventListener("click", () => {
  void exportTexturePack();
});

modelApi = createModelMaker({
  uniqueAssetName,
  getActiveTexture() {
    saveCurrentTexture();
    const current = textureAssets[selectedTextureIndex];
    return current ? current.imageData : null;
  },
  onChange() {
    updatePackExportState();
  },
});

skyboxApi = createSkyboxMaker({
  uniqueAssetName,
  getActiveTexture() {
    saveCurrentTexture();
    const current = textureAssets[selectedTextureIndex];
    return current ? current.imageData : null;
  },
  onChange() {
    updatePackExportState();
  },
});

initBmAi({
  page: "texturepack",
  title: "BM AI — Texture Pack Helper",
  placeholder: "Ask BM AI to test your CSS or pack setup…",
  getCode: () => customCssInput.value,
  applyCode: (fixed) => {
    customCssInput.value = fixed;
  },
  getContext: () => {
    const active = textureAssets[selectedTextureIndex];
    return [
      `Pack name: ${packNameInput.value.trim() || "Bloxd Texture Pack"}`,
      `Active texture: ${active ? `${active.name} (${active.resolution}x${active.resolution})` : "none"}`,
      `Textures in pack: ${textureAssets.length}`,
      `CSS file: ${safeFilename(cssFileNameInput.value, "styles")}.css`,
    ].join("\n");
  },
});

updatePackExportState();
