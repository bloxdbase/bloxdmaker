import { copyText, downloadText, safeFilename } from "./app.js";

type PartName =
  "Head" | "Body" | "LeftArm" | "RightArm" | "LeftLeg" | "RightLeg";
type Axis = "x" | "y" | "z";
type TransformKind = "position" | "rotation";
type Vector = Record<Axis, number>;
type Transform = Record<TransformKind, Vector>;
type Pose = Record<PartName, Transform>;

export interface AnimationApi {
  AnimationFrames: Pose;
  AnimationParts: [
    "Head",
    "Body",
    "LeftArm",
    "RightArm",
    "LeftLeg",
    "RightLeg",
  ];
  AnimationPart: PartName;
  AnimationAxis: Axis;
  exportAnimation(): void;
  copyAnimationCode(): Promise<void>;
  stopAnimation(): void;
  playAnimation(): void;
  updateCode(): void;
  generateAnimationCode(): string;
  renderCanvas(): void;
  renderEditor(): void;
  renderFrames(): void;
  updatePart(
    part: AnimationApi["AnimationPart"],
    property: TransformKind,
    axis: AnimationApi["AnimationAxis"],
    value: number,
  ): void;
  selectFrame(index: number): void;
  deleteFrame(): void;
  duplicateFrame(): void;
  addFrame(): void;
  createFrame(): AnimationApi["AnimationFrames"];
}
export type NodeName =
  "head" | "body" | "left_arm" | "right_arm" | "left_leg" | "right_leg";
export type Point = [number, number, number];
export type LerpModeSchema = "linear" | "catmull-rom-spline";
export type LerpPointSchema =
  | Point
  | { lerpMode?: LerpModeSchema; point: Point }
  | { lerpMode?: LerpModeSchema; pre: Point; post: Point };
export type KeyframeSchema = {
  timeFraction: number;
  rotation?: LerpPointSchema;
  position?: LerpPointSchema;
  scale?: LerpPointSchema;
};
export type AnimationTimelineSchema = KeyframeSchema[];
export type NodeAnimationSchema = { timeline: AnimationTimelineSchema };
export type NodeSkeletonAnimationSchema = Record<NodeName, NodeAnimationSchema>;
export type LoopModeSchema = boolean | "hold-on-last-frame";
export type AnimationSchema = {
  animationDurationMs: number;
  loop?: LoopModeSchema;
  nodeAnimations?: NodeSkeletonAnimationSchema;
};

type GlbAccessor = {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
};
type GlbBufferView = {
  buffer?: number;
  byteOffset?: number;
  byteLength: number;
};
type GlbPrimitive = {
  attributes: { POSITION?: number; NORMAL?: number };
  indices?: number;
};
type GlbDocument = {
  accessors?: GlbAccessor[];
  bufferViews?: GlbBufferView[];
  meshes?: { primitives?: GlbPrimitive[] }[];
  nodes?: { name?: string; mesh?: number; translation?: number[] }[];
};
type MeshBuffers = {
  name: NodeName;
  translation: Vector;
  positionBuffer: WebGLBuffer;
  normalBuffer: WebGLBuffer;
  indexBuffer: WebGLBuffer;
  indexCount: number;
};

const PARTS: PartName[] = [
  "Head",
  "Body",
  "LeftArm",
  "RightArm",
  "LeftLeg",
  "RightLeg",
];
const EDITABLE_PARTS: PartName[] = [
  "Head",
  "LeftArm",
  "RightArm",
  "LeftLeg",
  "RightLeg",
];
const LAST_FRAME_DELETE_ERROR = "You cant delete until 0 frame";
const NODE_NAMES: Record<PartName, NodeName> = {
  Head: "head",
  Body: "body",
  LeftArm: "left_arm",
  RightArm: "right_arm",
  LeftLeg: "left_leg",
  RightLeg: "right_leg",
};
const canvas = document.querySelector<HTMLCanvasElement>("#animationCanvas")!;
const frameList = document.querySelector<HTMLElement>("#frameList")!;
const codeField =
  document.querySelector<HTMLTextAreaElement>("#generatedCode")!;
