import { copyText, downloadText, safeFilename } from "./app.js";
import {
  initBlockbenchConverter,
  type ConvertedAnimation,
} from "./bbconverter.js";
import { initBmAi } from "./bmai.js";

type PartName =
  | "Head"
  | "Body"
  | "LeftArm"
  | "RightArm"
  | "LeftLeg"
  | "RightLeg";
type Axis = "x" | "y" | "z";
type TransformKind = "position" | "rotation";
type Vector = Record<Axis, number>;
type Transform = Record<TransformKind, Vector>;
type Pose = Record<PartName, Transform>;

export type GlbNodeName =
  | "head"
  | "body"
  | "left_arm"
  | "right_arm"
  | "left_leg"
  | "right_leg";
export type NodeName =
  | "HeadMesh"
  | "TorsoNode"
  | "ArmLeftMesh"
  | "ArmRightMesh"
  | "LegLeftMesh"
  | "LegRightMesh";
export type Point = [number, number, number];
export type LoopModeSchema = boolean | "hold-on-last-frame";

type BoneKeyframe = {
  id: number;
  time: number; // seconds
  position: Point;
  rotation: Point; // radians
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
  name: GlbNodeName;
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
const GLB_NODE_NAMES: Record<PartName, GlbNodeName> = {
  Head: "head",
  Body: "body",
  LeftArm: "left_arm",
  RightArm: "right_arm",
  LeftLeg: "left_leg",
  RightLeg: "right_leg",
};
const NODE_NAMES: Record<PartName, NodeName> = {
  Head: "HeadMesh",
  Body: "TorsoNode",
  LeftArm: "ArmLeftMesh",
  RightArm: "ArmRightMesh",
  LeftLeg: "LegLeftMesh",
  RightLeg: "LegRightMesh",
};

const canvas = document.querySelector<HTMLCanvasElement>("#animationCanvas")!;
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
const durationInput =
  document.querySelector<HTMLInputElement>("#animDurationMs")!;
const animationName =
  document.querySelector<HTMLInputElement>("#animationName")!;
const loopInput = document.querySelector<HTMLSelectElement>("#loopMode")!;
const snapSelect = document.querySelector<HTMLSelectElement>("#timelineSnap")!;
const zoomInput = document.querySelector<HTMLInputElement>("#timelineZoom")!;
const timeReadout =
  document.querySelector<HTMLElement>("#timelineTimeReadout")!;
const timelineHeaders =
  document.querySelector<HTMLElement>("#timelineHeaders")!;
const timelineScroll = document.querySelector<HTMLElement>("#timelineScroll")!;
const timelineTracks = document.querySelector<HTMLElement>("#timelineTracks")!;
const timelineRuler = document.querySelector<HTMLElement>("#timelineRuler")!;
const playheadEl = document.querySelector<HTMLElement>("#timelinePlayhead")!;
const playBtn = document.querySelector<HTMLButtonElement>("#playAnimation")!;
const stopBtn = document.querySelector<HTMLButtonElement>("#stopAnimation")!;
const jumpStartBtn = document.querySelector<HTMLButtonElement>("#jumpStart")!;
const addKfBtn = document.querySelector<HTMLButtonElement>("#addKeyframeBtn")!;
const delKfBtn =
  document.querySelector<HTMLButtonElement>("#deleteKeyframeBtn")!;
const dupKfBtn =
  document.querySelector<HTMLButtonElement>("#duplicateKeyframeBtn")!;
const clearAnimBtn =
  document.querySelector<HTMLButtonElement>("#clearTimelineBtn")!;

const gl = canvas.getContext("webgl", { antialias: true, alpha: false });

let nextKfId = 1;
let durationMs = 500;
let playheadSec = 0;
let playing = false;
let rafId = 0;
let lastFrameTs = 0;
let selectedPart: PartName = "RightArm";
let selectedKfId: number | null = null;
const expandedParts = new Set<PartName>(["Head", "RightArm"]);

let tracks: Record<PartName, BoneKeyframe[]> = {
  Head: [
    { id: nextKfId++, time: 0.0, position: [0, 0, 0], rotation: [0, 0, 0] },
    { id: nextKfId++, time: 0.25, position: [0, 0, 0], rotation: [0, 0, 0.1] },
  ],
  Body: [
    { id: nextKfId++, time: 0.0, position: [0, 0, 0], rotation: [0, 0, 0] },
  ],
  LeftArm: [],
  RightArm: [
    { id: nextKfId++, time: 0.0, position: [0, 0, 0], rotation: [0, 0, 2.5] },
    { id: nextKfId++, time: 0.25, position: [0, 0, 0], rotation: [0, 0, 3.0] },
    { id: nextKfId++, time: 0.5, position: [0, 0, 0], rotation: [0, 0, 2.5] },
  ],
  LeftLeg: [],
  RightLeg: [],
};
selectedKfId = tracks.RightArm[0].id;
partSelect.value = selectedPart;

let modelProgram: WebGLProgram | null = null;
let modelMeshes: MeshBuffers[] = [];
let cameraAzimuth = Math.PI * 0.18;
let cameraElevation = 0.22;
let cameraDistance = 7.4;

function durationSec(): number {
  return Math.max(0.05, durationMs / 1000);
}

function pxPerSecond(): number {
  return Math.max(120, Number(zoomInput.value) || 460);
}

function snapTime(time: number): number {
  const clamped = Math.max(0, Math.min(durationSec(), time));
  const step = Number(snapSelect.value) || 0;
  if (step <= 0) return Number(clamped.toFixed(4));
  return Number(
    Math.max(0, Math.min(durationSec(), Math.round(clamped / step) * step)).toFixed(4),
  );
}

function sortTrack(part: PartName): void {
  tracks[part].sort((a, b) => a.time - b.time);
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function sampleTrack(part: PartName, time: number): Transform {
  const list = tracks[part];
  if (list.length === 0) {
    return {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    };
  }
  if (time <= list[0].time || list.length === 1) {
    const k = list[0];
    return {
      position: { x: k.position[0], y: k.position[1], z: k.position[2] },
      rotation: { x: k.rotation[0], y: k.rotation[1], z: k.rotation[2] },
    };
  }
  const last = list[list.length - 1];
  if (time >= last.time) {
    return {
      position: { x: last.position[0], y: last.position[1], z: last.position[2] },
      rotation: { x: last.rotation[0], y: last.rotation[1], z: last.rotation[2] },
    };
  }
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = Math.max(1e-6, b.time - a.time);
      const t = (time - a.time) / span;
      const p = lerpPoint(a.position, b.position, t);
      const r = lerpPoint(a.rotation, b.rotation, t);
      return {
        position: { x: p[0], y: p[1], z: p[2] },
        rotation: { x: r[0], y: r[1], z: r[2] },
      };
    }
  }
  return {
    position: { x: last.position[0], y: last.position[1], z: last.position[2] },
    rotation: { x: last.rotation[0], y: last.rotation[1], z: last.rotation[2] },
  };
}

