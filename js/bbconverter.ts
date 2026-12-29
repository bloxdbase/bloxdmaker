import { copyText, downloadText, safeFilename } from "./app.js";

export type ConvertedPoint = [number, number, number];
export type ConvertedKeyframe = {
  timeFraction: number;
  position: ConvertedPoint;
  rotation: ConvertedPoint;
  scale?: ConvertedPoint;
};
export type ConvertedBoneTimeline = {
  boneName: string;
  originalName: string;
  keyframes: ConvertedKeyframe[];
};
export type ConvertedAnimation = {
  name: string;
  durationMs: number;
  loop: boolean | "hold-on-last-frame";
  bones: ConvertedBoneTimeline[];
};

export interface ParsedAnimationEntry {
  name: string;
  data: ConvertedAnimation;
}

export interface ConvertOptions {
  entityId: string;
  mapBloxdBones: boolean;
  degreesToRadians: boolean;
  positionScale: number;
  invertRotX: boolean;
  invertRotY: boolean;
  invertRotZ: boolean;
  invertPosX: boolean;
  includeScale: boolean;
  argA: number;
  argB: number;
}

const BLOXD_BONE_MAP: Record<string, string> = {
  head: "HeadMesh",
  headmesh: "HeadMesh",
  body: "TorsoNode",
  torso: "TorsoNode",
  torsonode: "TorsoNode",
  leftarm: "ArmLeftMesh",
  left_arm: "ArmLeftMesh",
  armleft: "ArmLeftMesh",
  arm_left: "ArmLeftMesh",
  armleftmesh: "ArmLeftMesh",
  rightarm: "ArmRightMesh",
  right_arm: "ArmRightMesh",
  armright: "ArmRightMesh",
  arm_right: "ArmRightMesh",
  armrightmesh: "ArmRightMesh",
  leftleg: "LegLeftMesh",
  left_leg: "LegLeftMesh",
  legleft: "LegLeftMesh",
  leg_left: "LegLeftMesh",
  legleftmesh: "LegLeftMesh",
  rightleg: "LegRightMesh",
  right_leg: "LegRightMesh",
  legright: "LegRightMesh",
  leg_right: "LegRightMesh",
  legrightmesh: "LegRightMesh",
};

