import { copyText, downloadText, safeFilename } from "./app.js";
import { initBmAi } from "./bmai.js";

export type CameraMode = "follow" | "path";
export type OffsetSpace = "target" | "world";
export type PreviewView = "world" | "pov";

export interface CutsceneApi {
  Keyframe: {
    duration: number;
    position: [number, number, number];
    lookAt: [number, number, number];
  };
  keyframes: CutsceneApi["Keyframe"][];
  selectedIndex: number;
  addKeyframe(): void;
  deleteKeyframe(): void;
  selectKeyframe(index: number): void;
  updateKeyframe(): void;
  generateCode(): string;
  renderTimeline(): void;
  exportCutsceneCode(): void;
  copyCutsceneCode(): Promise<void>;
}

type Vector3 = [number, number, number];
type Keyframe = { duration: number; position: Vector3; lookAt: Vector3 };

type BoxDef = {
  center: Vector3;
  size: Vector3;
  color: [number, number, number];
  alpha?: number;
};

type GpuMesh = {
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  colBuf: WebGLBuffer;
  count: number;
};

const timeline = document.querySelector<HTMLElement>("#cutsceneTimeline")!;
const codeField = document.querySelector<HTMLTextAreaElement>("#cutsceneCode")!;
const modeSelect = document.querySelector<HTMLSelectElement>("#cameraMode")!;
const followPanel = document.querySelector<HTMLElement>("#followSettings")!;
const pathPanel = document.querySelector<HTMLElement>("#pathSettings")!;
const pathTimelineWrap =
  document.querySelector<HTMLElement>("#pathTimelineWrap")!;
const targetIdInput =
  document.querySelector<HTMLInputElement>("#followTargetId")!;
const offsetInputs = [
  document.querySelector<HTMLInputElement>("#offsetX")!,
  document.querySelector<HTMLInputElement>("#offsetY")!,
  document.querySelector<HTMLInputElement>("#offsetZ")!,
] as const;
const offsetSpaceSelect =
  document.querySelector<HTMLSelectElement>("#offsetSpace")!;
const avoidTerrainInput =
  document.querySelector<HTMLInputElement>("#avoidTerrain")!;
const followTargetPosInputs = [
  document.querySelector<HTMLInputElement>("#followTargetX")!,
  document.querySelector<HTMLInputElement>("#followTargetY")!,
  document.querySelector<HTMLInputElement>("#followTargetZ")!,
] as const;
const followTargetYawInput =
  document.querySelector<HTMLInputElement>("#followTargetYaw")!;
const durationInput =
  document.querySelector<HTMLInputElement>("#cameraDuration")!;
const positionInputs = [
  document.querySelector<HTMLInputElement>("#cameraX")!,
  document.querySelector<HTMLInputElement>("#cameraY")!,
  document.querySelector<HTMLInputElement>("#cameraZ")!,
] as const;
const lookAtInputs = [
  document.querySelector<HTMLInputElement>("#lookAtX")!,
  document.querySelector<HTMLInputElement>("#lookAtY")!,
  document.querySelector<HTMLInputElement>("#lookAtZ")!,
] as const;
const previewCanvas =
  document.querySelector<HTMLCanvasElement>("#cameraPreview")!;
const overlayCanvas =
  document.querySelector<HTMLCanvasElement>("#cameraOverlay")!;
const overlayCtx = overlayCanvas.getContext("2d")!;
const previewTime = document.querySelector<HTMLElement>("#previewTime")!;
const previewHint = document.querySelector<HTMLElement>("#previewHint")!;
const previewButton =
  document.querySelector<HTMLButtonElement>("#playPreview")!;
const codeParseStatus =
  document.querySelector<HTMLElement>("#codeParseStatus");
const viewWorldBtn = document.querySelector<HTMLButtonElement>("#viewWorld")!;
const viewPovBtn = document.querySelector<HTMLButtonElement>("#viewPov")!;
const resetViewBtn = document.querySelector<HTMLButtonElement>("#resetView")!;

const gl = previewCanvas.getContext("webgl", {
  antialias: true,
  alpha: false,
});

type ParsedFollowCode = {
  mode: "follow";
  target: string;
  offset: Vector3;
  offsetSpace: OffsetSpace;
  avoidTerrain: boolean;
};
type ParsedPathKeyframe = {
  timeMs: number;
  position: Vector3;
  lookAt: Vector3;
};
type ParsedPathCode = {
  mode: "path";
  keyframes: ParsedPathKeyframe[];
};
type ParsedCameraCode = ParsedFollowCode | ParsedPathCode;

let activeParsedCode: ParsedCameraCode | null = null;
const FOLLOW_LOOP_SECONDS = 8;

let cameraMode: CameraMode = "follow";
let previewView: PreviewView = "world";
let keyframes: Keyframe[] = [
  { duration: 4, position: [0, 8, -12], lookAt: [0, 2, 0] },
  { duration: 4, position: [14, 10, 8], lookAt: [4, 2, 2] },
  { duration: 4, position: [-10, 6, 14], lookAt: [0, 2, 0] },
];
let selectedIndex = 0;
let previewProgress = 0;
let previewStartedAt = 0;
let previewAnimation = 0;

// World orbit camera
let orbitAzimuth = 0.72;
let orbitElevation = 0.42;
let orbitDistance = 28;
let orbitTarget: Vector3 = [0, 2, 0];