function samplePose(time: number): Pose {
  const pose = {} as Pose;
  for (const part of PARTS) pose[part] = sampleTrack(part, time);
  return pose;
}

function formatNumber(value: number): string {
  const formatted = Number(value.toFixed(4)).toString();
  return formatted.includes(".") ? formatted : `${formatted}.0`;
}

function formatPoint(point: Point): string {
  return `[${point.map(formatNumber).join(", ")}]`;
}

function generateAnimationCode(): string {
  const dur = durationSec();
  const loopVal: LoopModeSchema =
    loopInput.value === "true"
      ? true
      : loopInput.value === "hold-on-last-frame"
        ? "hold-on-last-frame"
        : false;
  const loop =
    typeof loopVal === "string" ? JSON.stringify(loopVal) : String(loopVal);

  const activeParts = PARTS.filter((part) => tracks[part].length > 0);
  const lines = [
    "api.animateEntity(",
    "  myId,",
    "  {",
    `    animationDurationMs: ${Math.round(durationMs)},`,
    `    loop: ${loop},`,
    "    nodeAnimations: {",
  ];
  activeParts.forEach((part, partIdx) => {
    sortTrack(part);
    const nodeName = NODE_NAMES[part];
    lines.push(`      ${nodeName}: {`);
    lines.push("        timeline: [");
    tracks[part].forEach((kf, kfIdx) => {
      const tf = Math.max(0, Math.min(1, kf.time / dur));
      const comma = kfIdx === tracks[part].length - 1 ? "" : ",";
      lines.push(
        `          { timeFraction: ${formatNumber(tf)}, position: ${formatPoint(kf.position)}, rotation: ${formatPoint(kf.rotation)} }${comma}`,
      );
    });
    lines.push("        ]");
    lines.push(`      }${partIdx === activeParts.length - 1 ? "" : ","}`);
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

function updateInspectorFromPlayhead(): void {
  const transform = sampleTrack(selectedPart, playheadSec);
  for (const axis of ["x", "y", "z"] as Axis[]) {
    positionInputs[axis].value = String(Number(transform.position[axis].toFixed(4)));
    rotationInputs[axis].value = String(Number(transform.rotation[axis].toFixed(4)));
  }
  const tf = playheadSec / durationSec();
  timeReadout.textContent = `${playheadSec.toFixed(2)}s / ${durationSec().toFixed(2)}s · tf ${tf.toFixed(2)}`;
  frameStatus.textContent = `${NODE_NAMES[selectedPart]} selected · t=${playheadSec.toFixed(2)}s (tf ${tf.toFixed(2)})`;
}

function findKeyframeById(
  id: number | null,
): { part: PartName; kf: BoneKeyframe; index: number } | null {
  if (id === null) return null;
  for (const part of PARTS) {
    const index = tracks[part].findIndex((k) => k.id === id);
    if (index >= 0) return { part, kf: tracks[part][index], index };
  }
  return null;
}

function upsertKeyframeAtPlayhead(part: PartName): BoneKeyframe {
  const t = snapTime(playheadSec);
  const existing = tracks[part].find((k) => Math.abs(k.time - t) < 0.005);
  if (existing) return existing;
  const sampled = sampleTrack(part, t);
  const kf: BoneKeyframe = {
    id: nextKfId++,
    time: t,
    position: [sampled.position.x, sampled.position.y, sampled.position.z],
    rotation: [sampled.rotation.x, sampled.rotation.y, sampled.rotation.z],
  };
  tracks[part].push(kf);
  sortTrack(part);
  return kf;
}

function updateSelectedTransform(
  property: TransformKind,
  axis: Axis,
  value: number,
): void {
  const clean = Number.isFinite(value) ? value : 0;
  const found = findKeyframeById(selectedKfId);
  const target =
    found && found.part === selectedPart && Math.abs(found.kf.time - playheadSec) < 0.015
      ? found.kf
      : upsertKeyframeAtPlayhead(selectedPart);
  selectedKfId = target.id;
  const axisIndex = axis === "x" ? 0 : axis === "y" ? 1 : 2;
  target[property][axisIndex] = clean;
  sortTrack(selectedPart);
  renderTimeline();
  renderCanvas();
  updateCode();
}

function addKeyframeAt(part: PartName, timeSec?: number): void {
  if (timeSec !== undefined) playheadSec = snapTime(timeSec);
  selectedPart = part;
  partSelect.value = part;
  const kf = upsertKeyframeAtPlayhead(part);
  selectedKfId = kf.id;
  frameError.textContent = "";
  renderAll();
}

function duplicateSelectedKeyframe(): void {
  const found = findKeyframeById(selectedKfId);
  if (!found) {
    addKeyframeAt(selectedPart);
    return;
  }
  const offset = Math.max(0.05, Number(snapSelect.value) || 0.1);
  const newTime = snapTime(Math.min(durationSec(), found.kf.time + offset));
  const kf: BoneKeyframe = {
    id: nextKfId++,
    time: newTime,
    position: [...found.kf.position],
    rotation: [...found.kf.rotation],
  };
  tracks[found.part].push(kf);
  sortTrack(found.part);
  selectedKfId = kf.id;
  playheadSec = kf.time;
  renderAll();
}

function deleteSelectedKeyframe(): void {
  const found = findKeyframeById(selectedKfId);
  if (!found) {
    frameError.textContent = "Select a diamond keyframe on the timeline to delete.";
    return;
  }
  tracks[found.part].splice(found.index, 1);
  const fallback = tracks[found.part][Math.min(found.index, tracks[found.part].length - 1)];
  selectedKfId = fallback ? fallback.id : null;
  frameError.textContent = "";
  renderAll();
}

function updatePlayheadPosition(): void {
  const px = pxPerSecond();
  playheadEl.style.left = `${Math.round(playheadSec * px)}px`;
  const tf = playheadSec / durationSec();
  timeReadout.textContent = `${playheadSec.toFixed(2)}s / ${durationSec().toFixed(2)}s · tf ${tf.toFixed(2)}`;
}

function renderTimeline(): void {
  const dur = durationSec();
  const px = pxPerSecond();
  const trackWidth = Math.max(520, Math.round(dur * px) + 80);

  timelineRuler.style.width = `${trackWidth}px`;
  timelineTracks.style.width = `${trackWidth}px`;

  // Render ruler ticks
  timelineRuler.replaceChildren();
  const tickStep = px >= 380 ? 0.1 : px >= 220 ? 0.25 : 0.5;
  for (let t = 0; t <= dur + 1e-4; t += tickStep) {
    const rounded = Number(t.toFixed(3));
    const major =
      Math.abs(rounded) < 1e-4 ||
      Math.abs(rounded - dur) < 0.005 ||
      Math.abs(rounded - dur / 2) < 0.005 ||
      Math.abs(rounded % 0.5) < 0.005;
    const tick = document.createElement("div");
    tick.className = `bb-tl-tick${major ? " major" : ""}`;
    tick.style.left = `${Math.round(rounded * px)}px`;
    if (major) {
      const label = document.createElement("span");
      const tf = rounded / dur;
      label.textContent = `${rounded.toFixed(2)}s (${tf.toFixed(1)})`;
      tick.append(label);
    }
    timelineRuler.append(tick);
  }

  // Render bone headers & tracks
  timelineHeaders.replaceChildren();
  timelineTracks.replaceChildren();

  const attachTrackRow = (
    part: PartName,
    kind: "bone" | "position" | "rotation",
  ): void => {
    const header = document.createElement("div");
    header.className = `bb-tl-header-row${kind !== "bone" ? " sub" : ""}${part === selectedPart && kind === "bone" ? " selected" : ""}`;

    const left = document.createElement("div");
    left.className = "bb-tl-label";
    if (kind === "bone") {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "bb-tl-caret";
      toggle.textContent = expandedParts.has(part) ? "▾" : "▸";
      toggle.title = "Expand Position / Rotation channels";
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        if (expandedParts.has(part)) expandedParts.delete(part);
        else expandedParts.add(part);
        renderTimeline();
      });
      const nameBtn = document.createElement("span");
      nameBtn.textContent = NODE_NAMES[part];
      nameBtn.title = `${part} (${NODE_NAMES[part]})`;
      left.append(toggle, nameBtn);

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "bb-tl-add";
      addBtn.title = `Add keyframe on ${NODE_NAMES[part]} at playhead`;
      addBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        addKeyframeAt(part);
      });
      header.append(left, addBtn);
      header.addEventListener("click", () => {
        selectedPart = part;
        partSelect.value = part;
        renderAll();
      });
    } else {
      left.textContent = kind === "position" ? "Position" : "Rotation";
      header.append(left);
    }
    timelineHeaders.append(header);

    const row = document.createElement("div");
    row.className = `bb-tl-track-row${kind !== "bone" ? " sub" : ""}${part === selectedPart && kind === "bone" ? " selected" : ""}`;
    row.style.width = `${trackWidth}px`;

    // Vertical guide lines
    for (let t = 0; t <= dur + 1e-4; t += tickStep) {
      const guide = document.createElement("div");
      guide.className = "bb-tl-gridline";
      guide.style.left = `${Math.round(t * px)}px`;
      row.append(guide);
    }

    // Active duration end marker
    const endMark = document.createElement("div");
    endMark.className = "bb-tl-endmark";
    endMark.style.left = `${Math.round(dur * px)}px`;
    row.append(endMark);

    // Double-click track to drop keyframe
    row.addEventListener("dblclick", (e) => {
      const rect = timelineTracks.getBoundingClientRect();
      const x = e.clientX - rect.left;
      addKeyframeAt(part, x / px);
    });

    // Render diamond keyframes
    for (const kf of tracks[part]) {
      const diamond = document.createElement("button");
      diamond.type = "button";
      diamond.className = `bb-tl-kf${kf.id === selectedKfId ? " selected" : ""}${kind === "position" ? " pos" : kind === "rotation" ? " rot" : ""}`;
      diamond.style.left = `${Math.round(kf.time * px)}px`;
      diamond.title = `${NODE_NAMES[part]} @ ${kf.time.toFixed(2)}s (tf ${(kf.time / dur).toFixed(2)})\npos [${kf.position.join(", ")}]\nrot [${kf.rotation.join(", ")}]`;

      diamond.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        stopAnimation();
        selectedPart = part;
        partSelect.value = part;
        selectedKfId = kf.id;
        playheadSec = kf.time;
        updateInspectorFromPlayhead();
        renderCanvas();
        updatePlayheadPosition();

        const startX = e.clientX;
        const origTime = kf.time;
        diamond.setPointerCapture(e.pointerId);

        const onMove = (ev: PointerEvent): void => {
          const dx = ev.clientX - startX;
          kf.time = snapTime(origTime + dx / px);
          playheadSec = kf.time;
          diamond.style.left = `${Math.round(kf.time * px)}px`;
          updatePlayheadPosition();
          updateInspectorFromPlayhead();
          renderCanvas();
          updateCode();
        };
        const onUp = (): void => {
          diamond.removeEventListener("pointermove", onMove);
          diamond.removeEventListener("pointerup", onUp);
          diamond.removeEventListener("pointercancel", onUp);
          sortTrack(part);
          renderAll();
        };
        diamond.addEventListener("pointermove", onMove);
        diamond.addEventListener("pointerup", onUp);
        diamond.addEventListener("pointercancel", onUp);
      });

      row.append(diamond);
    }

    timelineTracks.append(row);
  };

  for (const part of PARTS) {
    attachTrackRow(part, "bone");
    if (expandedParts.has(part)) {
      attachTrackRow(part, "position");
      attachTrackRow(part, "rotation");
    }
  }

  updatePlayheadPosition();
}