const partSelect = document.querySelector<HTMLSelectElement>("#partSelect")!;
const modelStatus = document.querySelector<HTMLElement>("#modelStatus")!;
const frameStatus = document.querySelector<HTMLElement>("#frameStatus")!;
const frameError = document.querySelector<HTMLElement>("#frameError")!;
const positionInputs: Record<Axis, HTMLInputElement> = {
  x: document.querySelector<HTMLInputElement>("#positionX")!,
  y: document.querySelector<HTMLInputElement>("#positionY")!,
  z: document.querySelector<HTMLInputElement>("#positionZ")!,
};
const rotationInputs: Record<Axis, HTMLInputElement> = {
  x: document.querySelector<HTMLInputElement>("#rotationX")!,
  y: document.querySelector<HTMLInputElement>("#rotationY")!,
  z: document.querySelector<HTMLInputElement>("#rotationZ")!,
};
const fpsInput = document.querySelector<HTMLInputElement>("#fps")!;
const animationName =
  document.querySelector<HTMLInputElement>("#animationName")!;
const loopInput = document.querySelector<HTMLSelectElement>("#loopMode")!;
const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
let frames: Pose[] = [createPose(), createPose()];
let selectedFrame = 0;
let playing = false;
let animationTimer = 0;
let modelProgram: WebGLProgram | null = null;
let modelMeshes: MeshBuffers[] = [];
let cameraAzimuth = Math.PI / 4;
let cameraElevation = Math.PI / 8;
let cameraDistance = 8;

function createPose(): Pose {
  const pose = {} as Pose;
  for (const part of PARTS) {
    pose[part] = {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    };
  }
  return pose;
}

function clonePose(pose: Pose): Pose {
  return JSON.parse(JSON.stringify(pose)) as Pose;
}

function safePart(value: string): PartName {
  return EDITABLE_PARTS.includes(value as PartName)
    ? (value as PartName)
    : "Head";
}

function animationSchema(): AnimationSchema {
  const fps = Math.max(1, Math.min(60, Number(fpsInput.value) || 8));
  const loops = loopInput.value === "true";
  const intervalCount = loops ? frames.length : Math.max(1, frames.length - 1);
  const timeline = (part: PartName): AnimationTimelineSchema =>
    frames.map((frame, index) => ({
      timeFraction:
        frames.length === 1
          ? 0
          : loops
            ? index / frames.length
            : index / (frames.length - 1),
      position: [
        frame[part].position.x,
        frame[part].position.y,
        frame[part].position.z,
      ],
      rotation: [
        (frame[part].rotation.x * Math.PI) / 180,
        (frame[part].rotation.y * Math.PI) / 180,
        (frame[part].rotation.z * Math.PI) / 180,
      ],
    }));
  const nodeAnimations: NodeSkeletonAnimationSchema = {
    head: { timeline: timeline("Head") },
    body: { timeline: timeline("Body") },
    left_arm: { timeline: timeline("LeftArm") },
    right_arm: { timeline: timeline("RightArm") },
    left_leg: { timeline: timeline("LeftLeg") },
    right_leg: { timeline: timeline("RightLeg") },
  };
  const loop: LoopModeSchema =
    loopInput.value === "true"
      ? true
      : loopInput.value === "hold-on-last-frame"
        ? "hold-on-last-frame"
        : false;
  return {
    animationDurationMs: (intervalCount * 1000) / fps,
    loop,
    nodeAnimations,
  };
}

function formatNumber(value: number): string {
  const formatted = Number(value.toFixed(6)).toString();
  return formatted.includes(".") ? formatted : `${formatted}.0`;
}

function formatPoint(point: LerpPointSchema | undefined): string {
  if (!Array.isArray(point)) {
    throw new Error("Generated animation keyframes must contain point arrays.");
  }
  return `[ ${point.map(formatNumber).join(", ")} ]`;
}