// Math helpers
function sub(a: Vector3, b: Vector3): Vector3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add(a: Vector3, b: Vector3): Vector3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a: Vector3, s: number): Vector3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function cross(a: Vector3, b: Vector3): Vector3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function normalize(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}
function dot(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function mulMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}
function lookAtMat(eye: Vector3, target: Vector3, upHint: Vector3): Float32Array {
  const fRaw = sub(target, eye);
  const f =
    Math.hypot(fRaw[0], fRaw[1], fRaw[2]) < 1e-4 ? ([0, 0, 1] as Vector3) : normalize(fRaw);
  const rRaw = cross(f, upHint);
  const r =
    Math.hypot(rRaw[0], rRaw[1], rRaw[2]) < 1e-4 ? ([1, 0, 0] as Vector3) : normalize(rRaw);
  const u = cross(r, f);
  return new Float32Array([
    r[0],
    u[0],
    -f[0],
    0,
    r[1],
    u[1],
    -f[1],
    0,
    r[2],
    u[2],
    -f[2],
    0,
    -dot(r, eye),
    -dot(u, eye),
    dot(f, eye),
    1,
  ]);
}
function perspectiveMat(fovRad: number, aspect: number): Float32Array {
  const f = 1 / Math.tan(fovRad / 2);
  const near = 0.2;
  const far = 260;
  return new Float32Array([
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
}
function projectPoint(
  p: Vector3,
  vp: Float32Array,
  width: number,
  height: number,
): [number, number, number] | null {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const z = vp[2] * p[0] + vp[6] * p[1] + vp[10] * p[2] + vp[14];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 0.1) return null;
  const ndcX = x / w;
  const ndcY = y / w;
  const ndcZ = z / w;
  if (ndcZ < -1.1 || ndcZ > 1.1) return null;
  return [(ndcX * 0.5 + 0.5) * width, (0.5 - ndcY * 0.5) * height, ndcZ];
}

// Build static voxel world geometry
function appendBox(
  positions: number[],
  normals: number[],
  colors: number[],
  box: BoxDef,
): void {
  const [cx, cy, cz] = box.center;
  const hx = box.size[0] / 2;
  const hy = box.size[1] / 2;
  const hz = box.size[2] / 2;
  const [cr, cg, cb] = box.color;
  const faces: { n: Vector3; verts: Vector3[]; shade: number }[] = [
    {
      n: [0, 1, 0],
      shade: 1.0,
      verts: [
        [cx - hx, cy + hy, cz - hz],
        [cx - hx, cy + hy, cz + hz],
        [cx + hx, cy + hy, cz + hz],
        [cx + hx, cy + hy, cz - hz],
      ],
    },
    {
      n: [0, -1, 0],
      shade: 0.52,
      verts: [
        [cx - hx, cy - hy, cz + hz],
        [cx - hx, cy - hy, cz - hz],
        [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy - hy, cz + hz],
      ],
    },
    {
      n: [0, 0, 1],
      shade: 0.86,
      verts: [
        [cx - hx, cy - hy, cz + hz],
        [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz],
        [cx - hx, cy + hy, cz + hz],
      ],
    },
    {
      n: [0, 0, -1],
      shade: 0.72,
      verts: [
        [cx + hx, cy - hy, cz - hz],
        [cx - hx, cy - hy, cz - hz],
        [cx - hx, cy + hy, cz - hz],
        [cx + hx, cy + hy, cz - hz],
      ],
    },
    {
      n: [1, 0, 0],
      shade: 0.8,
      verts: [
        [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz],
        [cx + hx, cy + hy, cz + hz],
      ],
    },
    {
      n: [-1, 0, 0],
      shade: 0.76,
      verts: [
        [cx - hx, cy - hy, cz - hz],
        [cx - hx, cy - hy, cz + hz],
        [cx - hx, cy + hy, cz + hz],
        [cx - hx, cy + hy, cz - hz],
      ],
    },
  ];
  for (const face of faces) {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const i of idx) {
      positions.push(face.verts[i][0], face.verts[i][1], face.verts[i][2]);
      normals.push(face.n[0], face.n[1], face.n[2]);
      colors.push(cr * face.shade, cg * face.shade, cb * face.shade);
    }
  }
}

function buildWorldBoxes(): BoxDef[] {
  const boxes: BoxDef[] = [];
  // Ground checkerboard platform (-20..20)
  for (let x = -20; x <= 20; x += 2) {
    for (let z = -20; z <= 20; z += 2) {
      const dist = Math.hypot(x - 10, z - 10);
      const isWater = x >= 8 && x <= 14 && z >= 6 && z <= 12 && dist < 5.2;
      const isPath = Math.abs(x) <= 2 && z >= -14 && z <= 14;
      const isAlt = (Math.floor((x + 20) / 2) + Math.floor((z + 20) / 2)) % 2 === 0;
      if (isWater) {
        boxes.push({
          center: [x, -0.3, z],
          size: [2, 0.6, 2],
          color: [0.18, 0.56, 0.88],
        });
      } else if (isPath) {
        boxes.push({
          center: [x, -0.5, z],
          size: [2, 1, 2],
          color: isAlt ? [0.68, 0.64, 0.56] : [0.62, 0.58, 0.5],
        });
      } else {
        boxes.push({
          center: [x, -0.5, z],
          size: [2, 1, 2],
          color: isAlt ? [0.33, 0.64, 0.34] : [0.29, 0.58, 0.31],
        });
      }
    }
  }

  // Rolling dirt/stone hill behind house
  boxes.push({ center: [-10, 0.5, 11], size: [8, 1, 8], color: [0.34, 0.62, 0.33] });
  boxes.push({ center: [-11, 1.5, 12], size: [6, 1, 6], color: [0.37, 0.67, 0.35] });
  boxes.push({ center: [-12, 2.5, 13], size: [4, 1, 4], color: [0.46, 0.5, 0.56] });

  // Cozy voxel cottage
  boxes.push({ center: [9, 2, -9], size: [6, 4, 6], color: [0.78, 0.62, 0.42] });
  boxes.push({ center: [9, 4.4, -9], size: [7, 0.8, 7], color: [0.58, 0.25, 0.2] });
  boxes.push({ center: [9, 5.1, -9], size: [5, 0.7, 5], color: [0.64, 0.28, 0.22] });
  boxes.push({ center: [9, 5.7, -9], size: [3, 0.6, 3], color: [0.7, 0.31, 0.24] });
  boxes.push({ center: [9, 1.1, -5.95], size: [1.3, 2.2, 0.15], color: [0.38, 0.24, 0.13] });
  boxes.push({ center: [7.2, 2.5, -5.95], size: [1.1, 1.1, 0.15], color: [0.58, 0.85, 0.98] });
  boxes.push({ center: [10.8, 2.5, -5.95], size: [1.1, 1.1, 0.15], color: [0.58, 0.85, 0.98] });

  // Stone pillar landmark on left
  boxes.push({ center: [-8, 1.5, -6], size: [2, 3, 2], color: [0.52, 0.56, 0.62] });
  boxes.push({ center: [-8, 3.5, -6], size: [1.4, 1, 1.4], color: [0.62, 0.66, 0.72] });
  boxes.push({ center: [-8, 4.4, -6], size: [0.8, 0.8, 0.8], color: [0.98, 0.84, 0.32] });

  // Trees
  const trees: [number, number][] = [
    [-12, -2],
    [-10, 4],
    [14, -1],
    [4, 14],
    [-4, -13],
  ];
  for (const [tx, tz] of trees) {
    boxes.push({ center: [tx, 1.5, tz], size: [1, 3, 1], color: [0.44, 0.28, 0.15] });
    boxes.push({ center: [tx, 3.4, tz], size: [3.2, 1.4, 3.2], color: [0.22, 0.52, 0.25] });
    boxes.push({ center: [tx, 4.5, tz], size: [2.2, 1.1, 2.2], color: [0.27, 0.61, 0.29] });
  }

  // Origin beacon marker
  boxes.push({ center: [0, 0.06, 0], size: [0.8, 0.12, 0.8], color: [0.35, 0.88, 0.75] });
  return boxes;
}

