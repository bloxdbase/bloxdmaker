import { safeFilename } from "./app.js";

interface TextureAsset {
  name: string;
  resolution: number;
  imageData: ImageData;
}

export interface TPackApi {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  resolution: number;
  color: string;
  brushSize: number;
  tool: "brush" | "eraser";
  setResolution(size: number): void;
  paint(event: PointerEvent): void;
  clearTexture(): void;
  undo(): void;
  exportTexture(): void;
  renderInfo(): void;
}

const canvas = document.querySelector<HTMLCanvasElement>("#textureCanvas")!;
const context = canvas.getContext("2d", { willReadFrequently: true })!;
const resolutionInput =
  document.querySelector<HTMLSelectElement>("#textureResolution")!;
const colorInput = document.querySelector<HTMLInputElement>("#textureColor")!;
const brushInput = document.querySelector<HTMLInputElement>("#brushSize")!;
const brushSizeValue = document.querySelector<HTMLElement>("#brushSizeValue")!;
const toolInput = document.querySelector<HTMLSelectElement>("#toolMode")!;
const nameInput = document.querySelector<HTMLInputElement>("#textureName")!;
const info = document.querySelector<HTMLElement>("#textureInfo")!;
const textureList = document.querySelector<HTMLElement>("#textureList")!;
const deleteTextureButton =
  document.querySelector<HTMLButtonElement>("#deleteTexture")!;
const textureAssets: TextureAsset[] = [];
let selectedTextureIndex = 0;
const undoStack: ImageData[] = [];
let drawing = false;
let lastCell = "";

const api: TPackApi = {
  canvas,
  context,
  resolution: 256,
  color: colorInput.value,
  brushSize: 1,
  tool: "brush",
  setResolution(size) {
    this.resolution = size;
    canvas.width = size;
    canvas.height = size;
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    undoStack.length = 0;
    const currentTexture = textureAssets[selectedTextureIndex];
    if (currentTexture) {
      currentTexture.resolution = size;
      currentTexture.imageData = context.getImageData(0, 0, size, size);
    }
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
    const cell = `${x}:${y}`;
    if (cell === lastCell) return;
    lastCell = cell;
    const size = this.brushSize;
    context.fillStyle = this.tool === "eraser" ? "#ffffff" : this.color;
    context.fillRect(
      x - Math.floor(size / 2),
      y - Math.floor(size / 2),
      size,
      size,
    );
  },
  clearTexture() {
    undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    saveCurrentTexture();
  },
  undo() {
    const previous = undoStack.pop();
    if (previous) {
      context.putImageData(previous, 0, 0);
      saveCurrentTexture();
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
    info.textContent = `${canvas.width} × ${canvas.height} pixels · square`;
  },
};

context.fillStyle = "#ffffff";
context.fillRect(0, 0, canvas.width, canvas.height);
textureAssets.push({
  name: nameInput.value,
  resolution: canvas.width,
  imageData: context.getImageData(0, 0, canvas.width, canvas.height),
});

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
    button.textContent = `${texture.name || "Untitled texture"} · ${texture.resolution} × ${texture.resolution}`;
    button.addEventListener("click", () => selectTexture(index));
    textureList.append(button);
  });
  deleteTextureButton.disabled = textureAssets.length <= 1;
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
  api.renderInfo();
  renderTextureList();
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

function makeBlankTexture(name: string, resolution: number): TextureAsset {
  const imageData = context.createImageData(resolution, resolution);
  for (let index = 0; index < imageData.data.length; index += 4) {
    imageData.data[index] = 255;
    imageData.data[index + 1] = 255;
    imageData.data[index + 2] = 255;
    imageData.data[index + 3] = 255;
  }
  return { name, resolution, imageData };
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
  if (duplicate) newTexture.imageData.data.set(currentTexture.imageData.data);
  textureAssets.push(newTexture);
  loadTexture(textureAssets.length - 1);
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
}