function generateAnimationCode(): string {
  const schema = animationSchema();
  const nodes = Object.entries(schema.nodeAnimations ?? {}) as [
    NodeName,
    NodeAnimationSchema,
  ][];
  const loop =
    typeof schema.loop === "string"
      ? JSON.stringify(schema.loop)
      : String(schema.loop);
  const lines = [
    "api.animateEntity(",
    "  myId,",
    "  {",
    `    animationDurationMs: ${Number(schema.animationDurationMs.toFixed(6))},`,
    `    loop: ${loop},`,
    "    nodeAnimations: {",
  ];
  nodes.forEach(([node, animation], nodeIndex) => {
    lines.push(`      // ${node}`);
    lines.push(`      ${node}: {`);
    lines.push("        timeline: [");
    animation.timeline.forEach((frame, frameIndex) => {
      const comma = frameIndex === animation.timeline.length - 1 ? "" : ",";
      lines.push(
        `          { timeFraction: ${formatNumber(frame.timeFraction)}, position: ${formatPoint(frame.position)}, rotation: ${formatPoint(frame.rotation)} }${comma}`,
      );
    });
    lines.push("        ]");
    lines.push(`      }${nodeIndex === nodes.length - 1 ? "" : ","}`);
  });
  lines.push("    }");
  lines.push("  },");
  lines.push("  0,");
  lines.push("  1");
  lines.push(");");
  return lines.join("\n");
}

function updateCode(): void {
  codeField.value = generateAnimationCode();
}

function subtract(
  left: [number, number, number],
  right: [number, number, number],
): [number, number, number] {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}

function cross(
  left: [number, number, number],
  right: [number, number, number],
): [number, number, number] {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}

function normalize(vector: [number, number, number]): [number, number, number] {
  const length = Math.hypot(...vector) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function multiplyMatrices(
  left: Float32Array,
  right: Float32Array,
): Float32Array {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      result[column * 4 + row] =
        left[row] * right[column * 4] +
        left[4 + row] * right[column * 4 + 1] +
        left[8 + row] * right[column * 4 + 2] +
        left[12 + row] * right[column * 4 + 3];
    }
  }
  return result;
}

function createViewProjection(
  eye: [number, number, number],
  aspect: number,
): Float32Array {
  const target: [number, number, number] = [0, 2, 0];
  const forward = normalize(subtract(target, eye));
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

function modelCamera(): [number, number, number] {
  const horizontal = Math.cos(cameraElevation) * cameraDistance;
  return [
    Math.sin(cameraAzimuth) * horizontal,
    2 + Math.sin(cameraElevation) * cameraDistance,
    Math.cos(cameraAzimuth) * horizontal,
  ];
}

function compileShader(
  context: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = context.createShader(type);
  if (!shader)
    throw new Error("Could not initialize the model preview shader.");
  context.shaderSource(shader, source);
  context.compileShader(shader);
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    const message = context.getShaderInfoLog(shader) || "unknown shader error";
    context.deleteShader(shader);
    throw new Error(`The model preview shader failed: ${message}`);
  }
  return shader;
}

function createModelProgram(context: WebGLRenderingContext): WebGLProgram {
  const vertexShader = compileShader(
    context,
    context.VERTEX_SHADER,
    `
      attribute vec3 aPosition;
      attribute vec3 aNormal;
      uniform mat4 uViewProjection;
      uniform mat4 uModel;
      varying vec3 vNormal;
      void main() {
        gl_Position = uViewProjection * uModel * vec4(aPosition, 1.0);
        vNormal = mat3(uModel) * aNormal;
      }
    `,
  );
  const fragmentShader = compileShader(
    context,
    context.FRAGMENT_SHADER,
    `
      precision mediump float;
      uniform vec4 uColor;
      varying vec3 vNormal;
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 light = normalize(vec3(-0.4, 0.8, 0.55));
        float shade = 0.34 + max(dot(normal, light), 0.0) * 0.66;
        gl_FragColor = vec4(uColor.rgb * shade, uColor.a);
      }
    `,
  );
  const program = context.createProgram();
  if (!program) throw new Error("Could not initialize the model preview.");
  context.attachShader(program, vertexShader);
  context.attachShader(program, fragmentShader);
  context.linkProgram(program);
  if (!context.getProgramParameter(program, context.LINK_STATUS)) {
    const message =
      context.getProgramInfoLog(program) || "unknown program error";
    context.deleteProgram(program);
    throw new Error(`The model preview program failed: ${message}`);
  }
  return program;
}