export function mapBoneName(raw: string, mapBloxdBones: boolean): string {
  if (!mapBloxdBones) return raw;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (
    BLOXD_BONE_MAP[key] ??
    BLOXD_BONE_MAP[key.replace(/_/g, "")] ??
    raw
  );
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const parsed = Number(v.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseVector(raw: unknown, fallback: ConvertedPoint): ConvertedPoint | null {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [toNum(raw[0], fallback[0]), toNum(raw[1], fallback[1]), toNum(raw[2], fallback[2])];
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("vector" in obj) return parseVector(obj.vector, fallback);
    if ("post" in obj) return parseVector(obj.post, fallback);
    if ("pre" in obj) return parseVector(obj.pre, fallback);
    if ("x" in obj || "y" in obj || "z" in obj) {
      return [toNum(obj.x, fallback[0]), toNum(obj.y, fallback[1]), toNum(obj.z, fallback[2])];
    }
  }
  return null;
}

function parseLoop(raw: unknown): boolean | "hold-on-last-frame" {
  if (raw === true || raw === "loop") return true;
  if (raw === "hold_on_last_frame" || raw === "hold-on-last-frame" || raw === "hold") {
    return "hold-on-last-frame";
  }
  return false;
}

function lerpVec(a: ConvertedPoint, b: ConvertedPoint, t: number): ConvertedPoint {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function sampleChannel(
  map: Map<number, ConvertedPoint>,
  time: number,
  fallback: ConvertedPoint,
): ConvertedPoint {
  if (map.size === 0) return [...fallback];
  const entries = Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  if (time <= entries[0][0] || entries.length === 1) return [...entries[0][1]];
  const last = entries[entries.length - 1];
  if (time >= last[0]) return [...last[1]];
  for (let i = 0; i < entries.length - 1; i++) {
    const [t0, v0] = entries[i];
    const [t1, v1] = entries[i + 1];
    if (time >= t0 && time <= t1) {
      const f = (time - t0) / Math.max(1e-6, t1 - t0);
      return lerpVec(v0, v1, f);
    }
  }
  return [...last[1]];
}

function parseChannelMap(raw: unknown, fallback: ConvertedPoint): Map<number, ConvertedPoint> {
  const map = new Map<number, ConvertedPoint>();
  if (!raw) return map;
  const directVec = parseVector(raw, fallback);
  if (directVec) {
    map.set(0, directVec);
    return map;
  }
  if (typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const t = Number(k);
      if (!Number.isFinite(t)) continue;
      const vec = parseVector(v, fallback);
      if (vec) map.set(t, vec);
    }
  }
  return map;
}

function transformPoint(
  vec: ConvertedPoint,
  kind: "position" | "rotation" | "scale",
  opts: ConvertOptions,
): ConvertedPoint {
  if (kind === "scale") return [vec[0], vec[1], vec[2]];
  if (kind === "position") {
    return [
      vec[0] * opts.positionScale * (opts.invertPosX ? -1 : 1),
      vec[1] * opts.positionScale,
      vec[2] * opts.positionScale,
    ];
  }
  const factor = opts.degreesToRadians ? Math.PI / 180 : 1;
  return [
    vec[0] * factor * (opts.invertRotX ? -1 : 1),
    vec[1] * factor * (opts.invertRotY ? -1 : 1),
    vec[2] * factor * (opts.invertRotZ ? -1 : 1),
  ];
}

function buildBoneTimeline(
  originalName: string,
  posMap: Map<number, ConvertedPoint>,
  rotMap: Map<number, ConvertedPoint>,
  scaleMap: Map<number, ConvertedPoint>,
  durationSec: number,
  opts: ConvertOptions,
): ConvertedBoneTimeline {
  const timesSet = new Set<number>([0]);
  for (const t of posMap.keys()) timesSet.add(t);
  for (const t of rotMap.keys()) timesSet.add(t);
  if (opts.includeScale) {
    for (const t of scaleMap.keys()) timesSet.add(t);
  }
  const times = Array.from(timesSet).sort((a, b) => a - b);
  const keyframes: ConvertedKeyframe[] = times.map((t) => {
    const tf = durationSec > 0 ? Math.max(0, Math.min(1, t / durationSec)) : 0;
    const kf: ConvertedKeyframe = {
      timeFraction: tf,
      position: transformPoint(sampleChannel(posMap, t, [0, 0, 0]), "position", opts),
      rotation: transformPoint(sampleChannel(rotMap, t, [0, 0, 0]), "rotation", opts),
    };
    if (opts.includeScale && scaleMap.size > 0) {
      kf.scale = transformPoint(sampleChannel(scaleMap, t, [1, 1, 1]), "scale", opts);
    }
    return kf;
  });
  return {
    boneName: mapBoneName(originalName, opts.mapBloxdBones),
    originalName,
    keyframes,
  };
}

function parseBedrockAnimObject(
  name: string,
  animObj: Record<string, unknown>,
  opts: ConvertOptions,
): ConvertedAnimation {
  const bonesRaw =
    animObj.bones && typeof animObj.bones === "object"
      ? (animObj.bones as Record<string, Record<string, unknown>>)
      : {};
  let maxTime = toNum(animObj.animation_length, 0);

  const collected: {
    bone: string;
    pos: Map<number, ConvertedPoint>;
    rot: Map<number, ConvertedPoint>;
    scale: Map<number, ConvertedPoint>;
  }[] = [];

  for (const [bone, channels] of Object.entries(bonesRaw)) {
    if (!channels || typeof channels !== "object") continue;
    const pos = parseChannelMap(channels.position, [0, 0, 0]);
    const rot = parseChannelMap(channels.rotation, [0, 0, 0]);
    const scale = parseChannelMap(channels.scale, [1, 1, 1]);
    for (const t of [...pos.keys(), ...rot.keys(), ...scale.keys()]) {
      if (t > maxTime) maxTime = t;
    }
    collected.push({ bone, pos, rot, scale });
  }

  const durationSec = Math.max(0.05, maxTime);
  const bones = collected.map((c) =>
    buildBoneTimeline(c.bone, c.pos, c.rot, c.scale, durationSec, opts),
  );
  return {
    name,
    durationMs: Math.round(durationSec * 1000),
    loop: parseLoop(animObj.loop),
    bones,
  };
}

function parseBbmodelAnimations(
  doc: Record<string, unknown>,
  opts: ConvertOptions,
): ParsedAnimationEntry[] {
  const arr = Array.isArray(doc.animations) ? doc.animations : [];
  const entries: ParsedAnimationEntry[] = [];
  for (const rawAnim of arr) {
    if (!rawAnim || typeof rawAnim !== "object") continue;
    const anim = rawAnim as Record<string, unknown>;
    const name = typeof anim.name === "string" ? anim.name : `animation_${entries.length + 1}`;
    const animators =
      anim.animators && typeof anim.animators === "object"
        ? (anim.animators as Record<string, Record<string, unknown>>)
        : {};
    let maxTime = toNum(anim.length, 0);
    const collected: {
      bone: string;
      pos: Map<number, ConvertedPoint>;
      rot: Map<number, ConvertedPoint>;
      scale: Map<number, ConvertedPoint>;
    }[] = [];
    for (const animator of Object.values(animators)) {
      if (!animator || typeof animator !== "object") continue;
      const bone = typeof animator.name === "string" ? animator.name : "bone";
      const kfs = Array.isArray(animator.keyframes) ? animator.keyframes : [];
      const pos = new Map<number, ConvertedPoint>();
      const rot = new Map<number, ConvertedPoint>();
      const scale = new Map<number, ConvertedPoint>();
      for (const rawKf of kfs) {
        if (!rawKf || typeof rawKf !== "object") continue;
        const kf = rawKf as Record<string, unknown>;
        const t = toNum(kf.time, 0);
        if (t > maxTime) maxTime = t;
        const channel = String(kf.channel || "");
        const dp = Array.isArray(kf.data_points) ? kf.data_points[0] : null;
        if (!dp) continue;
        if (channel === "position") {
          const v = parseVector(dp, [0, 0, 0]);
          if (v) pos.set(t, v);
        } else if (channel === "rotation") {
          const v = parseVector(dp, [0, 0, 0]);
          if (v) rot.set(t, v);
        } else if (channel === "scale") {
          const v = parseVector(dp, [1, 1, 1]);
          if (v) scale.set(t, v);
        }
      }
      if (pos.size > 0 || rot.size > 0 || scale.size > 0) {
        collected.push({ bone, pos, rot, scale });
      }
    }
    const durationSec = Math.max(0.05, maxTime);
    entries.push({
      name,
      data: {
        name,
        durationMs: Math.round(durationSec * 1000),
        loop: parseLoop(anim.loop),
        bones: collected.map((c) =>
          buildBoneTimeline(c.bone, c.pos, c.rot, c.scale, durationSec, opts),
        ),
      },
    });
  }
  return entries;
}

export function parseBlockbenchJson(
  rawText: string,
  opts: ConvertOptions,
): ParsedAnimationEntry[] {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Input JSON must be an object.");
  }

  // Case 1: Bedrock / Blockbench .animation.json
  if (parsed.animations && typeof parsed.animations === "object" && !Array.isArray(parsed.animations)) {
    const animMap = parsed.animations as Record<string, unknown>;
    const entries: ParsedAnimationEntry[] = [];
    for (const [name, obj] of Object.entries(animMap)) {
      if (obj && typeof obj === "object") {
        entries.push({
          name,
          data: parseBedrockAnimObject(name, obj as Record<string, unknown>, opts),
        });
      }
    }
    if (entries.length === 0) throw new Error("No animations found in JSON.");
    return entries;
  }

  // Case 2: .bbmodel project JSON with animations array
  if (Array.isArray(parsed.animations)) {
    const entries = parseBbmodelAnimations(parsed, opts);
    if (entries.length === 0) throw new Error("No animations found in .bbmodel file.");
    return entries;
  }

  // Case 3: Single animation object pasted directly
  if (parsed.bones && typeof parsed.bones === "object") {
    return [
      {
        name: "animation",
        data: parseBedrockAnimObject("animation", parsed, opts),
      },
    ];
  }

  throw new Error(
    "Unrecognized JSON format. Paste a Blockbench Bedrock .animation.json or .bbmodel file.",
  );
}