function getWorldSolidBoxes(): BoxDef[] {
  return buildWorldBoxes().filter((b) => b.center[1] >= 0.4);
}
const solidBoxes = getWorldSolidBoxes();

function segmentHitsWorld(from: Vector3, to: Vector3): Vector3 {
  const steps = 28;
  let lastClear = from;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = from[0] + (to[0] - from[0]) * t;
    const py = from[1] + (to[1] - from[1]) * t;
    const pz = from[2] + (to[2] - from[2]) * t;
    if (py < 0.4) return [px, 0.4, pz];
    for (const box of solidBoxes) {
      const hx = box.size[0] / 2 + 0.3;
      const hy = box.size[1] / 2 + 0.3;
      const hz = box.size[2] / 2 + 0.3;
      if (
        Math.abs(px - box.center[0]) <= hx &&
        Math.abs(py - box.center[1]) <= hy &&
        Math.abs(pz - box.center[2]) <= hz
      ) {
        return lastClear;
      }
    }
    lastClear = [px, py, pz];
  }
  return to;
}

let program: WebGLProgram | null = null;
let worldMesh: GpuMesh | null = null;

function compile(type: number, source: string): WebGLShader {
  if (!gl) throw new Error("WebGL unavailable");
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || "Shader compile error");
  }
  return sh;
}

function uploadMesh(boxes: BoxDef[]): GpuMesh {
  if (!gl) throw new Error("WebGL unavailable");
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  for (const box of boxes) appendBox(pos, norm, col, box);
  const posBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
  const normBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(norm), gl.STATIC_DRAW);
  const colBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(col), gl.STATIC_DRAW);
  return { posBuf, normBuf, colBuf, count: pos.length / 3 };
}

function initWebGL(): void {
  if (!gl) return;
  const vs = compile(
    gl.VERTEX_SHADER,
    `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      attribute vec3 aCol;
      uniform mat4 uVP;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying float vDist;
      void main() {
        vec4 worldPos = vec4(aPos, 1.0);
        gl_Position = uVP * worldPos;
        vNorm = aNorm;
        vCol = aCol;
        vDist = length(aPos.xz);
      }
    `,
  );
  const fs = compile(
    gl.FRAGMENT_SHADER,
    `
      precision mediump float;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying float vDist;
      void main() {
        vec3 n = normalize(vNorm);
        vec3 sun = normalize(vec3(0.45, 0.85, 0.35));
        float lit = 0.52 + max(dot(n, sun), 0.0) * 0.48;
        vec3 col = vCol * lit;
        float fog = clamp((vDist - 18.0) / 48.0, 0.0, 0.55);
        vec3 sky = vec3(0.42, 0.62, 0.88);
        gl_FragColor = vec4(mix(col, sky, fog), 1.0);
      }
    `,
  );
  program = gl.createProgram()!;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  worldMesh = uploadMesh(buildWorldBoxes());
}

function readCoordinates(inputs: readonly HTMLInputElement[]): Vector3 {
  return inputs.map((input) => Number(input.value) || 0) as Vector3;
}

function getFollowState(): {
  targetId: string;
  targetPos: Vector3;
  targetYawDeg: number;
  offset: Vector3;
  offsetSpace: OffsetSpace;
  avoidTerrain: boolean;
  cameraPos: Vector3;
  rawCameraPos: Vector3;
} {
  const targetId = targetIdInput.value.trim() || "targetId";
  const targetPos = readCoordinates(followTargetPosInputs);
  const targetYawDeg = Number(followTargetYawInput.value) || 0;
  const yaw = (targetYawDeg * Math.PI) / 180;
  const offset = readCoordinates(offsetInputs);
  const offsetSpace: OffsetSpace =
    offsetSpaceSelect.value === "world" ? "world" : "target";
  const avoidTerrain = avoidTerrainInput.checked;

  let worldOffset: Vector3 = [...offset];
  if (offsetSpace === "target") {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    worldOffset = [
      offset[0] * cos + offset[2] * sin,
      offset[1],
      -offset[0] * sin + offset[2] * cos,
    ];
  }
  const rawCameraPos = add(targetPos, worldOffset);
  const lookPoint: Vector3 = [targetPos[0], targetPos[1] + 1.4, targetPos[2]];
  const cameraPos = avoidTerrain
    ? segmentHitsWorld(lookPoint, rawCameraPos)
    : rawCameraPos;
  return {
    targetId,
    targetPos,
    targetYawDeg,
    offset,
    offsetSpace,
    avoidTerrain,
    cameraPos,
    rawCameraPos,
  };
}