function modelMatrix(mesh: MeshBuffers, pose: Transform): Float32Array {
  const x = (pose.rotation.x * Math.PI) / 180;
  const y = (pose.rotation.y * Math.PI) / 180;
  const z = (pose.rotation.z * Math.PI) / 180;
  const sx = Math.sin(x);
  const cx = Math.cos(x);
  const sy = Math.sin(y);
  const cy = Math.cos(y);
  const sz = Math.sin(z);
  const cz = Math.cos(z);
  const { x: tx, y: ty, z: tz } = mesh.translation;
  return new Float32Array([
    cz * cy,
    sz * cy,
    -sy,
    0,
    cz * sy * sx - sz * cx,
    sz * sy * sx + cz * cx,
    cy * sx,
    0,
    cz * sy * cx + sz * sx,
    sz * sy * cx - cz * sx,
    cy * cx,
    0,
    tx + pose.position.x,
    ty + pose.position.y,
    tz + pose.position.z,
    1,
  ]);
}

function renderCanvas(): void {
  if (!gl || !modelProgram || modelMeshes.length === 0) return;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
  const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.clearColor(0.035, 0.055, 0.09, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.useProgram(modelProgram);

  const eye = modelCamera();
  const viewProjection = createViewProjection(eye, width / height);
  const viewProjectionLocation = gl.getUniformLocation(
    modelProgram,
    "uViewProjection",
  );
  const modelLocation = gl.getUniformLocation(modelProgram, "uModel");
  const colorLocation = gl.getUniformLocation(modelProgram, "uColor");
  const positionLocation = gl.getAttribLocation(modelProgram, "aPosition");
  const normalLocation = gl.getAttribLocation(modelProgram, "aNormal");
  if (
    viewProjectionLocation === null ||
    modelLocation === null ||
    colorLocation === null ||
    positionLocation < 0 ||
    normalLocation < 0
  ) {
    modelStatus.textContent =
      "The model preview shader is missing a required input.";
    return;
  }
  gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
  gl.enableVertexAttribArray(positionLocation);
  gl.enableVertexAttribArray(normalLocation);

  const pose = frames[selectedFrame] ?? createPose();
  const selectedNode = NODE_NAMES[safePart(partSelect.value)];
  for (const mesh of modelMeshes) {
    const transform =
      pose[PARTS.find((part) => NODE_NAMES[part] === mesh.name)!];
    gl.uniformMatrix4fv(modelLocation, false, modelMatrix(mesh, transform));
    const selected = mesh.name === selectedNode;
    gl.uniform4f(
      colorLocation,
      selected ? 0.45 : 0.68,
      selected ? 0.58 : 0.73,
      selected ? 0.96 : 0.84,
      1,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }
  frameStatus.textContent = `Frame ${selectedFrame + 1} of ${frames.length} · ${safePart(partSelect.value)} selected`;
}

function renderEditor(): void {
  frameError.textContent = "";
  const part = safePart(partSelect.value);
  const transform = frames[selectedFrame][part];
  for (const axis of ["x", "y", "z"] as Axis[]) {
    positionInputs[axis].value = String(transform.position[axis]);
    rotationInputs[axis].value = String(transform.rotation[axis]);
  }
  renderCanvas();
  renderFrames();
  updateCode();
}

function renderFrames(): void {
  frameList.replaceChildren();
  frames.forEach((_frame, index) => {
    const item = document.createElement("button");
    item.className = `list-item${index === selectedFrame ? " selected" : ""}`;
    item.textContent = `Frame ${index + 1}`;
    item.type = "button";
    item.addEventListener("click", () => selectFrame(index));
    frameList.append(item);
  });
}

function updatePart(
  part: PartName,
  property: TransformKind,
  axis: Axis,
  value: number,
): void {
  frames[selectedFrame][part][property][axis] = Number.isFinite(value)
    ? value
    : 0;
  renderCanvas();
  updateCode();
}

function selectFrame(index: number): void {
  if (index < 0 || index >= frames.length) return;
  selectedFrame = index;
  renderEditor();
}

function addFrame(): void {
  frames.push(createPose());
  selectFrame(frames.length - 1);
}

function duplicateFrame(): void {
  frames.splice(selectedFrame + 1, 0, clonePose(frames[selectedFrame]));
  selectFrame(selectedFrame + 1);
}

function deleteFrame(): void {
  if (frames.length <= 1) {
    throw new Error(LAST_FRAME_DELETE_ERROR);
  }
  frames.splice(selectedFrame, 1);
  selectedFrame = Math.min(selectedFrame, frames.length - 1);
  renderEditor();
}

function handleDeleteFrame(): void {
  frameError.textContent = "";
  try {
    deleteFrame();
  } catch (error) {
    if (error instanceof Error && error.message === LAST_FRAME_DELETE_ERROR) {
      frameError.textContent = error.message;
      return;
    }
    throw error;
  }
}

function stopAnimation(): void {
  playing = false;
  if (animationTimer) window.clearInterval(animationTimer);
  animationTimer = 0;
  renderEditor();
}

function playAnimation(): void {
  if (playing) return;
  playing = true;
  let index = selectedFrame;
  const delay = 1000 / Math.max(1, Math.min(60, Number(fpsInput.value) || 8));
  animationTimer = window.setInterval(() => {
    if (!playing) return;
    if (index >= frames.length) {
      if (loopInput.value === "true") index = 0;
      else {
        stopAnimation();
        return;
      }
    }
    selectedFrame = index;
    renderEditor();
    index += 1;
  }, delay);
}

async function copyAnimationCode(): Promise<void> {
  await copyText(generateAnimationCode());
}

function exportAnimation(): void {
  downloadText(
    `${safeFilename(animationName.value, "animation")}.js`,
    generateAnimationCode(),
  );
}

function getBufferViewBytes(
  data: ArrayBuffer,
  binaryStart: number,
  documentData: GlbDocument,
  accessorIndex: number,
  componentType: number,
  type: string,
): Uint8Array {
  const accessor = documentData.accessors?.[accessorIndex];
  const bufferView =
    accessor === undefined
      ? undefined
      : documentData.bufferViews?.[accessor.bufferView];
  if (
    !accessor ||
    !bufferView ||
    (bufferView.buffer ?? 0) !== 0 ||
    accessor.componentType !== componentType ||
    accessor.type !== type
  ) {
    throw new Error("A bundled model mesh has an unsupported GLB accessor.");
  }
  const elementSize = type === "VEC3" ? 12 : 2;
  const bufferOffset = bufferView.byteOffset ?? 0;
  const accessorOffset = accessor.byteOffset ?? 0;
  const byteLength = accessor.count * elementSize;
  if (
    accessorOffset < 0 ||
    accessorOffset + byteLength > bufferView.byteLength ||
    binaryStart + bufferOffset + accessorOffset + byteLength > data.byteLength
  ) {
    throw new Error("A bundled model mesh accessor is out of bounds.");
  }
  return new Uint8Array(
    data,
    binaryStart + bufferOffset + accessorOffset,
    byteLength,
  );
}

function loadMeshes(data: ArrayBuffer): MeshBuffers[] {
  const view = new DataView(data);
  if (
    data.byteLength < 28 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== data.byteLength
  ) {
    throw new Error("The bundled model is not a valid GLB 2.0 file.");
  }
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("The bundled model is missing its JSON chunk.");
  }
  const binaryHeaderOffset = 20 + jsonLength;
  if (binaryHeaderOffset + 8 > data.byteLength) {
    throw new Error("The bundled model JSON chunk is truncated.");
  }
  const documentData = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)).trim(),
  ) as GlbDocument;
  const binaryLength = view.getUint32(binaryHeaderOffset, true);
  const binaryStart = binaryHeaderOffset + 8;
  if (
    view.getUint32(binaryHeaderOffset + 4, true) !== 0x004e4942 ||
    binaryStart + binaryLength !== data.byteLength
  ) {
    throw new Error("The bundled model is missing its binary geometry data.");
  }
  if (!gl) {
    throw new Error("This browser does not support the WebGL model preview.");
  }

  const meshes: MeshBuffers[] = [];
  for (const node of documentData.nodes ?? []) {
    if (!node.name || node.mesh === undefined) continue;
    if (!(Object.values(NODE_NAMES) as string[]).includes(node.name)) {
      throw new Error(`Unexpected mesh node in bundled model: ${node.name}`);
    }
    const primitive = documentData.meshes?.[node.mesh]?.primitives?.[0];
    if (
      !primitive ||
      primitive.attributes.POSITION === undefined ||
      primitive.attributes.NORMAL === undefined ||
      primitive.indices === undefined
    ) {
      throw new Error(`The bundled model mesh "${node.name}" is incomplete.`);
    }
    const positionAccessor =
      documentData.accessors?.[primitive.attributes.POSITION];
    const normalAccessor =
      documentData.accessors?.[primitive.attributes.NORMAL];
    const indexAccessor = documentData.accessors?.[primitive.indices];
    if (
      !positionAccessor ||
      !normalAccessor ||
      !indexAccessor ||
      positionAccessor.count !== normalAccessor.count ||
      indexAccessor.componentType !== 5123 ||
      indexAccessor.type !== "SCALAR"
    ) {
      throw new Error(`The bundled model mesh "${node.name}" is malformed.`);
    }
    const positionBytes = getBufferViewBytes(
      data,
      binaryStart,
      documentData,
      primitive.attributes.POSITION,
      5126,
      "VEC3",
    );
    const normalBytes = getBufferViewBytes(
      data,
      binaryStart,
      documentData,
      primitive.attributes.NORMAL,
      5126,
      "VEC3",
    );
    const indexBytes = getBufferViewBytes(
      data,
      binaryStart,
      documentData,
      primitive.indices,
      5123,
      "SCALAR",
    );
    const positionBuffer = gl.createBuffer();
    const normalBuffer = gl.createBuffer();
    const indexBuffer = gl.createBuffer();
    if (!positionBuffer || !normalBuffer || !indexBuffer) {
      throw new Error("Could not allocate the bundled model's WebGL buffers.");
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(
        positionBytes.buffer,
        positionBytes.byteOffset,
        positionBytes.byteLength / Float32Array.BYTES_PER_ELEMENT,
      ),
      gl.STATIC_DRAW,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array(
        normalBytes.buffer,
        normalBytes.byteOffset,
        normalBytes.byteLength / Float32Array.BYTES_PER_ELEMENT,
      ),
      gl.STATIC_DRAW,
    );
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(
        indexBytes.buffer,
        indexBytes.byteOffset,
        indexBytes.byteLength / Uint16Array.BYTES_PER_ELEMENT,
      ),
      gl.STATIC_DRAW,
    );
    const translation = node.translation ?? [0, 0, 0];
    meshes.push({
      name: node.name as NodeName,
      translation: {
        x: translation[0] ?? 0,
        y: translation[1] ?? 0,
        z: translation[2] ?? 0,
      },
      positionBuffer,
      normalBuffer,
      indexBuffer,
      indexCount: indexAccessor.count,
    });
  }
  const meshNames = new Set(meshes.map((mesh) => mesh.name));
  if (
    !(Object.values(NODE_NAMES) as NodeName[]).every((name) =>
      meshNames.has(name),
    )
  ) {
    throw new Error(
      "The bundled model is missing one or more body mesh nodes.",
    );
  }
  return meshes;
}