// ---------- WebGL Preview (assets/minecraft-player.glb) ----------
function subtract(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: Point, b: Point): Point {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function normalize(v: Point): Point {
  const len = Math.hypot(...v) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}
function multiplyMatrices(a: Float32Array, b: Float32Array): Float32Array {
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
function createViewProjection(eye: Point, aspect: number): Float32Array {
  const target: Point = [0, 1.9, 0];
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
function modelCamera(): Point {
  const horizontal = Math.cos(cameraElevation) * cameraDistance;
  return [
    Math.sin(cameraAzimuth) * horizontal,
    1.9 + Math.sin(cameraElevation) * cameraDistance,
    Math.cos(cameraAzimuth) * horizontal,
  ];
}
function compileShader(
  context: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = context.createShader(type);
  if (!shader) throw new Error("Could not initialize shader.");
  context.shaderSource(shader, source);
  context.compileShader(shader);
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    const msg = context.getShaderInfoLog(shader) || "unknown shader error";
    context.deleteShader(shader);
    throw new Error(msg);
  }
  return shader;
}
function createModelProgram(context: WebGLRenderingContext): WebGLProgram {
  const vs = compileShader(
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
  const fs = compileShader(
    context,
    context.FRAGMENT_SHADER,
    `
      precision mediump float;
      uniform vec4 uColor;
      varying vec3 vNormal;
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 light = normalize(vec3(-0.4, 0.8, 0.55));
        float shade = 0.36 + max(dot(normal, light), 0.0) * 0.64;
        gl_FragColor = vec4(uColor.rgb * shade, uColor.a);
      }
    `,
  );
  const program = context.createProgram()!;
  context.attachShader(program, vs);
  context.attachShader(program, fs);
  context.linkProgram(program);
  return program;
}
function modelMatrix(mesh: MeshBuffers, pose: Transform): Float32Array {
  const x = pose.rotation.x;
  const y = pose.rotation.y;
  const z = pose.rotation.z;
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
  gl.clearColor(0.055, 0.08, 0.13, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.useProgram(modelProgram);

  const eye = modelCamera();
  const vp = createViewProjection(eye, width / height);
  const uVP = gl.getUniformLocation(modelProgram, "uViewProjection")!;
  const uModel = gl.getUniformLocation(modelProgram, "uModel")!;
  const uColor = gl.getUniformLocation(modelProgram, "uColor")!;
  const aPos = gl.getAttribLocation(modelProgram, "aPosition");
  const aNorm = gl.getAttribLocation(modelProgram, "aNormal");
  gl.uniformMatrix4fv(uVP, false, vp);
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aNorm);

  const pose = samplePose(playheadSec);
  const activeGlbNode = GLB_NODE_NAMES[selectedPart];
  for (const mesh of modelMeshes) {
    const part = PARTS.find((p) => GLB_NODE_NAMES[p] === mesh.name)!;
    gl.uniformMatrix4fv(uModel, false, modelMatrix(mesh, pose[part]));
    const selected = mesh.name === activeGlbNode;
    gl.uniform4f(
      uColor,
      selected ? 0.42 : 0.68,
      selected ? 0.87 : 0.74,
      selected ? 0.64 : 0.85,
      1,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }
}

function renderAll(): void {
  updateInspectorFromPlayhead();
  renderCanvas();
  renderTimeline();
  updateCode();
}

function stopAnimation(): void {
  playing = false;
  if (rafId) window.cancelAnimationFrame(rafId);
  rafId = 0;
  playBtn.innerHTML = '<i class="fa-solid fa-play"></i> Play';
}

function playAnimation(): void {
  if (playing) {
    stopAnimation();
    return;
  }
  playing = true;
  playBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause';
  if (playheadSec >= durationSec()) playheadSec = 0;
  lastFrameTs = performance.now();
  const tick = (now: number): void => {
    if (!playing) return;
    const dt = (now - lastFrameTs) / 1000;
    lastFrameTs = now;
    playheadSec += dt;
    if (playheadSec >= durationSec()) {
      if (loopInput.value === "true") {
        playheadSec %= durationSec();
      } else {
        playheadSec = durationSec();
        updatePlayheadPosition();
        updateInspectorFromPlayhead();
        renderCanvas();
        stopAnimation();
        return;
      }
    }
    updatePlayheadPosition();
    updateInspectorFromPlayhead();
    renderCanvas();
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);
}

function getBufferViewBytes(
  data: ArrayBuffer,
  binaryStart: number,
  doc: GlbDocument,
  accessorIndex: number,
  componentType: number,
  type: string,
): Uint8Array {
  const acc = doc.accessors?.[accessorIndex];
  const bv = acc ? doc.bufferViews?.[acc.bufferView] : undefined;
  if (!acc || !bv || acc.componentType !== componentType || acc.type !== type) {
    throw new Error("Unsupported GLB accessor.");
  }
  const size = type === "VEC3" ? 12 : 2;
  const offset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  return new Uint8Array(data, binaryStart + offset, acc.count * size);
}

function loadMeshes(data: ArrayBuffer): MeshBuffers[] {
  const view = new DataView(data);
  const jsonLength = view.getUint32(12, true);
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)).trim(),
  ) as GlbDocument;
  const binaryStart = 20 + jsonLength + 8;
  if (!gl) throw new Error("WebGL unavailable.");
  const meshes: MeshBuffers[] = [];
  for (const node of doc.nodes ?? []) {
    if (!node.name || node.mesh === undefined) continue;
    const prim = doc.meshes?.[node.mesh]?.primitives?.[0];
    if (
      !prim ||
      prim.attributes.POSITION === undefined ||
      prim.attributes.NORMAL === undefined ||
      prim.indices === undefined
    ) {
      continue;
    }
    const posBytes = getBufferViewBytes(data, binaryStart, doc, prim.attributes.POSITION, 5126, "VEC3");
    const normBytes = getBufferViewBytes(data, binaryStart, doc, prim.attributes.NORMAL, 5126, "VEC3");
    const idxBytes = getBufferViewBytes(data, binaryStart, doc, prim.indices, 5123, "SCALAR");
    const posBuf = gl.createBuffer()!;
    const normBuf = gl.createBuffer()!;
    const idxBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(posBytes.buffer, posBytes.byteOffset, posBytes.byteLength / 4), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normBytes.buffer, normBytes.byteOffset, normBytes.byteLength / 4), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxBytes.buffer, idxBytes.byteOffset, idxBytes.byteLength / 2), gl.STATIC_DRAW);
    const t = node.translation ?? [0, 0, 0];
    meshes.push({
      name: node.name as GlbNodeName,
      translation: { x: t[0] ?? 0, y: t[1] ?? 0, z: t[2] ?? 0 },
      positionBuffer: posBuf,
      normalBuffer: normBuf,
      indexBuffer: idxBuf,
      indexCount: doc.accessors![prim.indices].count,
    });
  }
  return meshes;
}

