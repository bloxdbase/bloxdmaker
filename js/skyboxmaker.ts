import { safeFilename } from "./app.js";

export type SkyboxFace = "px" | "nx" | "py" | "ny" | "pz" | "nz";
export type SkyboxTool = "brush" | "eraser" | "fill";
export type SkyboxPreset = "day" | "sunset" | "night" | "void" | "overcast";

export interface SkyboxFaceInfo {
  key: SkyboxFace;
  label: string;
  shortLabel: string;
  axisLabel: string;
}

export interface SkyboxPalette {
  zenith: string;
  horizon: string;
  ground: string;
  sunColor: string;
  stars: boolean;
  clouds: boolean;
}

export interface SkyboxAsset {
  name: string;
  resolution: number;
  faces: Record<SkyboxFace, ImageData>;
}

export interface SkyboxExportFolder {
  folderName: string;
  files: { fileName: string; blob: Blob }[];
}

export interface SkyboxMakerDeps {
  uniqueAssetName(
    name: string,
    existingNames: string[],
    fallback: string,
  ): string;
  getActiveTexture(): ImageData | null;
  onChange(): void;
}

export interface SkyboxApi {
  skyboxes: SkyboxAsset[];
  selectedSkyboxIndex: number;
  selectedFace: SkyboxFace;
  resolution: number;
  color: string;
  brushSize: number;
  tool: SkyboxTool;
  readonly currentSkybox: SkyboxAsset;
  selectSkybox(index: number): void;
  addSkybox(duplicate?: boolean): void;
  deleteSkybox(): void;
  renameSkybox(name: string): void;
  selectFace(face: SkyboxFace): void;
  setResolution(size: number): void;
  paint(event: PointerEvent): void;
  applyPreset(preset: SkyboxPreset): void;
  applyGradient(palette: SkyboxPalette): void;
  applyImageDataToFace(face: SkyboxFace, source: ImageData): void;
  clearFace(): void;
  undo(): void;
  resetPreview(): void;
  exportFacePng(): void;
  exportNetPng(): void;
  exportAllFaces(): Promise<void>;
  getExportFolders(): Promise<SkyboxExportFolder[]>;
  renderAll(): void;
}

export const SKYBOX_FACES: readonly SkyboxFaceInfo[] = [
  { key: "py", label: "Top (+Y)", shortLabel: "Top", axisLabel: "+Y" },
  { key: "ny", label: "Bottom (-Y)", shortLabel: "Bottom", axisLabel: "-Y" },
  { key: "pz", label: "Front (+Z)", shortLabel: "Front", axisLabel: "+Z" },
  { key: "nz", label: "Back (-Z)", shortLabel: "Back", axisLabel: "-Z" },
  { key: "nx", label: "Left (-X)", shortLabel: "Left", axisLabel: "-X" },
  { key: "px", label: "Right (+X)", shortLabel: "Right", axisLabel: "+X" },
] as const;

export const SKYBOX_PRESETS: Record<
  SkyboxPreset,
  SkyboxPalette & { sunDirection: [number, number, number]; sunSize: number }
> = {
  day: {
    zenith: "#1d4ed8",
    horizon: "#bae6fd",
    ground: "#3b526b",
    sunColor: "#fef08a",
    stars: false,
    clouds: true,
    sunDirection: [0.45, 0.62, 0.64],
    sunSize: 0.08,
  },
  sunset: {
    zenith: "#1e1b4b",
    horizon: "#fb923c",
    ground: "#2a1d36",
    sunColor: "#fde047",
    stars: true,
    clouds: true,
    sunDirection: [0.15, 0.16, 0.97],
    sunSize: 0.11,
  },
  night: {
    zenith: "#030712",
    horizon: "#1e293b",
    ground: "#090f1d",
    sunColor: "#e2e8f0",
    stars: true,
    clouds: false,
    sunDirection: [-0.42, 0.56, 0.71],
    sunSize: 0.065,
  },
  void: {
    zenith: "#090414",
    horizon: "#3b0764",
    ground: "#05020b",
    sunColor: "#d8b4fe",
    stars: true,
    clouds: false,
    sunDirection: [0, 0.85, 0.52],
    sunSize: 0.09,
  },
  overcast: {
    zenith: "#475569",
    horizon: "#cbd5e1",
    ground: "#334155",
    sunColor: "#f8fafc",
    stars: false,
    clouds: true,
    sunDirection: [0.3, 0.72, 0.62],
    sunSize: 0.05,
  },
};