async function loadBundledModel(): Promise<void> {
  if (!gl) {
    throw new Error("This browser does not support the WebGL model preview.");
  }
  modelProgram = createModelProgram(gl);
  const response = await fetch("assets/minecraft-player.glb");
  if (!response.ok) {
    throw new Error(
      `Could not load the bundled model (HTTP ${response.status}).`,
    );
  }
  modelMeshes = loadMeshes(await response.arrayBuffer());
  modelStatus.textContent =
    "Blank Blockbench Steve model loaded. Each body part is a separate mesh.";
  renderEditor();
}

document.querySelector("#addFrame")!.addEventListener("click", addFrame);
document
  .querySelector("#duplicateFrame")!
  .addEventListener("click", duplicateFrame);
document
  .querySelector("#deleteFrame")!
  .addEventListener("click", handleDeleteFrame);
document
  .querySelector("#playAnimation")!
  .addEventListener("click", playAnimation);
document
  .querySelector("#stopAnimation")!
  .addEventListener("click", stopAnimation);
document
  .querySelector("#copyCode")!
  .addEventListener(
    "click",
    () => void copyAnimationCode().catch((error) => alert(String(error))),
  );
document
  .querySelector("#exportCode")!
  .addEventListener("click", exportAnimation);
partSelect.addEventListener("change", renderEditor);
for (const axis of ["x", "y", "z"] as Axis[]) {
  positionInputs[axis].addEventListener("input", () =>
    updatePart(
      safePart(partSelect.value),
      "position",
      axis,
      Number(positionInputs[axis].value),
    ),
  );
  rotationInputs[axis].addEventListener("input", () =>
    updatePart(
      safePart(partSelect.value),
      "rotation",
      axis,
      Number(rotationInputs[axis].value),
    ),
  );
}
for (const input of [fpsInput, animationName])
  input.addEventListener("input", updateCode);