async function loadBundledModel(): Promise<void> {
  if (!gl) throw new Error("WebGL unavailable.");
  modelProgram = createModelProgram(gl);
  const res = await fetch("assets/minecraft-player.glb");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  modelMeshes = loadMeshes(await res.arrayBuffer());
  modelStatus.textContent =
    "Loaded assets/minecraft-player.glb · Bloxd bone nodes ready.";
  renderAll();
}

// Scrub ruler playhead
let scrubbing = false;
function scrubFromEvent(e: PointerEvent): void {
  const rect = timelineRuler.getBoundingClientRect();
  playheadSec = snapTime((e.clientX - rect.left) / pxPerSecond());
  updatePlayheadPosition();
  updateInspectorFromPlayhead();
  renderCanvas();
}
timelineRuler.addEventListener("pointerdown", (e) => {
  stopAnimation();
  scrubbing = true;
  timelineRuler.setPointerCapture(e.pointerId);
  scrubFromEvent(e);
});
timelineRuler.addEventListener("pointermove", (e) => {
  if (scrubbing) scrubFromEvent(e);
});
timelineRuler.addEventListener("pointerup", () => {
  scrubbing = false;
});
timelineRuler.addEventListener("pointercancel", () => {
  scrubbing = false;
});

// Events
playBtn.addEventListener("click", playAnimation);
stopBtn.addEventListener("click", () => {
  stopAnimation();
  playheadSec = 0;
  renderAll();
});
jumpStartBtn.addEventListener("click", () => {
  stopAnimation();
  playheadSec = 0;
  renderAll();
});
addKfBtn.addEventListener("click", () => addKeyframeAt(selectedPart));
dupKfBtn.addEventListener("click", duplicateSelectedKeyframe);
delKfBtn.addEventListener("click", deleteSelectedKeyframe);
clearAnimBtn.addEventListener("click", () => {
  stopAnimation();
  for (const part of PARTS) tracks[part] = [];
  selectedKfId = null;
  playheadSec = 0;
  renderAll();
});
durationInput.addEventListener("change", () => {
  durationMs = Math.max(50, Math.min(60000, Number(durationInput.value) || 500));
  durationInput.value = String(durationMs);
  const dur = durationSec();
  for (const part of PARTS) {
    for (const kf of tracks[part]) kf.time = Math.min(dur, kf.time);
  }
  playheadSec = Math.min(dur, playheadSec);
  renderAll();
});
zoomInput.addEventListener("input", renderTimeline);
snapSelect.addEventListener("change", renderTimeline);
loopInput.addEventListener("change", updateCode);
animationName.addEventListener("input", updateCode);
partSelect.addEventListener("change", () => {
  selectedPart = partSelect.value as PartName;
  renderAll();
});
for (const axis of ["x", "y", "z"] as Axis[]) {
  positionInputs[axis].addEventListener("input", () =>
    updateSelectedTransform("position", axis, Number(positionInputs[axis].value)),
  );
  rotationInputs[axis].addEventListener("input", () =>
    updateSelectedTransform("rotation", axis, Number(rotationInputs[axis].value)),
  );
}
document.querySelector("#resetPart")!.addEventListener("click", () => {
  const kf = upsertKeyframeAtPlayhead(selectedPart);
  kf.position = [0, 0, 0];
  kf.rotation = [0, 0, 0];
  selectedKfId = kf.id;
  renderAll();
});
document.querySelector("#copyCode")!.addEventListener("click", () => {
  void copyText(generateAnimationCode());
});
document.querySelector("#exportCode")!.addEventListener("click", () => {
  downloadText(
    `${safeFilename(animationName.value, "animation")}.js`,
    generateAnimationCode(),
  );
});