function fmtNum(v: number): string {
  const rounded = Number(v.toFixed(4));
  const str = rounded === 0 ? "0" : String(rounded);
  return str.includes(".") ? str : `${str}.0`;
}

function fmtPoint(p: ConvertedPoint): string {
  return `[${p.map(fmtNum).join(", ")}]`;
}

export function formatBloxdAnimateEntity(
  anim: ConvertedAnimation,
  opts: ConvertOptions,
): string {
  const entityId = opts.entityId.trim() || "myId";
  const loop =
    typeof anim.loop === "string" ? JSON.stringify(anim.loop) : String(anim.loop);
  const lines = [
    "api.animateEntity(",
    `  ${entityId},`,
    "  {",
    `    animationDurationMs: ${Math.round(anim.durationMs)},`,
    `    loop: ${loop},`,
    "    nodeAnimations: {",
  ];
  anim.bones.forEach((bone, boneIdx) => {
    lines.push(`      ${bone.boneName}: {`);
    lines.push("        timeline: [");
    bone.keyframes.forEach((kf, kfIdx) => {
      const comma = kfIdx === bone.keyframes.length - 1 ? "" : ",";
      const parts = [
        `timeFraction: ${fmtNum(kf.timeFraction)}`,
        `position: ${fmtPoint(kf.position)}`,
        `rotation: ${fmtPoint(kf.rotation)}`,
      ];
      if (opts.includeScale && kf.scale) {
        parts.push(`scale: ${fmtPoint(kf.scale)}`);
      }
      lines.push(`          { ${parts.join(", ")} }${comma}`);
    });
    lines.push("        ]");
    lines.push(`      }${boneIdx === anim.bones.length - 1 ? "" : ","}`);
  });
  lines.push("    }");
  lines.push("  },");
  lines.push(`  ${Number.isFinite(opts.argA) ? opts.argA : 0},`);
  lines.push(`  ${Number.isFinite(opts.argB) ? opts.argB : 1}`);
  lines.push(");");
  return lines.join("\n");
}