type Rgb = [number, number, number];
type Vec3 = [number, number, number];

function parseHexColor(hex: string): Rgb {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#000000";
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * clamped,
    a[1] + (b[1] - a[1]) * clamped,
    a[2] + (b[2] - a[2]) * clamped,
  ];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function faceDirection(face: SkyboxFace, u: number, v: number): Vec3 {
  switch (face) {
    case "px":
      return normalize3([1, -v, -u]);
    case "nx":
      return normalize3([-1, -v, u]);
    case "py":
      return normalize3([u, 1, v]);
    case "ny":
      return normalize3([u, -1, -v]);
    case "pz":
      return normalize3([u, -v, 1]);
    case "nz":
      return normalize3([-u, -v, -1]);
  }
}

function hash3(x: number, y: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash3(ix, iy, 11);
  const b = hash3(ix + 1, iy, 11);
  const c = hash3(ix, iy + 1, 11);
  const d = hash3(ix + 1, iy + 1, 11);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

function generateFaceImageData(
  face: SkyboxFace,
  resolution: number,
  palette: SkyboxPalette,
  sunDirection: Vec3,
  sunSize: number,
): ImageData {
  const imageData = new ImageData(resolution, resolution);
  const data = imageData.data;
  const zenith = parseHexColor(palette.zenith);
  const horizon = parseHexColor(palette.horizon);
  const ground = parseHexColor(palette.ground);
  const sun = parseHexColor(palette.sunColor);
  const sunDir = normalize3(sunDirection);
  const cloudColor = mixRgb([255, 255, 255], horizon, 0.35);

  for (let py = 0; py < resolution; py++) {
    const v = ((py + 0.5) / resolution) * 2 - 1;
    for (let px = 0; px < resolution; px++) {
      const u = ((px + 0.5) / resolution) * 2 - 1;
      const dir = faceDirection(face, u, v);
      const dy = dir[1];

      let rgb: Rgb;
      if (dy >= 0) {
        const blend = Math.pow(Math.min(1, dy), 0.62);
        rgb = mixRgb(horizon, zenith, blend);
      } else {
        const blend = Math.pow(Math.min(1, -dy), 0.55);
        rgb = mixRgb(horizon, ground, blend);
      }

      if (palette.stars && dy > -0.05) {
        const cellX = Math.round(dir[0] * 48);
        const cellY = Math.round(dir[1] * 48);
        const cellZ = Math.round(dir[2] * 48);
        const starVal = hash3(cellX, cellY, cellZ);
        if (starVal > 0.986) {
          const visibility = Math.max(0, Math.min(1, (dy + 0.02) * 3));
          const brightness = 0.55 + ((starVal - 0.986) / 0.014) * 0.45;
          rgb = mixRgb(rgb, [248, 250, 255], visibility * brightness);
        }
      }

      const dot = dir[0] * sunDir[0] + dir[1] * sunDir[1] + dir[2] * sunDir[2];
      if (dot > 0) {
        const halo = Math.pow(dot, 22) * 0.45;
        rgb = mixRgb(rgb, sun, halo);
        const discEdge = Math.cos(sunSize);
        if (dot >= discEdge) {
          rgb = mixRgb(rgb, sun, 0.95);
        }
      }

      if (palette.clouds && dy > 0.06) {
        const scale = 1.65 / (dy + 0.35);
        const cx = dir[0] * scale + 3.7;
        const cz = dir[2] * scale - 2.1;
        const n =
          valueNoise2(cx * 0.9, cz * 0.9) * 0.65 +
          valueNoise2(cx * 2.1 + 13, cz * 2.1 - 7) * 0.35;
        if (n > 0.6) {
          const fade = Math.max(0, Math.min(1, (dy - 0.06) * 4));
          const density = Math.min(0.85, (n - 0.6) * 3.1) * fade;
          rgb = mixRgb(rgb, cloudColor, density);
        }
      }

      const idx = (py * resolution + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(rgb[0])));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(rgb[1])));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(rgb[2])));
      data[idx + 3] = 255;
    }
  }
  return imageData;
}