// Keep playhead scrolled nicely if needed
void timelineScroll;

// Orbit controls for 3D preview
let pxDrag: number | undefined;
let pyDrag: number | undefined;
canvas.addEventListener("pointerdown", (e) => {
  pxDrag = e.clientX;
  pyDrag = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (pxDrag === undefined || pyDrag === undefined) return;
  cameraAzimuth -= (e.clientX - pxDrag) * 0.01;
  cameraElevation = Math.max(
    -0.25,
    Math.min(1.3, cameraElevation + (e.clientY - pyDrag) * 0.01),
  );
  pxDrag = e.clientX;
  pyDrag = e.clientY;
  renderCanvas();
});
canvas.addEventListener("pointerup", () => {
  pxDrag = undefined;
  pyDrag = undefined;
});
canvas.addEventListener("pointercancel", () => {
  pxDrag = undefined;
  pyDrag = undefined;
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    cameraDistance = Math.max(3.5, Math.min(15, cameraDistance + e.deltaY * 0.01));
    renderCanvas();
  },
  { passive: false },
);
window.addEventListener("resize", renderCanvas);
window.addEventListener("beforeunload", stopAnimation);

function loadConvertedIntoTimeline(anim: ConvertedAnimation): void {
  stopAnimation();
  durationMs = Math.max(50, Math.min(60000, Math.round(anim.durationMs || 500)));
  durationInput.value = String(durationMs);
  loopInput.value =
    typeof anim.loop === "string" ? anim.loop : String(anim.loop);
  animationName.value = safeFilename(anim.name, "converted_animation");

  for (const part of PARTS) tracks[part] = [];
  const dur = durationSec();
  let firstKfId: number | null = null;
  let firstPart: PartName | null = null;

  for (const bone of anim.bones) {
    const part = PARTS.find(
      (p) =>
        NODE_NAMES[p].toLowerCase() === bone.boneName.toLowerCase() ||
        GLB_NODE_NAMES[p].toLowerCase() === bone.originalName.toLowerCase(),
    );
    if (!part) continue;
    expandedParts.add(part);
    for (const kf of bone.keyframes) {
      const id = nextKfId++;
      tracks[part].push({
        id,
        time: Number((kf.timeFraction * dur).toFixed(4)),
        position: [...kf.position],
        rotation: [...kf.rotation],
      });
      if (firstKfId === null) {
        firstKfId = id;
        firstPart = part;
      }
    }
    sortTrack(part);
  }
  if (firstPart) {
    selectedPart = firstPart;
    partSelect.value = firstPart;
  }
  selectedKfId = firstKfId;
  playheadSec = 0;
  frameError.textContent = "";
  renderAll();
}