renderTextureList();
canvas.addEventListener("pointerdown", (event) => {
  undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
  drawing = true;
  lastCell = "";
  canvas.setPointerCapture(event.pointerId);
  api.paint(event);
});
canvas.addEventListener("pointermove", (event) => {
  if (drawing) api.paint(event);
});
canvas.addEventListener("pointerup", () => {
  drawing = false;
  lastCell = "";
  saveCurrentTexture();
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
document
  .querySelector("#clearTexture")!
  .addEventListener("click", () => api.clearTexture());
document
  .querySelector("#undoTexture")!
  .addEventListener("click", () => api.undo());
document
  .querySelector("#exportTexture")!
  .addEventListener("click", () => api.exportTexture());
document
  .querySelector("#addTexture")!
  .addEventListener("click", () => addTexture(false));
document
  .querySelector("#duplicateTexture")!
  .addEventListener("click", () => addTexture(true));
deleteTextureButton.addEventListener("click", deleteTexture);
api.renderInfo();

interface Voxel {
  x: number;
  y: number;
  z: number;
  color: string;
}

interface ModelAsset {
  name: string;
  voxels: Map<string, Voxel>;
}

interface Face {
  normal: [number, number, number];
  neighbor: [number, number, number];
  corners: [number, number, number][];
}

interface Geometry {
  positions: number[];
  normals: number[];
  indices: number[];
  min: [number, number, number];
  max: [number, number, number];
}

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
  getDirectoryHandle(
    name: string,
    options: { create: boolean },
  ): Promise<PackDirectoryHandle>;
  getFileHandle(
    name: string,
    options: { create: boolean },
  ): Promise<PackFileHandle>;
}

interface FolderPickerWindow extends Window {
  showDirectoryPicker?: (options: {
    mode: "readwrite";
  }) => Promise<PackDirectoryHandle>;
}

const modelCanvas = document.querySelector<HTMLCanvasElement>("#modelCanvas")!;
const modelGl = modelCanvas.getContext("webgl", {
  antialias: true,
  alpha: false,
});
const modelNameInput = document.querySelector<HTMLInputElement>("#modelName")!;
const modelColorInput =
  document.querySelector<HTMLInputElement>("#modelColor")!;
const modelLayerInput =
  document.querySelector<HTMLInputElement>("#modelLayer")!;
const modelToolInput = document.querySelector<HTMLSelectElement>("#modelTool")!;
const modelInfo = document.querySelector<HTMLElement>("#modelInfo")!;
const modelList = document.querySelector<HTMLElement>("#modelList")!;
const exportModelButton =
  document.querySelector<HTMLButtonElement>("#exportModel")!;
const deleteModelButton =
  document.querySelector<HTMLButtonElement>("#deleteModel")!;
const packNameInput = document.querySelector<HTMLInputElement>("#packName")!;
const cssFileNameInput =
  document.querySelector<HTMLInputElement>("#cssFileName")!;
const packInfo = document.querySelector<HTMLElement>("#packInfo")!;
const exportPackButton =
  document.querySelector<HTMLButtonElement>("#exportPack")!;
const models: ModelAsset[] = [];
let currentModelIndex = 0;
let voxels = new Map<string, Voxel>();
models.push({ name: modelNameInput.value, voxels });
const modelGridSize = 8;
const worldCenter = (modelGridSize - 1) / 2;
const cameraTarget: [number, number, number] = [0, modelGridSize / 4, 0];
let cameraAzimuth = Math.PI / 4;
let cameraElevation = Math.PI / 5;
let cameraDistance = 15;
let dragStart: {
  x: number;
  y: number;
  pointerX: number;
  pointerY: number;
} | null = null;
let cameraMoved = false;

const cubeFaces = [
  {
    neighbor: [1, 0, 0],
    shade: 0.82,
    corners: [
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [0.5, 0.5, -0.5],
    ],
  },
  {
    neighbor: [-1, 0, 0],
    shade: 0.68,
    corners: [
      [-0.5, -0.5, 0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    neighbor: [0, 1, 0],
    shade: 1.12,
    corners: [
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    neighbor: [0, -1, 0],
    shade: 0.52,
    corners: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
    ],
  },
  {
    neighbor: [0, 0, 1],
    shade: 0.94,
    corners: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    neighbor: [0, 0, -1],
    shade: 0.62,
    corners: [
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
    ],
  },
];

function voxelKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function normalize(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(...vector) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function subtract(
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function multiplyMatrices(a: Float32Array, b: Float32Array): Float32Array {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      result[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return result;
}

function createViewProjection(
  eye: [number, number, number],
  aspect: number,
): Float32Array {
  const forward = normalize(subtract(cameraTarget, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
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
    -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]),
    -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]),
    forward[0] * eye[0] + forward[1] * eye[1] + forward[2] * eye[2],
    1,
  ]);
  const f = 1 / Math.tan(Math.PI / 8);
  const near = 0.1;
  const far = 100;
  const projection = new Float32Array([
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
  return multiplyMatrices(projection, view);
}

function modelCamera(): {
  eye: [number, number, number];
  forward: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
} {
  const horizontal = Math.cos(cameraElevation) * cameraDistance;
  const eye: [number, number, number] = [
    cameraTarget[0] + Math.sin(cameraAzimuth) * horizontal,
    cameraTarget[1] + Math.sin(cameraElevation) * cameraDistance,
    cameraTarget[2] + Math.cos(cameraAzimuth) * horizontal,
  ];
  const forward = normalize(subtract(cameraTarget, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  return { eye, forward, right, up: cross(right, forward) };
}

function compileModelProgram(): WebGLProgram | null {
  if (!modelGl) return null;
  const vertexShader = modelGl.createShader(modelGl.VERTEX_SHADER);
  const fragmentShader = modelGl.createShader(modelGl.FRAGMENT_SHADER);
  if (!vertexShader || !fragmentShader) {
    modelInfo.textContent = "Could not initialize the 3D viewport shaders.";
    return null;
  }
  modelGl.shaderSource(
    vertexShader,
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
  );
  modelGl.shaderSource(
    fragmentShader,
    `
        precision mediump float;
        varying vec3 vColor;
        void main() {
            gl_FragColor = vec4(vColor, 1.0);
        }
    `,
  );
  modelGl.compileShader(vertexShader);
  modelGl.compileShader(fragmentShader);
  if (
    !modelGl.getShaderParameter(vertexShader, modelGl.COMPILE_STATUS) ||
    !modelGl.getShaderParameter(fragmentShader, modelGl.COMPILE_STATUS)
  ) {
    modelInfo.textContent = `3D viewport shader error: ${modelGl.getShaderInfoLog(vertexShader) || modelGl.getShaderInfoLog(fragmentShader) || "unknown shader error"}`;
    return null;
  }
  const program = modelGl.createProgram();
  if (!program) {
    modelInfo.textContent = "Could not initialize the 3D viewport program.";
    return null;
  }
  modelGl.attachShader(program, vertexShader);
  modelGl.attachShader(program, fragmentShader);
  modelGl.linkProgram(program);
  if (!modelGl.getProgramParameter(program, modelGl.LINK_STATUS)) {
    modelInfo.textContent = `3D viewport link error: ${modelGl.getProgramInfoLog(program) || "unknown program error"}`;
    return null;
  }
  return program;
}

const modelProgram = compileModelProgram();
const modelVertexBuffer = modelGl?.createBuffer() ?? null;

function hexToRgb(color: string, shade: number): [number, number, number] {
  return [1, 3, 5].map((index) =>
    Math.min(
      1,
      (Number.parseInt(color.slice(index, index + 2), 16) / 255) * shade,
    ),
  ) as [number, number, number];
}

function pushVertex(
  vertices: number[],
  position: [number, number, number],
  color: [number, number, number],
): void {
  vertices.push(
    position[0],
    position[1],
    position[2],
    color[0],
    color[1],
    color[2],
  );
}

function appendCube(
  vertices: number[],
  voxel: Voxel,
  occupied: Set<string>,
): void {
  for (const face of cubeFaces) {
    const [nx, ny, nz] = face.neighbor;
    if (occupied.has(voxelKey(voxel.x + nx, voxel.y + ny, voxel.z + nz)))
      continue;
    const color = hexToRgb(voxel.color, face.shade);
    const corners = face.corners as [number, number, number][];
    const points = corners.map(([x, y, z]): [number, number, number] => [
      voxel.x - worldCenter + x,
      voxel.y + 0.5 + y,
      voxel.z - worldCenter + z,
    ]);
    for (const index of [0, 1, 2, 0, 2, 3])
      pushVertex(vertices, points[index], color);
  }
}

function renderModel(): void {
  renderModelList();
  modelInfo.textContent = `${models[currentModelIndex].name || "Untitled model"} · ${voxels.size} voxel${voxels.size === 1 ? "" : "s"} · ${modelGridSize} × ${modelGridSize} × ${modelGridSize} grid`;
  exportModelButton.disabled = voxels.size === 0;
  updatePackExportState();
  if (!modelGl || !modelProgram || !modelVertexBuffer) {
    modelInfo.textContent =
      "This browser could not start the WebGL 3D viewport. Try a browser with WebGL enabled.";
    return;
  }
  const gl = modelGl;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(modelCanvas.clientWidth * pixelRatio));
  const height = Math.max(1, Math.round(modelCanvas.clientHeight * pixelRatio));
  if (modelCanvas.width !== width || modelCanvas.height !== height) {
    modelCanvas.width = width;
    modelCanvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.clearColor(0.035, 0.055, 0.09, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);

  const { eye } = modelCamera();
  const viewProjection = createViewProjection(eye, width / height);
  gl.useProgram(modelProgram);
  const matrixLocation = gl.getUniformLocation(modelProgram, "uViewProjection");
  const positionLocation = gl.getAttribLocation(modelProgram, "aPosition");
  const colorLocation = gl.getAttribLocation(modelProgram, "aColor");
  gl.uniformMatrix4fv(matrixLocation, false, viewProjection);
  gl.bindBuffer(gl.ARRAY_BUFFER, modelVertexBuffer);
  gl.enableVertexAttribArray(positionLocation);
  gl.enableVertexAttribArray(colorLocation);
  gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(colorLocation, 3, gl.FLOAT, false, 24, 12);

  const occupied = new Set(
    [...voxels.values()].map((voxel) => voxelKey(voxel.x, voxel.y, voxel.z)),
  );
  const cubeVertices: number[] = [];
  for (const voxel of voxels.values())
    appendCube(cubeVertices, voxel, occupied);
  if (cubeVertices.length) {
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(cubeVertices),
      gl.DYNAMIC_DRAW,
    );
    gl.drawArrays(gl.TRIANGLES, 0, cubeVertices.length / 6);
  }

  const gridVertices: number[] = [];
  const layer = Math.max(
    0,
    Math.min(modelGridSize - 1, Number(modelLayerInput.value) || 0),
  );
  const gridColor: [number, number, number] = [0.2, 0.27, 0.38];
  for (let coordinate = 0; coordinate <= modelGridSize; coordinate++) {
    const offset = coordinate - modelGridSize / 2;
    pushVertex(
      gridVertices,
      [-modelGridSize / 2, layer + 0.002, offset],
      gridColor,
    );
    pushVertex(
      gridVertices,
      [modelGridSize / 2, layer + 0.002, offset],
      gridColor,
    );
    pushVertex(
      gridVertices,
      [offset, layer + 0.002, -modelGridSize / 2],
      gridColor,
    );
    pushVertex(
      gridVertices,
      [offset, layer + 0.002, modelGridSize / 2],
      gridColor,
    );
  }
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array(gridVertices),
    gl.DYNAMIC_DRAW,
  );
  gl.drawArrays(gl.LINES, 0, gridVertices.length / 6);
}

function renderModelList(): void {
  modelList.replaceChildren();
  models.forEach((model, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `list-item${index === currentModelIndex ? " selected" : ""}`;
    button.textContent = `${model.name || "Untitled model"} · ${model.voxels.size} voxel${model.voxels.size === 1 ? "" : "s"}`;
    button.addEventListener("click", () => selectModel(index));
    modelList.append(button);
  });
  deleteModelButton.disabled = models.length <= 1;
}

function selectModel(index: number): void {
  if (index < 0 || index >= models.length || index === currentModelIndex)
    return;
  currentModelIndex = index;
  voxels = models[index].voxels;
  modelNameInput.value = models[index].name;
  renderModel();
}

function addModel(duplicate: boolean): void {
  const currentModel = models[currentModelIndex];
  const requestedName = duplicate
    ? `${currentModel.name}-copy`
    : `model-${models.length + 1}`;
  const name = uniqueAssetName(
    requestedName,
    models.map((model) => model.name),
    "model",
  );
  const nextVoxels = duplicate
    ? new Map(
        [...currentModel.voxels].map(([key, voxel]) => [key, { ...voxel }]),
      )
    : new Map<string, Voxel>();
  models.push({ name, voxels: nextVoxels });
  selectModel(models.length - 1);
}

function deleteCurrentModel(): void {
  if (models.length <= 1) return;
  models.splice(currentModelIndex, 1);
  currentModelIndex = Math.min(currentModelIndex, models.length - 1);
  voxels = models[currentModelIndex].voxels;
  modelNameInput.value = models[currentModelIndex].name;
  renderModel();
}

function isPackReady(): boolean {
  return (
    textureAssets.length > 0 &&
    models.length > 0 &&
    models.every((model) => model.voxels.size > 0)
  );
}

function updatePackExportState(): void {
  exportPackButton.disabled = !isPackReady();
  const emptyModels = models.filter((model) => model.voxels.size === 0).length;
  packInfo.textContent =
    emptyModels === 0
      ? `Ready to save ${textureAssets.length} texture${textureAssets.length === 1 ? "" : "s"} and ${models.length} model${models.length === 1 ? "" : "s"}.`
      : `Add at least one voxel to each of the ${emptyModels} empty model${emptyModels === 1 ? "" : "s"} to save the pack.`;
}

function pickVoxel(
  origin: [number, number, number],
  direction: [number, number, number],
): string | null {
  let closestDistance = Number.POSITIVE_INFINITY;
  let closestKey: string | null = null;
  for (const voxel of voxels.values()) {
    const minimum = [
      voxel.x - worldCenter - 0.5,
      voxel.y,
      voxel.z - worldCenter - 0.5,
    ];
    const maximum = [minimum[0] + 1, minimum[1] + 1, minimum[2] + 1];
    let near = 0;
    let far = Number.POSITIVE_INFINITY;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(direction[axis]) < 0.0001) {
        if (origin[axis] < minimum[axis] || origin[axis] > maximum[axis]) {
          near = Number.POSITIVE_INFINITY;
          break;
        }
        continue;
      }
      const first = (minimum[axis] - origin[axis]) / direction[axis];
      const second = (maximum[axis] - origin[axis]) / direction[axis];
      near = Math.max(near, Math.min(first, second));
      far = Math.min(far, Math.max(first, second));
    }
    if (near <= far && far >= 0 && near < closestDistance) {
      closestDistance = Math.max(near, 0);
      closestKey = voxelKey(voxel.x, voxel.y, voxel.z);
    }
  }
  return closestKey;
}

function handleModelClick(event: MouseEvent): void {
  const rect = modelCanvas.getBoundingClientRect();
  const pointerX = (event.clientX - rect.left) / rect.width;
  const pointerY = (event.clientY - rect.top) / rect.height;
  const layer = Math.max(
    0,
    Math.min(modelGridSize - 1, Math.trunc(Number(modelLayerInput.value) || 0)),
  );
  const { eye, forward, right, up } = modelCamera();
  const tangent = Math.tan(Math.PI / 8);
  const ndcX = pointerX * 2 - 1;
  const ndcY = 1 - pointerY * 2;
  const aspect = rect.width / rect.height;
  const ray = normalize([
    forward[0] + right[0] * ndcX * aspect * tangent + up[0] * ndcY * tangent,
    forward[1] + right[1] * ndcX * aspect * tangent + up[1] * ndcY * tangent,
    forward[2] + right[2] * ndcX * aspect * tangent + up[2] * ndcY * tangent,
  ]);
  if (modelToolInput.value === "erase") {
    const hit = pickVoxel(eye, ray);
    if (hit) {
      voxels.delete(hit);
      renderModel();
    }
    return;
  }
  if (Math.abs(ray[1]) < 0.0001) return;
  const distance = (layer - eye[1]) / ray[1];
  if (distance <= 0) return;
  const worldX = eye[0] + ray[0] * distance;
  const worldZ = eye[2] + ray[2] * distance;
  const x = Math.round(worldX + worldCenter);
  const z = Math.round(worldZ + worldCenter);
  if (x < 0 || x >= modelGridSize || z < 0 || z >= modelGridSize) return;

  const key = voxelKey(x, layer, z);
  voxels.set(key, { x, y: layer, z, color: modelColorInput.value });
  renderModel();
}

function floatBytes(values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setFloat32(index * 4, value, true));
  return bytes;
}

function indexBytes(values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value, true));
  return bytes;
}