function imageDataToBlob(imageData: ImageData): Promise<Blob> {
  const temp = document.createElement("canvas");
  temp.width = imageData.width;
  temp.height = imageData.height;
  const ctx = temp.getContext("2d");
  if (!ctx) throw new Error("Could not create a canvas for skybox export.");
  ctx.putImageData(imageData, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    temp.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Could not encode skybox face as PNG.")),
      "image/png",
    );
  });
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  hexColor: string,
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const [fillR, fillG, fillB] = parseHexColor(hexColor);
  const startIdx = (startY * width + startX) * 4;
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];
  if (
    targetR === fillR &&
    targetG === fillG &&
    targetB === fillB &&
    targetA === 255
  ) {
    return;
  }

  const stack: number[] = [startX, startY];
  const visited = new Uint8Array(width * height);
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const flat = y * width + x;
    if (visited[flat]) continue;
    visited[flat] = 1;
    const idx = flat * 4;
    if (
      data[idx] !== targetR ||
      data[idx + 1] !== targetG ||
      data[idx + 2] !== targetB ||
      data[idx + 3] !== targetA
    ) {
      continue;
    }
    data[idx] = fillR;
    data[idx + 1] = fillG;
    data[idx + 2] = fillB;
    data[idx + 3] = 255;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  ctx.putImageData(image, 0, 0);
}

function cloneImageData(source: ImageData): ImageData {
  return new ImageData(
    new Uint8ClampedArray(source.data),
    source.width,
    source.height,
  );
}

function createSkyboxPreviewRenderer(
  canvas: HTMLCanvasElement,
  infoEl: HTMLElement,
): {
  render(skybox: SkyboxAsset, yaw: number, pitch: number, fov: number): void;
} {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) {
    return {
      render() {
        infoEl.textContent =
          "3D skybox preview requires WebGL. Face painting and PNG export still work.";
      },
    };
  }

  const vertexShader = gl.createShader(gl.VERTEX_SHADER);
  const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vertexShader || !fragmentShader) {
    return { render() {} };
  }
  gl.shaderSource(
    vertexShader,
    `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `,
  );
  gl.shaderSource(
    fragmentShader,
    `
      precision mediump float;
      varying vec2 vUv;
      uniform samplerCube uCubeMap;
      uniform float uYaw;
      uniform float uPitch;
      uniform float uTanHalfFov;
      uniform float uAspect;
      void main() {
        vec3 dir = normalize(vec3(vUv.x * uAspect * uTanHalfFov, vUv.y * uTanHalfFov, 1.0));
        float cp = cos(uPitch);
        float sp = sin(uPitch);
        dir = vec3(dir.x, dir.y * cp + dir.z * sp, -dir.y * sp + dir.z * cp);
        float cy = cos(uYaw);
        float sy = sin(uYaw);
        dir = vec3(dir.x * cy + dir.z * sy, dir.y, -dir.x * sy + dir.z * cy);
        gl_FragColor = textureCube(uCubeMap, dir);
      }
    `,
  );
  gl.compileShader(vertexShader);
  gl.compileShader(fragmentShader);
  const program = gl.createProgram();
  if (!program) return { render() {} };
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const cubeTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTexture);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const faceTargets: Record<SkyboxFace, number> = {
    px: gl.TEXTURE_CUBE_MAP_POSITIVE_X,
    nx: gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
    py: gl.TEXTURE_CUBE_MAP_POSITIVE_Y,
    ny: gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
    pz: gl.TEXTURE_CUBE_MAP_POSITIVE_Z,
    nz: gl.TEXTURE_CUBE_MAP_NEGATIVE_Z,
  };

  const posLoc = gl.getAttribLocation(program, "aPos");
  const cubeLoc = gl.getUniformLocation(program, "uCubeMap");
  const yawLoc = gl.getUniformLocation(program, "uYaw");
  const pitchLoc = gl.getUniformLocation(program, "uPitch");
  const fovLoc = gl.getUniformLocation(program, "uTanHalfFov");
  const aspectLoc = gl.getUniformLocation(program, "uAspect");
  const scratchCanvas = document.createElement("canvas");
  const scratchCtx = scratchCanvas.getContext("2d")!;

  return {
    render(skybox, yaw, pitch, fov) {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
      const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      if (
        scratchCanvas.width !== skybox.resolution ||
        scratchCanvas.height !== skybox.resolution
      ) {
        scratchCanvas.width = skybox.resolution;
        scratchCanvas.height = skybox.resolution;
      }

      gl.viewport(0, 0, width, height);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      for (const face of SKYBOX_FACES) {
        scratchCtx.putImageData(skybox.faces[face.key], 0, 0);
        gl.texImage2D(
          faceTargets[face.key],
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          scratchCanvas,
        );
      }

      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTexture);
      gl.uniform1i(cubeLoc, 0);
      gl.uniform1f(yawLoc, yaw);
      gl.uniform1f(pitchLoc, pitch);
      gl.uniform1f(fovLoc, Math.tan((fov * Math.PI) / 360));
      gl.uniform1f(aspectLoc, width / height);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
}