initBlockbenchConverter({
  onSendToTimeline: loadConvertedIntoTimeline,
});

// Smooth scroll to #timeline or #convert on load if hash is present
if (window.location.hash === "#timeline" || window.location.hash === "#convert") {
  const targetId = window.location.hash.slice(1);
  window.setTimeout(() => {
    document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth" });
  }, 120);
}

initBmAi({
  page: "animation",
  title: "BM AI — Animation Checker",
  placeholder: "Ask BM AI to test or fix your animateEntity code…",
  getCode: () => {
    const bbOut = document.querySelector<HTMLTextAreaElement>("#bbJsOutput");
    if (window.location.hash === "#convert" && bbOut?.value.trim()) {
      return bbOut.value;
    }
    return codeField.value;
  },
  applyCode: (fixed) => {
    const bbOut = document.querySelector<HTMLTextAreaElement>("#bbJsOutput");
    if (window.location.hash === "#convert" && bbOut) {
      bbOut.value = fixed;
    } else {
      codeField.value = fixed;
    }
  },
  getContext: () => {
    const bbIn = document.querySelector<HTMLTextAreaElement>("#bbJsonInput");
    const bbOut = document.querySelector<HTMLTextAreaElement>("#bbJsOutput");
    const parts = [
      `Animation name: ${animationName.value || "animation"}`,
      `Duration: ${durationMs}ms, Loop: ${loopInput.value}`,
      `Active bone: ${NODE_NAMES[selectedPart]}`,
    ];
    if (bbOut?.value.trim()) {
      parts.push(`Converter JS output present (${bbOut.value.length} chars)`);
    }
    if (bbIn?.value.trim()) {
      parts.push(`Blockbench JSON input present (${bbIn.value.length} chars)`);
    }
    return parts.join("\n");
  },
});

void loadBundledModel().catch((error: unknown) => {
  modelStatus.textContent =
    error instanceof Error
      ? `Could not load assets/minecraft-player.glb: ${error.message}`
      : `Could not load assets/minecraft-player.glb: ${String(error)}`;
});
renderAll();