function colorFactor(color: string): [number, number, number, number] {
  const channels = [1, 3, 5].map(
    (index) => Number.parseInt(color.slice(index, index + 2), 16) / 255,
  );
  const linear = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return [linear[0], linear[1], linear[2], 1];
}

function createGlb(model: ModelAsset): Blob {
  const faces: Face[] = [
    {
      normal: [1, 0, 0],
      neighbor: [1, 0, 0],
      corners: [
        [0.5, 0.5, -0.5],
        [0.5, 0.5, 0.5],
        [0.5, -0.5, 0.5],
        [0.5, -0.5, -0.5],
      ],
    },
    {
      normal: [-1, 0, 0],
      neighbor: [-1, 0, 0],
      corners: [
        [-0.5, 0.5, 0.5],
        [-0.5, 0.5, -0.5],
        [-0.5, -0.5, -0.5],
        [-0.5, -0.5, 0.5],
      ],
    },
    {
      normal: [0, 1, 0],
      neighbor: [0, 1, 0],
      corners: [
        [-0.5, 0.5, -0.5],
        [-0.5, 0.5, 0.5],
        [0.5, 0.5, 0.5],
        [0.5, 0.5, -0.5],
      ],
    },
    {
      normal: [0, -1, 0],
      neighbor: [0, -1, 0],
      corners: [
        [-0.5, -0.5, 0.5],
        [-0.5, -0.5, -0.5],
        [0.5, -0.5, -0.5],
        [0.5, -0.5, 0.5],
      ],
    },
    {
      normal: [0, 0, 1],
      neighbor: [0, 0, 1],
      corners: [
        [-0.5, -0.5, 0.5],
        [0.5, -0.5, 0.5],
        [0.5, 0.5, 0.5],
        [-0.5, 0.5, 0.5],
      ],
    },
    {
      normal: [0, 0, -1],
      neighbor: [0, 0, -1],
      corners: [
        [0.5, -0.5, -0.5],
        [-0.5, -0.5, -0.5],
        [-0.5, 0.5, -0.5],
        [0.5, 0.5, -0.5],
      ],
    },
  ];
  const occupied = new Set(
    [...model.voxels.values()].map((voxel) =>
      voxelKey(voxel.x, voxel.y, voxel.z),
    ),
  );
  const geometries = new Map<string, Geometry>();

  for (const voxel of model.voxels.values()) {
    const color = voxel.color.toLowerCase();
    let geometry = geometries.get(color);
    if (!geometry) {
      geometry = {
        positions: [],
        normals: [],
        indices: [],
        min: [
          Number.POSITIVE_INFINITY,
          Number.POSITIVE_INFINITY,
          Number.POSITIVE_INFINITY,
        ],
        max: [
          Number.NEGATIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
        ],
      };
      geometries.set(color, geometry);
    }

    for (const face of faces) {
      const neighborKey = voxelKey(
        voxel.x + face.neighbor[0],
        voxel.y + face.neighbor[1],
        voxel.z + face.neighbor[2],
      );
      if (occupied.has(neighborKey)) continue;

      const firstVertex = geometry.positions.length / 3;
      for (const corner of face.corners) {
        const position: [number, number, number] = [
          voxel.x - (modelGridSize - 1) / 2 + corner[0],
          voxel.y + 0.5 + corner[1],
          voxel.z - (modelGridSize - 1) / 2 + corner[2],
        ];
        geometry.positions.push(...position);
        geometry.normals.push(...face.normal);
        for (let axis = 0; axis < 3; axis++) {
          geometry.min[axis] = Math.min(geometry.min[axis], position[axis]);
          geometry.max[axis] = Math.max(geometry.max[axis], position[axis]);
        }
      }
      geometry.indices.push(
        firstVertex,
        firstVertex + 1,
        firstVertex + 2,
        firstVertex,
        firstVertex + 2,
        firstVertex + 3,
      );
    }
  }

  const bufferViews: {
    buffer: number;
    byteOffset: number;
    byteLength: number;
    target: number;
  }[] = [];
  const accessors: Record<string, unknown>[] = [];
  const binaryParts: Uint8Array[] = [];
  let byteOffset = 0;
  function addBufferView(bytes: Uint8Array, target: number): number {
    const padding = (4 - (byteOffset % 4)) % 4;
    if (padding) {
      binaryParts.push(new Uint8Array(padding));
      byteOffset += padding;
    }
    const index = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: bytes.byteLength,
      target,
    });
    binaryParts.push(bytes);
    byteOffset += bytes.byteLength;
    return index;
  }
  function addAccessor(
    bufferView: number,
    componentType: number,
    count: number,
    type: string,
    bounds?: { min: number[]; max: number[] },
  ): number {
    const accessor: Record<string, unknown> = {
      bufferView,
      componentType,
      count,
      type,
    };
    if (bounds) {
      accessor.min = bounds.min;
      accessor.max = bounds.max;
    }
    accessors.push(accessor);
    return accessors.length - 1;
  }

  const materials: Record<string, unknown>[] = [];
  const primitives: Record<string, unknown>[] = [];
  for (const [color, geometry] of geometries) {
    const positionView = addBufferView(floatBytes(geometry.positions), 34962);
    const normalView = addBufferView(floatBytes(geometry.normals), 34962);
    const indexView = addBufferView(indexBytes(geometry.indices), 34963);
    const positionAccessor = addAccessor(
      positionView,
      5126,
      geometry.positions.length / 3,
      "VEC3",
      {
        min: geometry.min,
        max: geometry.max,
      },
    );
    const normalAccessor = addAccessor(
      normalView,
      5126,
      geometry.normals.length / 3,
      "VEC3",
    );
    const indexAccessor = addAccessor(
      indexView,
      5125,
      geometry.indices.length,
      "SCALAR",
    );
    const material = materials.length;
    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: colorFactor(color),
        metallicFactor: 0,
        roughnessFactor: 0.8,
      },
    });
    primitives.push({
      attributes: { POSITION: positionAccessor, NORMAL: normalAccessor },
      indices: indexAccessor,
      material,
      mode: 4,
    });
  }

  const binaryLength = byteOffset;
  const binaryPaddedLength = (binaryLength + 3) & ~3;
  const binary = new Uint8Array(binaryPaddedLength);
  let binaryOffset = 0;
  for (const part of binaryParts) {
    binary.set(part, binaryOffset);
    binaryOffset += part.byteLength;
  }
  const document = {
    asset: { version: "2.0", generator: "BloxdMaker" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: safeFilename(model.name, "model"), mesh: 0 }],
    meshes: [{ primitives }],
    materials,
    buffers: [{ byteLength: binaryLength }],
    bufferViews,
    accessors,
  };
  const json = new TextEncoder().encode(JSON.stringify(document));
  const jsonPaddedLength = (json.byteLength + 3) & ~3;
  const totalLength = 12 + 8 + jsonPaddedLength + 8 + binaryPaddedLength;
  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);

  let chunkOffset = 12;
  view.setUint32(chunkOffset, jsonPaddedLength, true);
  view.setUint32(chunkOffset + 4, 0x4e4f534a, true);
  glb.set(json, chunkOffset + 8);
  glb.fill(
    0x20,
    chunkOffset + 8 + json.byteLength,
    chunkOffset + 8 + jsonPaddedLength,
  );

  chunkOffset += 8 + jsonPaddedLength;
  view.setUint32(chunkOffset, binaryPaddedLength, true);
  view.setUint32(chunkOffset + 4, 0x004e4942, true);
  glb.set(binary, chunkOffset + 8);
  return new Blob([glb], { type: "model/gltf-binary" });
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
  if (!exportContext)
    throw new Error("Could not create a canvas for a texture export.");
  exportContext.putImageData(texture.imageData, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    exportCanvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error(`Could not encode ${texture.name} as PNG.`)),
      "image/png",
    );
  });
}