export const SAMPLE_BLOCKBENCH_ANIMATION_JSON = JSON.stringify(
  {
    format_version: "1.8.0",
    animations: {
      "animation.player.wave": {
        loop: true,
        animation_length: 0.5,
        bones: {
          head: {
            rotation: {
              "0.0": [0, 0, 0],
              "0.25": [0, 0, 5.73],
            },
          },
          body: {
            rotation: {
              "0.0": [0, 0, 0],
            },
          },
          right_arm: {
            rotation: {
              "0.0": [0, 0, 143.24],
              "0.25": [0, 0, 171.89],
              "0.5": [0, 0, 143.24],
            },
          },
        },
      },
    },
  },
  null,
  2,
);

export function initBlockbenchConverter(options: {
  onSendToTimeline(anim: ConvertedAnimation): void;
}): void {
  const fileInput = document.querySelector<HTMLInputElement>("#bbJsonFile");
  const uploadBtn = document.querySelector<HTMLButtonElement>("#bbUploadBtn");
  const sampleBtn = document.querySelector<HTMLButtonElement>("#bbSampleBtn");
  const inputArea = document.querySelector<HTMLTextAreaElement>("#bbJsonInput");
  const outputArea = document.querySelector<HTMLTextAreaElement>("#bbJsOutput");
  const animSelect = document.querySelector<HTMLSelectElement>("#bbAnimSelect");
  const statusEl = document.querySelector<HTMLElement>("#bbConvertStatus");
  const entityIdInput = document.querySelector<HTMLInputElement>("#bbEntityId");
  const mapBonesInput = document.querySelector<HTMLInputElement>("#bbMapBones");
  const degToRadInput = document.querySelector<HTMLInputElement>("#bbDegToRad");
  const posScaleInput = document.querySelector<HTMLInputElement>("#bbPosScale");
  const invRotXInput = document.querySelector<HTMLInputElement>("#bbInvRotX");
  const invRotYInput = document.querySelector<HTMLInputElement>("#bbInvRotY");
  const invRotZInput = document.querySelector<HTMLInputElement>("#bbInvRotZ");
  const invPosXInput = document.querySelector<HTMLInputElement>("#bbInvPosX");
  const includeScaleInput = document.querySelector<HTMLInputElement>("#bbIncludeScale");
  const argAInput = document.querySelector<HTMLInputElement>("#bbArgA");
  const argBInput = document.querySelector<HTMLInputElement>("#bbArgB");
  const convertBtn = document.querySelector<HTMLButtonElement>("#bbConvertBtn");
  const sendBtn = document.querySelector<HTMLButtonElement>("#bbSendTimelineBtn");
  const copyBtn = document.querySelector<HTMLButtonElement>("#bbCopyOutputBtn");
  const exportBtn = document.querySelector<HTMLButtonElement>("#bbExportOutputBtn");

  if (!inputArea || !outputArea || !animSelect || !statusEl) return;

  let lastEntries: ParsedAnimationEntry[] = [];

  const getOpts = (): ConvertOptions => ({
    entityId: entityIdInput?.value ?? "myId",
    mapBloxdBones: mapBonesInput?.checked ?? true,
    degreesToRadians: degToRadInput?.checked ?? true,
    positionScale: Number(posScaleInput?.value) || 0.0625,
    invertRotX: invRotXInput?.checked ?? false,
    invertRotY: invRotYInput?.checked ?? false,
    invertRotZ: invRotZInput?.checked ?? false,
    invertPosX: invPosXInput?.checked ?? false,
    includeScale: includeScaleInput?.checked ?? false,
    argA: Number(argAInput?.value ?? 0),
    argB: Number(argBInput?.value ?? 1),
  });

  const renderSelected = (): void => {
    const idx = Math.max(0, animSelect.selectedIndex);
    const entry = lastEntries[idx];
    if (!entry) return;
    outputArea.value = formatBloxdAnimateEntity(entry.data, getOpts());
    const mappedBones = entry.data.bones.length;
    const totalKfs = entry.data.bones.reduce((s, b) => s + b.keyframes.length, 0);
    statusEl.textContent = `Converted "${entry.name}" · ${entry.data.durationMs}ms · ${mappedBones} bone${mappedBones === 1 ? "" : "s"} · ${totalKfs} keyframes.`;
  };

  const runConvert = (): void => {
    const raw = inputArea.value.trim();
    if (!raw) {
      outputArea.value = "";
      statusEl.textContent = "Paste Blockbench animation JSON or upload a .json / .bbmodel file.";
      return;
    }
    try {
      const prevName = animSelect.value;
      lastEntries = parseBlockbenchJson(raw, getOpts());
      animSelect.replaceChildren();
      for (const entry of lastEntries) {
        const opt = document.createElement("option");
        opt.value = entry.name;
        opt.textContent = `${entry.name} (${entry.data.durationMs}ms)`;
        animSelect.append(opt);
      }
      const matchIdx = lastEntries.findIndex((e) => e.name === prevName);
      animSelect.selectedIndex = matchIdx >= 0 ? matchIdx : 0;
      renderSelected();
    } catch (error) {
      outputArea.value = "";
      statusEl.textContent = `Parse error: ${error instanceof Error ? error.message : String(error)}`;
    }
  };

  // Preload sample JSON so #convert is immediately useful
  inputArea.value = SAMPLE_BLOCKBENCH_ANIMATION_JSON;
  runConvert();

  uploadBtn?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      inputArea.value = String(reader.result ?? "");
      runConvert();
    };
    reader.readAsText(file);
    fileInput.value = "";
  });

  // Drag & drop JSON onto input textarea
  inputArea.addEventListener("dragover", (e) => e.preventDefault());
  inputArea.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      inputArea.value = String(reader.result ?? "");
      runConvert();
    };
    reader.readAsText(file);
  });

  sampleBtn?.addEventListener("click", () => {
    inputArea.value = SAMPLE_BLOCKBENCH_ANIMATION_JSON;
    runConvert();
  });
  convertBtn?.addEventListener("click", runConvert);
  inputArea.addEventListener("input", runConvert);
  animSelect.addEventListener("change", renderSelected);
  for (const el of [
    entityIdInput,
    mapBonesInput,
    degToRadInput,
    posScaleInput,
    invRotXInput,
    invRotYInput,
    invRotZInput,
    invPosXInput,
    includeScaleInput,
    argAInput,
    argBInput,
  ]) {
    el?.addEventListener("change", runConvert);
    el?.addEventListener("input", runConvert);
  }
  sendBtn?.addEventListener("click", () => {
    const entry = lastEntries[Math.max(0, animSelect.selectedIndex)];
    if (!entry) return;
    options.onSendToTimeline(entry.data);
    document.getElementById("timeline")?.scrollIntoView({ behavior: "smooth" });
  });
  copyBtn?.addEventListener("click", () => {
    if (outputArea.value) void copyText(outputArea.value);
  });
  exportBtn?.addEventListener("click", () => {
    if (!outputArea.value) return;
    const name = lastEntries[Math.max(0, animSelect.selectedIndex)]?.name ?? "animation";
    downloadText(`${safeFilename(name, "animation")}.js`, outputArea.value);
  });
}