function generateCode(): string {
  if (cameraMode === "follow") {
    const follow = getFollowState();
    const idToken = follow.targetId;
    return [
      'api.setClientOption(playerId, "gameCamera", {',
      '  mode: "follow",',
      `  target: ${idToken},`,
      `  offset: [${follow.offset.join(", ")}],`,
      `  offsetSpace: "${follow.offsetSpace}",`,
      `  avoidTerrain: ${follow.avoidTerrain}`,
      "});",
    ].join("\n");
  }

  let timeMs = 0;
  const path = keyframes.map((frame) => {
    const pathKeyframe = {
      timeMs,
      position: frame.position,
      lookAt: frame.lookAt,
    };
    timeMs += frame.duration * 1000;
    return pathKeyframe;
  });
  const lastFrame = keyframes[keyframes.length - 1];
  if (lastFrame) {
    path.push({
      timeMs,
      position: lastFrame.position,
      lookAt: lastFrame.lookAt,
    });
  }
  return [
    `const keyframes = ${JSON.stringify(path, null, 2)};`,
    "const transition = { outMs: 500, holdMs: 250, inMs: 600 };",
    "",
    'api.setClientOption(playerId, "gameCamera", {',
    '  mode: "path",',
    "  keyframes,",
    "  transition,",
    "  letterbox: true,",
    "  hideHud: true",
    "});",
    "",
    "// Call when the cutscene ends:",
    'api.setClientOption(playerId, "gameCamera", { mode: "default", transition });',
  ].join("\n");
}