loopInput.addEventListener("change", updateCode);
document.querySelector("#resetPart")!.addEventListener("click", () => {
  const part = safePart(partSelect.value);
  frames[selectedFrame][part] = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
  };
  renderEditor();
});

let pointerX: number | undefined;
let pointerY: number | undefined;
canvas.addEventListener("pointerdown", (event) => {
  pointerX = event.clientX;
  pointerY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (pointerX === undefined || pointerY === undefined) return;
  cameraAzimuth -= (event.clientX - pointerX) * 0.01;
  cameraElevation = Math.max(
    -0.15,
    Math.min(1.25, cameraElevation + (event.clientY - pointerY) * 0.01),
  );
  pointerX = event.clientX;
  pointerY = event.clientY;
  renderCanvas();
});
canvas.addEventListener("pointerup", () => {
  pointerX = undefined;
  pointerY = undefined;
});
canvas.addEventListener("pointercancel", () => {
  pointerX = undefined;
  pointerY = undefined;
});
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    cameraDistance = Math.max(
      4,
      Math.min(16, cameraDistance + event.deltaY * 0.01),
    );
    renderCanvas();
  },
  { passive: false },
);
window.addEventListener("resize", renderCanvas);
window.addEventListener("beforeunload", stopAnimation);

void loadBundledModel().catch((error: unknown) => {
  modelStatus.textContent =
    error instanceof Error
      ? `Could not load the bundled Blockbench model: ${error.message}`
      : `Could not load the bundled Blockbench model: ${String(error)}`;
  console.error("Blockbench model loading failed.", error);
});
renderEditor();