function makePresetFaces(
  resolution: number,
  preset: SkyboxPreset,
): Record<SkyboxFace, ImageData> {
  const cfg = SKYBOX_PRESETS[preset];
  return makeGradientFaces(resolution, cfg, cfg.sunDirection, cfg.sunSize);
}

function makeGradientFaces(
  resolution: number,
  palette: SkyboxPalette,
  sunDirection: Vec3 = [0.35, 0.55, 0.75],
  sunSize = 0.08,
): Record<SkyboxFace, ImageData> {
  return {
    px: generateFaceImageData("px", resolution, palette, sunDirection, sunSize),
    nx: generateFaceImageData("nx", resolution, palette, sunDirection, sunSize),
    py: generateFaceImageData("py", resolution, palette, sunDirection, sunSize),
    ny: generateFaceImageData("ny", resolution, palette, sunDirection, sunSize),
    pz: generateFaceImageData("pz", resolution, palette, sunDirection, sunSize),
    nz: generateFaceImageData("nz", resolution, palette, sunDirection, sunSize),
  };
}

function scaleImageData(source: ImageData, resolution: number): ImageData {
  if (source.width === resolution && source.height === resolution) {
    return cloneImageData(source);
  }
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = source.width;
  srcCanvas.height = source.height;
  srcCanvas.getContext("2d")!.putImageData(source, 0, 0);

  const dstCanvas = document.createElement("canvas");
  dstCanvas.width = resolution;
  dstCanvas.height = resolution;
  const dstCtx = dstCanvas.getContext("2d")!;
  dstCtx.imageSmoothingEnabled = false;
  dstCtx.drawImage(srcCanvas, 0, 0, resolution, resolution);
  return dstCtx.getImageData(0, 0, resolution, resolution);
}