async function exportTexturePack(): Promise<void> {
  if (!isPackReady()) return;
  const pickerWindow = window as FolderPickerWindow;
  if (typeof pickerWindow.showDirectoryPicker !== "function") {
    packInfo.textContent =
      "Folder saving requires a browser with directory access, such as Chrome or Edge.";
    return;
  }

  saveCurrentTexture();
  exportPackButton.disabled = true;
  packInfo.textContent = "Choose a parent folder for the texture pack.";
  try {
    const parentDirectory = await pickerWindow.showDirectoryPicker({
      mode: "readwrite",
    });
    const packName = safeFilename(packNameInput.value, "texture-pack");
    const packDirectory = await parentDirectory.getDirectoryHandle(packName, {
      create: true,
    });
    const textureDirectory = await packDirectory.getDirectoryHandle(
      "textures",
      { create: true },
    );
    const modelDirectory = await packDirectory.getDirectoryHandle("models", {
      create: true,
    });
    const cssDirectory = await packDirectory.getDirectoryHandle("css", {
      create: true,
    });
    const usedTextureNames: string[] = [];
    for (const texture of textureAssets) {
      const fileName = uniqueAssetName(
        texture.name,
        usedTextureNames,
        "texture",
      );
      usedTextureNames.push(fileName);
      await writePackFile(
        textureDirectory,
        `${fileName}.png`,
        await textureToBlob(texture),
      );
    }
    const usedModelNames: string[] = [];
    for (const model of models) {
      const fileName = uniqueAssetName(model.name, usedModelNames, "model");
      usedModelNames.push(fileName);
      await writePackFile(modelDirectory, `${fileName}.glb`, createGlb(model));
    }
    await writePackFile(
      cssDirectory,
      `${safeFilename(cssFileNameInput.value, "styles")}.css`,
      new Blob([], { type: "text/css" }),
    );
    packInfo.textContent = `Saved ${textureAssets.length} texture${textureAssets.length === 1 ? "" : "s"} and ${models.length} model${models.length === 1 ? "" : "s"} in ${packName} under ${parentDirectory.name}.`;
  } catch (error) {
    packInfo.textContent =
      error instanceof DOMException && error.name === "AbortError"
        ? "Folder selection cancelled."
        : `Folder save failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    exportPackButton.disabled = !isPackReady();
  }
}

modelCanvas.addEventListener("pointerdown", (event) => {
  dragStart = {
    x: event.clientX,
    y: event.clientY,
    pointerX: cameraAzimuth,
    pointerY: cameraElevation,
  };
  cameraMoved = false;
  modelCanvas.setPointerCapture(event.pointerId);
});
modelCanvas.addEventListener("pointermove", (event) => {
  if (!dragStart) return;
  const deltaX = event.clientX - dragStart.x;
  const deltaY = event.clientY - dragStart.y;
  if (Math.hypot(deltaX, deltaY) > 3) cameraMoved = true;
  if (!cameraMoved) return;
  cameraAzimuth = dragStart.pointerX - deltaX * 0.008;
  cameraElevation = Math.max(
    0.12,
    Math.min(1.48, dragStart.pointerY + deltaY * 0.008),
  );
  renderModel();
});
modelCanvas.addEventListener("pointerup", (event) => {
  if (dragStart && !cameraMoved) handleModelClick(event);
  dragStart = null;
  cameraMoved = false;
});
modelCanvas.addEventListener("pointercancel", () => {
  dragStart = null;
  cameraMoved = false;
});
modelCanvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    cameraDistance = Math.max(
      7,
      Math.min(28, cameraDistance * Math.exp(event.deltaY * 0.001)),
    );
    renderModel();
  },
  { passive: false },
);
window.addEventListener("resize", renderModel);
modelLayerInput.addEventListener("input", () => {
  const layer = Math.max(
    0,
    Math.min(modelGridSize - 1, Math.trunc(Number(modelLayerInput.value) || 0)),
  );
  modelLayerInput.value = String(layer);
  renderModel();
});
document.querySelector("#clearModel")!.addEventListener("click", () => {
  voxels.clear();
  renderModel();
});
document.querySelector("#resetModelView")!.addEventListener("click", () => {
  cameraAzimuth = Math.PI / 4;
  cameraElevation = Math.PI / 5;
  cameraDistance = 15;
  renderModel();
});
document
  .querySelector("#addModel")!
  .addEventListener("click", () => addModel(false));
document
  .querySelector("#duplicateModel")!
  .addEventListener("click", () => addModel(true));
deleteModelButton.addEventListener("click", deleteCurrentModel);
modelNameInput.addEventListener("input", () => {
  models[currentModelIndex].name = modelNameInput.value;
  renderModelList();
});
exportModelButton.addEventListener("click", () => {
  const model = models[currentModelIndex];
  const blob = createGlb(model);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeFilename(model.name, "model")}.glb`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
exportPackButton.addEventListener("click", () => {
  void exportTexturePack();
});
renderModel();