function parseVector3Literal(src: string): Vector3 | null {
  const m = src.match(
    /\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/,
  );
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function parseGameCameraCode(code: string): {
  parsed: ParsedCameraCode | null;
  error: string | null;
} {
  if (!code.trim()) {
    return { parsed: null, error: "Code editor is empty." };
  }
  const modeMatch = code.match(/mode\s*:\s*["'](follow|path)["']/);
  if (!modeMatch) {
    return {
      parsed: null,
      error: 'Could not find mode: "follow" or mode: "path" in code.',
    };
  }
  const mode = modeMatch[1] as CameraMode;
  if (mode === "follow") {
    const targetMatch = code.match(/target\s*:\s*([A-Za-z0-9_'"$-]+)/);
    const offsetMatch = code.match(/offset\s*:\s*(\[[^\]]+\])/);
    const spaceMatch = code.match(/offsetSpace\s*:\s*["'](target|world)["']/);
    const avoidMatch = code.match(/avoidTerrain\s*:\s*(true|false)/);
    const offset = offsetMatch ? parseVector3Literal(offsetMatch[1]) : null;
    if (!offset) {
      return {
        parsed: null,
        error: "Could not parse offset: [x, y, z] in follow mode code.",
      };
    }
    return {
      parsed: {
        mode: "follow",
        target: targetMatch ? targetMatch[1] : "targetId",
        offset,
        offsetSpace: spaceMatch && spaceMatch[1] === "world" ? "world" : "target",
        avoidTerrain: avoidMatch ? avoidMatch[1] === "true" : true,
      },
      error: null,
    };
  }

  // Parse path mode keyframes array
  const kfArrayMatch = code.match(/keyframes\s*=\s*(\[[\s\S]*?\])\s*;/);
  const inlineKfMatch = code.match(/keyframes\s*:\s*(\[[\s\S]*?\])/);
  const rawArr = kfArrayMatch?.[1] ?? inlineKfMatch?.[1];
  if (!rawArr) {
    return {
      parsed: null,
      error: "Could not find keyframes array for path mode.",
    };
  }
  const parsedKfs: ParsedPathKeyframe[] = [];
  const objRegex = /\{[\s\S]*?\}/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRegex.exec(rawArr)) !== null) {
    const block = objMatch[0];
    const tMatch = block.match(/["']?timeMs["']?\s*:\s*(-?\d+(?:\.\d+)?)/);
    const pMatch = block.match(/["']?position["']?\s*:\s*(\[[^\]]+\])/);
    const lMatch = block.match(/["']?lookAt["']?\s*:\s*(\[[^\]]+\])/);
    const pos = pMatch ? parseVector3Literal(pMatch[1]) : null;
    const look = lMatch ? parseVector3Literal(lMatch[1]) : null;
    if (pos && look) {
      parsedKfs.push({
        timeMs: tMatch ? Number(tMatch[1]) : parsedKfs.length * 4000,
        position: pos,
        lookAt: look,
      });
    }
  }
  if (parsedKfs.length === 0) {
    return {
      parsed: null,
      error: "No valid { timeMs, position, lookAt } keyframes found in code.",
    };
  }
  parsedKfs.sort((a, b) => a.timeMs - b.timeMs);
  return { parsed: { mode: "path", keyframes: parsedKfs }, error: null };
}

function syncParsedFromCode(): void {
  const { parsed, error } = parseGameCameraCode(codeField.value);
  activeParsedCode = parsed;
  if (codeParseStatus) {
    if (error) {
      codeParseStatus.textContent = `Preview code issue: ${error}`;
      codeParseStatus.style.color = "#fda4af";
    } else if (parsed?.mode === "follow") {
      codeParseStatus.textContent = `Preview synced to code · follow (${parsed.target}), offset [${parsed.offset.join(", ")}], space "${parsed.offsetSpace}", avoidTerrain: ${parsed.avoidTerrain}`;
      codeParseStatus.style.color = "#6ee7b7";
    } else if (parsed?.mode === "path") {
      const secs = (parsed.keyframes[parsed.keyframes.length - 1].timeMs / 1000).toFixed(1);
      codeParseStatus.textContent = `Preview synced to code · path (${parsed.keyframes.length} keyframes, ${secs}s)`;
      codeParseStatus.style.color = "#6ee7b7";
    }
  }
}

function totalDuration(): number {
  if (activeParsedCode?.mode === "follow") {
    return FOLLOW_LOOP_SECONDS;
  }
  if (activeParsedCode?.mode === "path") {
    const last = activeParsedCode.keyframes[activeParsedCode.keyframes.length - 1];
    return Math.max(0.5, last ? last.timeMs / 1000 : 4);
  }
  if (cameraMode === "follow") return FOLLOW_LOOP_SECONDS;
  return keyframes.reduce((total, frame) => total + frame.duration, 0);
}

function sampleFollowWalk(time: number): { pos: Vector3; yawRad: number } {
  const basePos = readCoordinates(followTargetPosInputs);
  const baseYaw = ((Number(followTargetYawInput.value) || 0) * Math.PI) / 180;
  if (!previewAnimation && time === 0) {
    return { pos: basePos, yawRad: baseYaw };
  }
  // Smooth scenic walk loop around the voxel world
  const u = ((time % FOLLOW_LOOP_SECONDS) / FOLLOW_LOOP_SECONDS) * Math.PI * 2;
  const rx = 5.5;
  const rz = 7.0;
  const x = basePos[0] + Math.sin(u) * rx;
  const z = basePos[2] + (Math.cos(u) - 1) * rz * 0.5;
  const dx = Math.cos(u) * rx;
  const dz = -Math.sin(u) * rz * 0.5;
  return { pos: [x, basePos[1], z], yawRad: Math.atan2(dx, dz) };
}

function sampleParsedPath(
  kfs: ParsedPathKeyframe[],
  timeSec: number,
): { position: Vector3; lookAt: Vector3 } {
  const ms = timeSec * 1000;
  if (kfs.length === 1 || ms <= kfs[0].timeMs) {
    return { position: kfs[0].position, lookAt: kfs[0].lookAt };
  }
  const last = kfs[kfs.length - 1];
  if (ms >= last.timeMs) {
    return { position: last.position, lookAt: last.lookAt };
  }
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (ms >= a.timeMs && ms <= b.timeMs) {
      const t = (ms - a.timeMs) / Math.max(1, b.timeMs - a.timeMs);
      return {
        position: interpolate(a.position, b.position, t),
        lookAt: interpolate(a.lookAt, b.lookAt, t),
      };
    }
  }
  return { position: last.position, lookAt: last.lookAt };
}

function frameStartTime(index: number): number {
  return keyframes
    .slice(0, index)
    .reduce((total, frame) => total + frame.duration, 0);
}

function interpolate(from: Vector3, to: Vector3, amount: number): Vector3 {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ];
}

function samplePath(time: number): { position: Vector3; lookAt: Vector3 } {
  let startTime = 0;
  for (let index = 0; index < keyframes.length; index++) {
    const current = keyframes[index];
    const endTime = startTime + current.duration;
    if (time <= endTime || index === keyframes.length - 1) {
      const next = keyframes[Math.min(index + 1, keyframes.length - 1)];
      const amount =
        index === keyframes.length - 1
          ? 0
          : Math.max(0, Math.min(1, (time - startTime) / current.duration));
      return {
        position: interpolate(current.position, next.position, amount),
        lookAt: interpolate(current.lookAt, next.lookAt, amount),
      };
    }
    startTime = endTime;
  }
  return { position: keyframes[0].position, lookAt: keyframes[0].lookAt };
}

function drawDynamicBoxes(boxes: BoxDef[], vp: Float32Array): void {
  if (!gl || !program || boxes.length === 0) return;
  const mesh = uploadMesh(boxes);
  const aPos = gl.getAttribLocation(program, "aPos");
  const aNorm = gl.getAttribLocation(program, "aNorm");
  const aCol = gl.getAttribLocation(program, "aCol");
  const uVP = gl.getUniformLocation(program, "uVP");
  gl.uniformMatrix4fv(uVP, false, vp);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
  gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colBuf);
  gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  gl.deleteBuffer(mesh.posBuf);
  gl.deleteBuffer(mesh.normBuf);
  gl.deleteBuffer(mesh.colBuf);
}

function makeTargetFigureBoxes(pos: Vector3, yawRad: number): BoxDef[] {
  // Blocky target entity standing at pos
  const sin = Math.sin(yawRad);
  const cos = Math.cos(yawRad);
  const nose: Vector3 = [
    pos[0] + sin * 0.45,
    pos[1] + 1.65,
    pos[2] + cos * 0.45,
  ];
  return [
    { center: [pos[0], pos[1] + 0.45, pos[2]], size: [0.65, 0.9, 0.42], color: [0.22, 0.36, 0.72] },
    { center: [pos[0], pos[1] + 1.15, pos[2]], size: [0.85, 0.65, 0.46], color: [0.2, 0.78, 0.64] },
    { center: [pos[0], pos[1] + 1.72, pos[2]], size: [0.58, 0.58, 0.58], color: [0.94, 0.79, 0.65] },
    { center: nose, size: [0.18, 0.14, 0.18], color: [0.95, 0.98, 1.0] },
  ];
}

function makeCameraRigBoxes(pos: Vector3): BoxDef[] {
  return [
    { center: pos, size: [0.85, 0.55, 0.85], color: [0.96, 0.97, 1.0] },
    { center: [pos[0], pos[1] + 0.36, pos[2]], size: [0.45, 0.24, 0.45], color: [0.36, 0.48, 0.96] },
  ];
}

function drawPreview(time: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = Math.max(1, previewCanvas.clientWidth || 720);
  const cssH = Math.max(1, previewCanvas.clientHeight || 380);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (previewCanvas.width !== w || previewCanvas.height !== h) {
    previewCanvas.width = w;
    previewCanvas.height = h;
  }
  if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
    overlayCanvas.width = w;
    overlayCanvas.height = h;
  }
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlayCtx.clearRect(0, 0, cssW, cssH);

  let camPos: Vector3;
  let targetPos: Vector3;
  let targetEntityPos: Vector3;
  let targetYawRad = 0;
  let renderMode: CameraMode = activeParsedCode?.mode ?? cameraMode;

  if (activeParsedCode?.mode === "follow") {
    const walk = sampleFollowWalk(time);
    targetEntityPos = walk.pos;
    targetYawRad = walk.yawRad;
    let worldOffset: Vector3 = [...activeParsedCode.offset];
    if (activeParsedCode.offsetSpace === "target") {
      const cos = Math.cos(walk.yawRad);
      const sin = Math.sin(walk.yawRad);
      worldOffset = [
        activeParsedCode.offset[0] * cos + activeParsedCode.offset[2] * sin,
        activeParsedCode.offset[1],
        -activeParsedCode.offset[0] * sin + activeParsedCode.offset[2] * cos,
      ];
    }
    const rawCam = add(walk.pos, worldOffset);
    targetPos = [walk.pos[0], walk.pos[1] + 1.4, walk.pos[2]];
    camPos = activeParsedCode.avoidTerrain
      ? segmentHitsWorld(targetPos, rawCam)
      : rawCam;
  } else if (activeParsedCode?.mode === "path") {
    const sample = sampleParsedPath(activeParsedCode.keyframes, time);
    camPos = sample.position;
    targetPos = sample.lookAt;
    targetEntityPos = sample.lookAt;
  } else if (cameraMode === "follow") {
    const follow = getFollowState();
    camPos = follow.cameraPos;
    targetEntityPos = follow.targetPos;
    targetPos = [follow.targetPos[0], follow.targetPos[1] + 1.4, follow.targetPos[2]];
    targetYawRad = (follow.targetYawDeg * Math.PI) / 180;
  } else {
    const sample = samplePath(time);
    camPos = sample.position;
    targetPos = sample.lookAt;
    targetEntityPos = sample.lookAt;
  }

  let eye: Vector3;
  let lookAt: Vector3;
  if (previewView === "pov") {
    eye = camPos;
    lookAt = targetPos;
  } else {
    const horiz = Math.cos(orbitElevation) * orbitDistance;
    eye = [
      orbitTarget[0] + Math.sin(orbitAzimuth) * horiz,
      orbitTarget[1] + Math.sin(orbitElevation) * orbitDistance,
      orbitTarget[2] + Math.cos(orbitAzimuth) * horiz,
    ];
    lookAt = orbitTarget;
  }

  const vp = mulMat4(
    perspectiveMat((52 * Math.PI) / 180, cssW / cssH),
    lookAtMat(eye, lookAt, [0, 1, 0]),
  );

  if (gl && program && worldMesh) {
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.32, 0.52, 0.82, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);

    const aPos = gl.getAttribLocation(program, "aPos");
    const aNorm = gl.getAttribLocation(program, "aNorm");
    const aCol = gl.getAttribLocation(program, "aCol");
    const uVP = gl.getUniformLocation(program, "uVP");
    gl.enableVertexAttribArray(aPos);
    gl.enableVertexAttribArray(aNorm);
    gl.enableVertexAttribArray(aCol);
    gl.uniformMatrix4fv(uVP, false, vp);

    gl.bindBuffer(gl.ARRAY_BUFFER, worldMesh.posBuf);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, worldMesh.normBuf);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, worldMesh.colBuf);
    gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, worldMesh.count);

    const dynamic: BoxDef[] = [
      ...makeTargetFigureBoxes(targetEntityPos, targetYawRad),
    ];
    if (previewView === "world") {
      dynamic.push(...makeCameraRigBoxes(camPos));
    }
    drawDynamicBoxes(dynamic, vp);
  }

  // 2D Overlay: path lines, frustum cone, labels, letterbox
  if (previewView === "world") {
    if (renderMode === "path") {
      const displayKfs =
        activeParsedCode?.mode === "path"
          ? activeParsedCode.keyframes
          : keyframes;
      const projected = displayKfs.map((f) => projectPoint(f.position, vp, cssW, cssH));
      overlayCtx.beginPath();
      let started = false;
      projected.forEach((p) => {
        if (!p) return;
        if (!started) {
          overlayCtx.moveTo(p[0], p[1]);
          started = true;
        } else {
          overlayCtx.lineTo(p[0], p[1]);
        }
      });
      overlayCtx.strokeStyle = "#8b9cff";
      overlayCtx.lineWidth = 2;
      overlayCtx.setLineDash([6, 4]);
      overlayCtx.stroke();
      overlayCtx.setLineDash([]);

      displayKfs.forEach((f, idx) => {
        const p = projectPoint(f.position, vp, cssW, cssH);
        if (!p) return;
        overlayCtx.beginPath();
        overlayCtx.arc(p[0], p[1], idx === selectedIndex ? 6 : 4, 0, Math.PI * 2);
        overlayCtx.fillStyle = idx === selectedIndex ? "#fbbf24" : "#818cf8";
        overlayCtx.fill();
        overlayCtx.fillStyle = "#ffffff";
        overlayCtx.font = "bold 10px system-ui";
        overlayCtx.fillText(`K${idx + 1}`, p[0] + 8, p[1] - 4);
      });
    }

    // Frustum cone from camera to target
    const pCam = projectPoint(camPos, vp, cssW, cssH);
    const pTgt = projectPoint(targetPos, vp, cssW, cssH);
    if (pCam && pTgt) {
      const forward = normalize(sub(targetPos, camPos));
      const right = normalize(cross(forward, [0, 1, 0]));
      const up = cross(right, forward);
      const dist = Math.min(Math.hypot(...sub(targetPos, camPos)), 18);
      const halfW = dist * 0.3;
      const halfH = dist * 0.19;
      const tip = add(camPos, scale(forward, dist));
      const corners: Vector3[] = [
        add(add(tip, scale(right, -halfW)), scale(up, halfH)),
        add(add(tip, scale(right, halfW)), scale(up, halfH)),
        add(add(tip, scale(right, halfW)), scale(up, -halfH)),
        add(add(tip, scale(right, -halfW)), scale(up, -halfH)),
      ];
      overlayCtx.strokeStyle = "#a5b4fcbb";
      overlayCtx.lineWidth = 1.4;
      for (const c of corners) {
        const pc = projectPoint(c, vp, cssW, cssH);
        if (!pc) continue;
        overlayCtx.beginPath();
        overlayCtx.moveTo(pCam[0], pCam[1]);
        overlayCtx.lineTo(pc[0], pc[1]);
        overlayCtx.stroke();
      }
      overlayCtx.beginPath();
      overlayCtx.moveTo(pCam[0], pCam[1]);
      overlayCtx.lineTo(pTgt[0], pTgt[1]);
      overlayCtx.strokeStyle = "#6ee7b7cc";
      overlayCtx.setLineDash([4, 4]);
      overlayCtx.stroke();
      overlayCtx.setLineDash([]);

      overlayCtx.fillStyle = "#0b1020cc";
      overlayCtx.fillRect(pCam[0] + 10, pCam[1] - 18, 56, 17);
      overlayCtx.fillStyle = "#f8fafc";
      overlayCtx.font = "600 10px system-ui";
      overlayCtx.fillText("Camera", pCam[0] + 16, pCam[1] - 6);

      overlayCtx.fillStyle = "#0b1020cc";
      overlayCtx.fillRect(pTgt[0] + 10, pTgt[1] - 18, 50, 17);
      overlayCtx.fillStyle = "#6ee7b7";
      overlayCtx.fillText("Target", pTgt[0] + 16, pTgt[1] - 6);
    }
  } else {
    // Letterbox bars for Camera POV
    overlayCtx.fillStyle = "#050811";
    overlayCtx.fillRect(0, 0, cssW, 20);
    overlayCtx.fillRect(0, cssH - 20, cssW, 20);
    // Subtle center reticle
    overlayCtx.strokeStyle = "#6ee7b788";
    overlayCtx.lineWidth = 1.5;
    overlayCtx.beginPath();
    overlayCtx.moveTo(cssW / 2 - 8, cssH / 2);
    overlayCtx.lineTo(cssW / 2 + 8, cssH / 2);
    overlayCtx.moveTo(cssW / 2, cssH / 2 - 8);
    overlayCtx.lineTo(cssW / 2, cssH / 2 + 8);
    overlayCtx.stroke();
  }

  // HUD readout
  overlayCtx.fillStyle = "#0b1020bb";
  overlayCtx.fillRect(10, previewView === "pov" ? 26 : 10, 310, 42);
  overlayCtx.fillStyle = "#eaf0ff";
  overlayCtx.font = "600 12px system-ui";
  overlayCtx.fillText(
    `gameCamera · ${cameraMode} (${previewView === "pov" ? "Camera POV" : "World view"})`,
    18,
    previewView === "pov" ? 43 : 27,
  );
  overlayCtx.fillStyle = "#cbd5e1";
  overlayCtx.font = "11px ui-monospace, monospace";
  overlayCtx.fillText(
    `cam [${camPos.map((n) => n.toFixed(1)).join(", ")}] -> tgt [${targetPos.map((n) => n.toFixed(1)).join(", ")}]`,
    18,
    previewView === "pov" ? 60 : 44,
  );
}

function updatePreviewTime(time: number): void {
  previewTime.textContent = `${time.toFixed(1)} / ${totalDuration().toFixed(1)} seconds`;
}

function syncModeUi(): void {
  const isFollow = cameraMode === "follow";
  followPanel.hidden = !isFollow;
  pathPanel.hidden = isFollow;
  pathTimelineWrap.hidden = isFollow;
  // Play camera preview is ALWAYS visible and driven by the code!
  previewButton.hidden = false;
  previewHint.textContent =
    previewView === "world"
      ? "Drag to orbit the 3D world; scroll to zoom. Edit the gameCamera code directly and click Play camera preview to run it."
      : "Showing live view from the camera position defined by your code.";
  viewWorldBtn.classList.toggle("secondary", previewView !== "world");
  viewPovBtn.classList.toggle("secondary", previewView !== "pov");
}

function refresh(): void {
  syncModeUi();
  codeField.value = generateCode();
  syncParsedFromCode();
  drawPreview(previewProgress);
  updatePreviewTime(previewProgress);
}

function updateKeyframe(): void {
  const current = keyframes[selectedIndex];
  if (!current) return;
  stopPreview();
  current.duration = Math.max(0.1, Number(durationInput.value) || 0.1);
  current.position = readCoordinates(positionInputs);
  current.lookAt = readCoordinates(lookAtInputs);
  renderTimeline();
  previewProgress = frameStartTime(selectedIndex);
  refresh();
}

function loadSelected(): void {
  const current = keyframes[selectedIndex];
  if (!current) return;
  stopPreview();
  durationInput.value = String(current.duration);
  positionInputs.forEach(
    (input, index) => (input.value = String(current.position[index])),
  );
  lookAtInputs.forEach(
    (input, index) => (input.value = String(current.lookAt[index])),
  );
  renderTimeline();
  previewProgress = frameStartTime(selectedIndex);
  refresh();
}

function renderTimeline(): void {
  timeline.replaceChildren();
  keyframes.forEach((frame, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `keyframe${index === selectedIndex ? " selected" : ""}`;
    button.innerHTML = `<strong>Keyframe ${index + 1}</strong><br><small>${frame.duration}s · cam [${frame.position.join(", ")}]</small>`;
    button.addEventListener("click", () => selectKeyframe(index));
    timeline.append(button);
  });
  updatePreviewTime(previewProgress);
}

function selectKeyframe(index: number): void {
  if (index < 0 || index >= keyframes.length) return;
  selectedIndex = index;
  loadSelected();
}
function makeKeyframe(): Keyframe {
  const previous = keyframes[selectedIndex] ?? keyframes[keyframes.length - 1];
  return {
    duration: 4,
    position: [...previous.position],
    lookAt: [...previous.lookAt],
  };
}
function addKeyframe(): void {
  const previous = keyframes[selectedIndex] ?? makeKeyframe();
  keyframes.splice(selectedIndex + 1, 0, {
    duration: previous.duration,
    position: [...previous.position],
    lookAt: [...previous.lookAt],
  });
  selectKeyframe(selectedIndex + 1);
}
function deleteKeyframe(): void {
  if (keyframes.length <= 1) {
    keyframes[0] = makeKeyframe();
    selectedIndex = 0;
  } else {
    keyframes.splice(selectedIndex, 1);
    selectedIndex = Math.min(selectedIndex, keyframes.length - 1);
  }
  loadSelected();
}

async function copyCutsceneCode(): Promise<void> {
  await copyText(generateCode());
}
function exportCutsceneCode(): void {
  downloadText(
    `${safeFilename("cutscene", "cutscene")}.js`,
    generateCode(),
    "text/javascript",
  );
}

function stopPreview(): void {
  if (previewAnimation) window.cancelAnimationFrame(previewAnimation);
  previewAnimation = 0;
  previewButton.innerHTML =
    '<i class="fa-solid fa-play"></i> Play camera preview';
}

function playPreview(now = performance.now()): void {
  syncParsedFromCode();
  const dur = totalDuration();
  if (previewProgress >= dur) previewProgress = 0;
  previewStartedAt = now - previewProgress * 1000;
  previewButton.innerHTML = '<i class="fa-solid fa-stop"></i> Stop preview';
  const tick = (timestamp: number): void => {
    const currentDur = totalDuration();
    previewProgress = Math.min(
      currentDur,
      (timestamp - previewStartedAt) / 1000,
    );
    drawPreview(previewProgress);
    updatePreviewTime(previewProgress);
    if (previewProgress >= currentDur) {
      stopPreview();
      return;
    }
    previewAnimation = window.requestAnimationFrame(tick);
  };
  previewAnimation = window.requestAnimationFrame(tick);
}

// Orbit controls
let dragX: number | null = null;
let dragY: number | null = null;
overlayCanvas.addEventListener("pointerdown", (e) => {
  if (previewView !== "world") return;
  dragX = e.clientX;
  dragY = e.clientY;
  overlayCanvas.setPointerCapture(e.pointerId);
});
overlayCanvas.addEventListener("pointermove", (e) => {
  if (dragX === null || dragY === null || previewView !== "world") return;
  orbitAzimuth -= (e.clientX - dragX) * 0.008;
  orbitElevation = Math.max(
    0.05,
    Math.min(1.4, orbitElevation + (e.clientY - dragY) * 0.008),
  );
  dragX = e.clientX;
  dragY = e.clientY;
  drawPreview(previewProgress);
});
overlayCanvas.addEventListener("pointerup", () => {
  dragX = null;
  dragY = null;
});
overlayCanvas.addEventListener("pointercancel", () => {
  dragX = null;
  dragY = null;
});
overlayCanvas.addEventListener(
  "wheel",
  (e) => {
    if (previewView !== "world") return;
    e.preventDefault();
    orbitDistance = Math.max(8, Math.min(72, orbitDistance + e.deltaY * 0.02));
    drawPreview(previewProgress);
  },
  { passive: false },
);

// Events
modeSelect.addEventListener("change", () => {
  stopPreview();
  cameraMode = modeSelect.value === "path" ? "path" : "follow";
  refresh();
});
for (const el of [
  targetIdInput,
  ...offsetInputs,
  offsetSpaceSelect,
  avoidTerrainInput,
  ...followTargetPosInputs,
  followTargetYawInput,
]) {
  el.addEventListener("input", refresh);
  el.addEventListener("change", refresh);
}
for (const input of [durationInput, ...positionInputs, ...lookAtInputs]) {
  input.addEventListener("input", updateKeyframe);
  input.addEventListener("change", updateKeyframe);
}
document.querySelector("#addKeyframe")!.addEventListener("click", addKeyframe);
document
  .querySelector("#deleteKeyframe")!
  .addEventListener("click", deleteKeyframe);
document.querySelector("#copyCutsceneCode")!.addEventListener("click", () => {
  void copyCutsceneCode();
});
document
  .querySelector("#exportCutsceneCode")!
  .addEventListener("click", exportCutsceneCode);
previewButton.addEventListener("click", () => {
  if (previewAnimation) {
    stopPreview();
    return;
  }
  playPreview();
});
viewWorldBtn.addEventListener("click", () => {
  previewView = "world";
  refresh();
});
viewPovBtn.addEventListener("click", () => {
  previewView = "pov";
  refresh();
});
resetViewBtn.addEventListener("click", () => {
  orbitAzimuth = 0.72;
  orbitElevation = 0.42;
  orbitDistance = 28;
  orbitTarget = [0, 2, 0];
  previewView = "world";
  refresh();
});
codeField.addEventListener("input", () => {
  syncParsedFromCode();
  drawPreview(previewProgress);
  updatePreviewTime(previewProgress);
});
window.addEventListener("resize", () => drawPreview(previewProgress));
window.addEventListener("beforeunload", stopPreview);

initBmAi({
  page: "cutscene",
  title: "BM AI — Cutscene Debugger",
  placeholder: "Ask BM AI to test or fix your gameCamera code…",
  getCode: () => codeField.value,
  applyCode: (fixed) => {
    codeField.value = fixed;
    syncParsedFromCode();
    drawPreview(previewProgress);
    updatePreviewTime(previewProgress);
  },
});

initWebGL();
loadSelected();