export function createSkyboxMaker(deps: SkyboxMakerDeps): SkyboxApi {
  const previewCanvas = document.querySelector<HTMLCanvasElement>(
    "#skyboxPreviewCanvas",
  )!;
  const faceCanvas =
    document.querySelector<HTMLCanvasElement>("#skyboxFaceCanvas")!;
  const faceCtx = faceCanvas.getContext("2d", { willReadFrequently: true })!;
  const skyboxList = document.querySelector<HTMLElement>("#skyboxList")!;
  const skyboxNameInput =
    document.querySelector<HTMLInputElement>("#skyboxName")!;
  const skyboxResolutionInput =
    document.querySelector<HTMLSelectElement>("#skyboxResolution")!;
  const skyboxFaceSelect =
    document.querySelector<HTMLSelectElement>("#skyboxFace")!;
  const skyboxColorInput =
    document.querySelector<HTMLInputElement>("#skyboxColor")!;
  const skyboxBrushSizeInput =
    document.querySelector<HTMLInputElement>("#skyboxBrushSize")!;
  const skyboxBrushSizeValue = document.querySelector<HTMLElement>(
    "#skyboxBrushSizeValue",
  )!;
  const skyboxToolInput =
    document.querySelector<HTMLSelectElement>("#skyboxTool")!;
  const skyboxPresetInput =
    document.querySelector<HTMLSelectElement>("#skyboxPreset")!;
  const skyboxZenithInput =
    document.querySelector<HTMLInputElement>("#skyboxZenith")!;
  const skyboxHorizonInput =
    document.querySelector<HTMLInputElement>("#skyboxHorizon")!;
  const skyboxGroundInput =
    document.querySelector<HTMLInputElement>("#skyboxGround")!;
  const skyboxSunInput =
    document.querySelector<HTMLInputElement>("#skyboxSun")!;
  const skyboxStarsInput =
    document.querySelector<HTMLInputElement>("#skyboxStars")!;
  const skyboxCloudsInput =
    document.querySelector<HTMLInputElement>("#skyboxClouds")!;
  const skyboxInfo = document.querySelector<HTMLElement>("#skyboxInfo")!;
  const deleteSkyboxButton =
    document.querySelector<HTMLButtonElement>("#deleteSkybox")!;
  const netButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-skybox-face]"),
  );

  const previewRenderer = createSkyboxPreviewRenderer(
    previewCanvas,
    skyboxInfo,
  );
  const initialResolution = Number(skyboxResolutionInput.value) || 64;
  const skyboxes: SkyboxAsset[] = [
    {
      name: skyboxNameInput.value || "day-sky",
      resolution: initialResolution,
      faces: makePresetFaces(initialResolution, "day"),
    },
  ];
  const undoStack: { face: SkyboxFace; data: ImageData }[] = [];
  let previewYaw = 0;
  let previewPitch = 0.22;
  let previewFov = 78;
  let orbitStart: {
    x: number;
    y: number;
    yaw: number;
    pitch: number;
  } | null = null;
  let painting = false;
  let lastPaintedCell = "";

  function syncPaletteInputs(preset: SkyboxPreset): void {
    const cfg = SKYBOX_PRESETS[preset];
    skyboxZenithInput.value = cfg.zenith;
    skyboxHorizonInput.value = cfg.horizon;
    skyboxGroundInput.value = cfg.ground;
    skyboxSunInput.value = cfg.sunColor;
    skyboxStarsInput.checked = cfg.stars;
    skyboxCloudsInput.checked = cfg.clouds;
  }

  function currentPaletteFromInputs(): SkyboxPalette {
    return {
      zenith: skyboxZenithInput.value,
      horizon: skyboxHorizonInput.value,
      ground: skyboxGroundInput.value,
      sunColor: skyboxSunInput.value,
      stars: skyboxStarsInput.checked,
      clouds: skyboxCloudsInput.checked,
    };
  }

  function saveCurrentFace(): void {
    const active = api.currentSkybox;
    active.faces[api.selectedFace] = faceCtx.getImageData(
      0,
      0,
      faceCanvas.width,
      faceCanvas.height,
    );
  }

  function renderNet(): void {
    const active = api.currentSkybox;
    for (const button of netButtons) {
      const faceKey = button.dataset.skyboxFace as SkyboxFace;
      button.classList.toggle("selected", faceKey === api.selectedFace);
      const mini = button.querySelector("canvas");
      if (!mini) continue;
      if (mini.width !== active.resolution || mini.height !== active.resolution) {
        mini.width = active.resolution;
        mini.height = active.resolution;
      }
      const miniCtx = mini.getContext("2d");
      miniCtx?.putImageData(active.faces[faceKey], 0, 0);
    }
  }

  function renderList(): void {
    skyboxList.replaceChildren();
    skyboxes.forEach((skybox, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `list-item${index === api.selectedSkyboxIndex ? " selected" : ""}`;
      button.textContent = `${skybox.name || "Untitled skybox"} · ${skybox.resolution} × ${skybox.resolution}`;
      button.addEventListener("click", () => api.selectSkybox(index));
      skyboxList.append(button);
    });
    deleteSkyboxButton.disabled = skyboxes.length <= 1;
  }

  function renderFaceCanvas(): void {
    const active = api.currentSkybox;
    if (
      faceCanvas.width !== active.resolution ||
      faceCanvas.height !== active.resolution
    ) {
      faceCanvas.width = active.resolution;
      faceCanvas.height = active.resolution;
    }
    faceCtx.imageSmoothingEnabled = false;
    faceCtx.putImageData(active.faces[api.selectedFace], 0, 0);
  }

  function renderInfo(): void {
    const active = api.currentSkybox;
    const faceMeta = SKYBOX_FACES.find((f) => f.key === api.selectedFace)!;
    skyboxInfo.textContent = `${active.name || "Untitled skybox"} · ${faceMeta.label} · ${active.resolution} × ${active.resolution} px per face · 6 faces`;
  }

  const api: SkyboxApi = {
    skyboxes,
    selectedSkyboxIndex: 0,
    selectedFace: "pz",
    resolution: initialResolution,
    color: skyboxColorInput.value,
    brushSize: Number(skyboxBrushSizeInput.value) || 2,
    tool: skyboxToolInput.value as SkyboxTool,
    get currentSkybox() {
      return skyboxes[this.selectedSkyboxIndex];
    },
    selectSkybox(index) {
      if (index < 0 || index >= skyboxes.length) return;
      saveCurrentFace();
      this.selectedSkyboxIndex = index;
      const active = this.currentSkybox;
      this.resolution = active.resolution;
      skyboxNameInput.value = active.name;
      skyboxResolutionInput.value = String(active.resolution);
      undoStack.length = 0;
      this.renderAll();
    },
    addSkybox(duplicate = false) {
      saveCurrentFace();
      const source = this.currentSkybox;
      const desiredName = duplicate
        ? `${source.name}-copy`
        : `skybox-${skyboxes.length + 1}`;
      const name = deps.uniqueAssetName(
        desiredName,
        skyboxes.map((s) => s.name),
        "skybox",
      );
      const faces: Record<SkyboxFace, ImageData> = duplicate
        ? {
            px: cloneImageData(source.faces.px),
            nx: cloneImageData(source.faces.nx),
            py: cloneImageData(source.faces.py),
            ny: cloneImageData(source.faces.ny),
            pz: cloneImageData(source.faces.pz),
            nz: cloneImageData(source.faces.nz),
          }
        : makePresetFaces(
            source.resolution,
            (skyboxPresetInput.value as SkyboxPreset) || "day",
          );
      skyboxes.push({ name, resolution: source.resolution, faces });
      this.selectedSkyboxIndex = skyboxes.length - 1;
      skyboxNameInput.value = name;
      undoStack.length = 0;
      this.renderAll();
      deps.onChange();
    },
    deleteSkybox() {
      if (skyboxes.length <= 1) return;
      skyboxes.splice(this.selectedSkyboxIndex, 1);
      this.selectedSkyboxIndex = Math.min(
        this.selectedSkyboxIndex,
        skyboxes.length - 1,
      );
      const active = this.currentSkybox;
      this.resolution = active.resolution;
      skyboxNameInput.value = active.name;
      skyboxResolutionInput.value = String(active.resolution);
      undoStack.length = 0;
      this.renderAll();
      deps.onChange();
    },
    renameSkybox(name) {
      this.currentSkybox.name = name;
      renderList();
      renderInfo();
    },
    selectFace(face) {
      if (face === this.selectedFace) return;
      saveCurrentFace();
      this.selectedFace = face;
      skyboxFaceSelect.value = face;
      this.renderAll();
    },
    setResolution(size) {
      saveCurrentFace();
      const active = this.currentSkybox;
      const nextFaces = {} as Record<SkyboxFace, ImageData>;
      for (const face of SKYBOX_FACES) {
        nextFaces[face.key] = scaleImageData(active.faces[face.key], size);
      }
      active.resolution = size;
      active.faces = nextFaces;
      this.resolution = size;
      undoStack.length = 0;
      this.renderAll();
      deps.onChange();
    },
    paint(event) {
      const rect = faceCanvas.getBoundingClientRect();
      const x = Math.floor(
        ((event.clientX - rect.left) / rect.width) * faceCanvas.width,
      );
      const y = Math.floor(
        ((event.clientY - rect.top) / rect.height) * faceCanvas.height,
      );
      if (this.tool === "fill") {
        floodFillCanvas(faceCtx, x, y, this.color);
        saveCurrentFace();
        renderNet();
        previewRenderer.render(
          this.currentSkybox,
          previewYaw,
          previewPitch,
          previewFov,
        );
        return;
      }
      const cell = `${x}:${y}`;
      if (cell === lastPaintedCell) return;
      lastPaintedCell = cell;
      const size = this.brushSize;
      const left = x - Math.floor(size / 2);
      const top = y - Math.floor(size / 2);
      if (this.tool === "eraser") {
        faceCtx.clearRect(left, top, size, size);
      } else {
        faceCtx.fillStyle = this.color;
        faceCtx.fillRect(left, top, size, size);
      }
      saveCurrentFace();
      renderNet();
      previewRenderer.render(
        this.currentSkybox,
        previewYaw,
        previewPitch,
        previewFov,
      );
    },
    applyPreset(preset) {
      syncPaletteInputs(preset);
      const cfg = SKYBOX_PRESETS[preset];
      this.currentSkybox.faces = makePresetFaces(this.resolution, preset);
      undoStack.length = 0;
      this.renderAll();
      skyboxInfo.textContent = `Applied ${preset} preset (${cfg.stars ? "stars" : "no stars"}${cfg.clouds ? ", clouds" : ""}) to all 6 faces.`;
    },
    applyGradient(palette) {
      const presetKey = (skyboxPresetInput.value as SkyboxPreset) || "day";
      const presetCfg = SKYBOX_PRESETS[presetKey];
      this.currentSkybox.faces = makeGradientFaces(
        this.resolution,
        palette,
        presetCfg.sunDirection,
        presetCfg.sunSize,
      );
      undoStack.length = 0;
      this.renderAll();
    },
    applyImageDataToFace(face, source) {
      undoStack.push({
        face,
        data: cloneImageData(this.currentSkybox.faces[face]),
      });
      this.currentSkybox.faces[face] = scaleImageData(source, this.resolution);
      this.renderAll();
    },
    clearFace() {
      undoStack.push({
        face: this.selectedFace,
        data: cloneImageData(this.currentSkybox.faces[this.selectedFace]),
      });
      faceCtx.clearRect(0, 0, faceCanvas.width, faceCanvas.height);
      saveCurrentFace();
      this.renderAll();
    },
    undo() {
      const previous = undoStack.pop();
      if (!previous) return;
      this.currentSkybox.faces[previous.face] = previous.data;
      if (previous.face === this.selectedFace) {
        faceCtx.putImageData(previous.data, 0, 0);
      }
      this.renderAll();
    },
    resetPreview() {
      previewYaw = 0;
      previewPitch = 0.22;
      previewFov = 78;
      previewRenderer.render(
        this.currentSkybox,
        previewYaw,
        previewPitch,
        previewFov,
      );
    },
    exportFacePng() {
      saveCurrentFace();
      const base = safeFilename(this.currentSkybox.name, "skybox");
      faceCanvas.toBlob((blob) => {
        if (!blob) return;
        triggerBlobDownload(`${base}-${this.selectedFace}.png`, blob);
      }, "image/png");
    },
    exportNetPng() {
      saveCurrentFace();
      const active = this.currentSkybox;
      const size = active.resolution;
      const netCanvas = document.createElement("canvas");
      netCanvas.width = size * 4;
      netCanvas.height = size * 3;
      const netCtx = netCanvas.getContext("2d");
      if (!netCtx) return;
      const layout: [SkyboxFace, number, number][] = [
        ["py", 1, 0],
        ["nx", 0, 1],
        ["pz", 1, 1],
        ["px", 2, 1],
        ["nz", 3, 1],
        ["ny", 1, 2],
      ];
      for (const [face, col, row] of layout) {
        netCtx.putImageData(active.faces[face], col * size, row * size);
      }
      const base = safeFilename(active.name, "skybox");
      netCanvas.toBlob((blob) => {
        if (!blob) return;
        triggerBlobDownload(`${base}-net.png`, blob);
      }, "image/png");
    },
    async exportAllFaces() {
      saveCurrentFace();
      const active = this.currentSkybox;
      const base = safeFilename(active.name, "skybox");
      for (const face of SKYBOX_FACES) {
        const blob = await imageDataToBlob(active.faces[face.key]);
        triggerBlobDownload(`${base}-${face.key}.png`, blob);
      }
      skyboxInfo.textContent = `Downloaded all 6 faces for ${base}.`;
    },
    async getExportFolders() {
      saveCurrentFace();
      const usedFolders: string[] = [];
      const folders: SkyboxExportFolder[] = [];
      for (const skybox of skyboxes) {
        const folderName = deps.uniqueAssetName(
          skybox.name,
          usedFolders,
          "skybox",
        );
        usedFolders.push(folderName);
        const files: { fileName: string; blob: Blob }[] = [];
        for (const face of SKYBOX_FACES) {
          files.push({
            fileName: `${face.key}.png`,
            blob: await imageDataToBlob(skybox.faces[face.key]),
          });
        }
        folders.push({ folderName, files });
      }
      return folders;
    },
    renderAll() {
      renderFaceCanvas();
      renderNet();
      renderList();
      renderInfo();
      previewRenderer.render(
        this.currentSkybox,
        previewYaw,
        previewPitch,
        previewFov,
      );
    },
  };

  syncPaletteInputs("day");

  previewCanvas.addEventListener("pointerdown", (event) => {
    orbitStart = {
      x: event.clientX,
      y: event.clientY,
      yaw: previewYaw,
      pitch: previewPitch,
    };
    previewCanvas.setPointerCapture(event.pointerId);
  });
  previewCanvas.addEventListener("pointermove", (event) => {
    if (!orbitStart) return;
    const dx = event.clientX - orbitStart.x;
    const dy = event.clientY - orbitStart.y;
    previewYaw = orbitStart.yaw - dx * 0.008;
    previewPitch = Math.max(
      -Math.PI / 2 + 0.05,
      Math.min(Math.PI / 2 - 0.05, orbitStart.pitch - dy * 0.008),
    );
    previewRenderer.render(
      api.currentSkybox,
      previewYaw,
      previewPitch,
      previewFov,
    );
  });
  previewCanvas.addEventListener("pointerup", () => {
    orbitStart = null;
  });
  previewCanvas.addEventListener("pointercancel", () => {
    orbitStart = null;
  });
  previewCanvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      previewFov = Math.max(
        40,
        Math.min(115, previewFov + event.deltaY * 0.05),
      );
      previewRenderer.render(
        api.currentSkybox,
        previewYaw,
        previewPitch,
        previewFov,
      );
    },
    { passive: false },
  );

  faceCanvas.addEventListener("pointerdown", (event) => {
    undoStack.push({
      face: api.selectedFace,
      data: cloneImageData(api.currentSkybox.faces[api.selectedFace]),
    });
    painting = true;
    lastPaintedCell = "";
    faceCanvas.setPointerCapture(event.pointerId);
    api.paint(event);
  });
  faceCanvas.addEventListener("pointermove", (event) => {
    if (painting && api.tool !== "fill") api.paint(event);
  });
  faceCanvas.addEventListener("pointerup", () => {
    painting = false;
    lastPaintedCell = "";
  });
  faceCanvas.addEventListener("pointercancel", () => {
    painting = false;
    lastPaintedCell = "";
  });

  skyboxNameInput.addEventListener("input", () => {
    api.renameSkybox(skyboxNameInput.value);
  });
  skyboxResolutionInput.addEventListener("change", () => {
    api.setResolution(Number(skyboxResolutionInput.value));
  });
  skyboxFaceSelect.addEventListener("change", () => {
    api.selectFace(skyboxFaceSelect.value as SkyboxFace);
  });
  skyboxColorInput.addEventListener("input", () => {
    api.color = skyboxColorInput.value;
  });
  skyboxBrushSizeInput.addEventListener("input", () => {
    api.brushSize = Number(skyboxBrushSizeInput.value) || 1;
    skyboxBrushSizeValue.textContent = skyboxBrushSizeInput.value;
  });
  skyboxToolInput.addEventListener("change", () => {
    api.tool = skyboxToolInput.value as SkyboxTool;
  });
  netButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const faceKey = button.dataset.skyboxFace as SkyboxFace;
      api.selectFace(faceKey);
    });
  });

  document.querySelector("#addSkybox")!.addEventListener("click", () => {
    api.addSkybox(false);
  });
  document.querySelector("#duplicateSkybox")!.addEventListener("click", () => {
    api.addSkybox(true);
  });
  deleteSkyboxButton.addEventListener("click", () => {
    api.deleteSkybox();
  });
  document
    .querySelector("#applySkyboxPreset")!
    .addEventListener("click", () => {
      api.applyPreset(skyboxPresetInput.value as SkyboxPreset);
    });
  document
    .querySelector("#applySkyboxGradient")!
    .addEventListener("click", () => {
      api.applyGradient(currentPaletteFromInputs());
    });
  document
    .querySelector("#copyTextureToSkybox")!
    .addEventListener("click", () => {
      const activeTexture = deps.getActiveTexture();
      if (activeTexture) api.applyImageDataToFace(api.selectedFace, activeTexture);
    });
  document
    .querySelector("#clearSkyboxFace")!
    .addEventListener("click", () => api.clearFace());
  document
    .querySelector("#undoSkyboxFace")!
    .addEventListener("click", () => api.undo());
  document
    .querySelector("#resetSkyboxView")!
    .addEventListener("click", () => api.resetPreview());
  document
    .querySelector("#exportSkyboxFace")!
    .addEventListener("click", () => api.exportFacePng());
  document
    .querySelector("#exportSkyboxNet")!
    .addEventListener("click", () => api.exportNetPng());
  document
    .querySelector("#exportSkyboxAll")!
    .addEventListener("click", () => void api.exportAllFaces());

  window.addEventListener("resize", () => {
    previewRenderer.render(
      api.currentSkybox,
      previewYaw,
      previewPitch,
      previewFov,
    );
  });

  api.renderAll();
  return api;
}
