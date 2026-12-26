import { copyText, downloadText, safeFilename } from "./app.js";

export interface CutsceneApi {
  Keyframe: {
    duration: number;
    position: [number, number, number];
    lookAt: [number, number, number];
  };
  keyframes: CutsceneApi["Keyframe"][];
  selectedIndex: number;
  /**
   * Adds the keyframes for the cutscenes
   * @returns {void}
   */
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

const timeline = document.querySelector<HTMLElement>("#cutsceneTimeline")!;
const codeField = document.querySelector<HTMLTextAreaElement>("#cutsceneCode")!;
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
const previewContext = previewCanvas.getContext("2d")!;
const previewTime = document.querySelector<HTMLElement>("#previewTime")!;
const previewButton =
  document.querySelector<HTMLButtonElement>("#playPreview")!;
let keyframes: Keyframe[] = [
  { duration: 4, position: [0, 20, 5], lookAt: [0, 0, 0] },
  { duration: 4, position: [30, 18, 12], lookAt: [10, 0, 0] },
];
let selectedIndex = 0;
let previewProgress = 0;
let previewStartedAt = 0;
let previewAnimation = 0;

function makeKeyframe(): Keyframe {
  const previous = keyframes[selectedIndex] ?? keyframes[keyframes.length - 1];
  return {
    duration: 4,
    position: [...previous.position],
    lookAt: [...previous.lookAt],
  };
}

function generateCode(): string {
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
    '    mode: "path",',
    "    keyframes,",
    "    transition,",
    "    letterbox: true,",
    "    hideHud: true",
    "});",
    "",
    "// Call when the cutscene ends:",
    'api.setClientOption(playerId, "gameCamera", { mode: "default", transition });',
  ].join("\n");
}

function totalDuration(): number {
  return keyframes.reduce((total, frame) => total + frame.duration, 0);
}

function frameStartTime(index: number): number {
  return keyframes
    .slice(0, index)
    .reduce((total, frame) => total + frame.duration, 0);
}

function readCoordinates(inputs: readonly HTMLInputElement[]): Vector3 {
  return inputs.map((input) => Number(input.value) || 0) as Vector3;
}

function updateKeyframe(): void {
  const current = keyframes[selectedIndex];
  if (!current) return;
  stopPreview();
  current.duration = Math.max(0.1, Number(durationInput.value) || 0.1);
  current.position = readCoordinates(positionInputs);
  current.lookAt = readCoordinates(lookAtInputs);
  renderTimeline();
  codeField.value = generateCode();
  previewProgress = frameStartTime(selectedIndex);
  drawPreview(previewProgress);
  updatePreviewTime(previewProgress);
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
  codeField.value = generateCode();
  previewProgress = frameStartTime(selectedIndex);
  drawPreview(previewProgress);
  updatePreviewTime(previewProgress);
}

function renderTimeline(): void {
  timeline.replaceChildren();
  keyframes.forEach((frame, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `keyframe${index === selectedIndex ? " selected" : ""}`;
    button.innerHTML = `<strong>Keyframe ${index + 1}</strong><br><small>${frame.duration}s · camera [${frame.position.join(", ")}]</small>`;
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
function addKeyframe(): void {
  const previous = keyframes[selectedIndex] ?? makeKeyframe();
  keyframes.splice(selectedIndex + 1, 0, { ...previous });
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

function worldToMap(x: number, z: number): [number, number] {
  const paddingX = 82;
  const horizon = previewCanvas.height * 0.22;
  const mapHeight = previewCanvas.height * 0.64;
  const points = keyframes.flatMap((frame) => [frame.position, frame.lookAt]);
  const xs = points.map((point) => point[0]);
  const zs = points.map((point) => point[2]);
  const minX = Math.min(...xs) - 12;
  const maxX = Math.max(...xs) + 12;
  const minZ = Math.min(...zs) - 12;
  const maxZ = Math.max(...zs) + 12;
  return [
    paddingX +
      ((x - minX) / Math.max(1, maxX - minX)) *
        (previewCanvas.width - paddingX * 2),
    horizon + ((z - minZ) / Math.max(1, maxZ - minZ)) * mapHeight,
  ];
}

function drawPreview(time: number): void {
  const width = previewCanvas.width;
  const height = previewCanvas.height;
  const sky = previewContext.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#15264a");
  sky.addColorStop(0.48, "#283d66");
  sky.addColorStop(0.49, "#334b55");
  sky.addColorStop(1, "#101c2c");
  previewContext.fillStyle = sky;
  previewContext.fillRect(0, 0, width, height);

  const horizon = height * 0.42;
  previewContext.fillStyle = "#1c2a3c";
  previewContext.fillRect(0, horizon, width, height - horizon);
  previewContext.strokeStyle = "#a5b4fc24";
  previewContext.lineWidth = 1;
  for (let index = 1; index <= 8; index++) {
    const y = horizon + Math.pow(index / 8, 1.6) * (height - horizon);
    previewContext.beginPath();
    previewContext.moveTo(0, y);
    previewContext.lineTo(width, y);
    previewContext.stroke();
  }
  for (let index = -8; index <= 8; index++) {
    previewContext.beginPath();
    previewContext.moveTo(width / 2 + index * 36, horizon);
    previewContext.lineTo(width / 2 + index * 110, height);
    previewContext.stroke();
  }

  const cameraPoints = keyframes.map((frame) =>
    worldToMap(frame.position[0], frame.position[2]),
  );
  previewContext.beginPath();
  cameraPoints.forEach(([x, y], index) =>
    index === 0 ? previewContext.moveTo(x, y) : previewContext.lineTo(x, y),
  );
  previewContext.strokeStyle = "#8b9cff";
  previewContext.lineWidth = 2;
  previewContext.setLineDash([6, 5]);
  previewContext.stroke();
  previewContext.setLineDash([]);

  const camera = samplePath(time);
  const [cameraX, cameraY] = worldToMap(camera.position[0], camera.position[2]);
  const [targetX, targetY] = worldToMap(camera.lookAt[0], camera.lookAt[2]);
  const aimAngle = Math.atan2(targetY - cameraY, targetX - cameraX);
  const viewLength = Math.max(25, Math.min(100, 25 + camera.position[1] * 1.4));
  previewContext.beginPath();
  previewContext.moveTo(cameraX, cameraY);
  previewContext.lineTo(
    cameraX + Math.cos(aimAngle - 0.32) * viewLength,
    cameraY + Math.sin(aimAngle - 0.32) * viewLength,
  );
  previewContext.lineTo(
    cameraX + Math.cos(aimAngle + 0.32) * viewLength,
    cameraY + Math.sin(aimAngle + 0.32) * viewLength,
  );
  previewContext.closePath();
  previewContext.fillStyle = "#8b9cff20";
  previewContext.fill();
  previewContext.strokeStyle = "#a5b4fc88";
  previewContext.stroke();

  previewContext.beginPath();
  previewContext.arc(targetX, targetY, 7, 0, Math.PI * 2);
  previewContext.fillStyle = "#6ee7b7";
  previewContext.fill();
  previewContext.strokeStyle = "#eafff6";
  previewContext.lineWidth = 2;
  previewContext.stroke();

  previewContext.save();
  previewContext.translate(cameraX, cameraY);
  previewContext.rotate(aimAngle);
  previewContext.fillStyle = "#f8fafc";
  previewContext.strokeStyle = "#293763";
  previewContext.lineWidth = 3;
  previewContext.beginPath();
  previewContext.moveTo(13, 0);
  previewContext.lineTo(-8, -8);
  previewContext.lineTo(-5, 0);
  previewContext.lineTo(-8, 8);
  previewContext.closePath();
  previewContext.fill();
  previewContext.stroke();
  previewContext.restore();

  previewContext.fillStyle = "#eaf0ff";
  previewContext.font = "600 13px system-ui";
  previewContext.textAlign = "left";
  previewContext.fillText("gameCamera · path", 18, 26);
  previewContext.fillStyle = "#c4cce0";
  previewContext.font = "12px system-ui";
  previewContext.fillText(
    `camera Y ${camera.position[1].toFixed(1)}  ·  look-at Y ${camera.lookAt[1].toFixed(1)}`,
    18,
    46,
  );
  previewContext.fillText(
    "Camera path preview diagram · not a live game view",
    18,
    height - 14,
  );

  const letterboxHeight = 18;
  previewContext.fillStyle = "#050811";
  previewContext.fillRect(0, 0, width, letterboxHeight);
  previewContext.fillRect(0, height - letterboxHeight, width, letterboxHeight);
}

function updatePreviewTime(time: number): void {
  previewTime.textContent = `${time.toFixed(1)} / ${totalDuration().toFixed(1)} seconds`;
}

function stopPreview(): void {
  if (previewAnimation) window.cancelAnimationFrame(previewAnimation);
  previewAnimation = 0;
  previewButton.innerHTML =
    '<i class="fa-solid fa-play"></i> Play camera preview';
}

function playPreview(now = performance.now()): void {
  if (previewProgress >= totalDuration()) previewProgress = 0;
  previewStartedAt = now - previewProgress * 1000;
  previewButton.innerHTML = '<i class="fa-solid fa-stop"></i> Stop preview';
  const tick = (timestamp: number): void => {
    previewProgress = Math.min(
      totalDuration(),
      (timestamp - previewStartedAt) / 1000,
    );
    drawPreview(previewProgress);
    updatePreviewTime(previewProgress);
    if (previewProgress >= totalDuration()) {
      stopPreview();
      return;
    }
    previewAnimation = window.requestAnimationFrame(tick);
  };
  previewAnimation = window.requestAnimationFrame(tick);
}

document.querySelector("#addKeyframe")!.addEventListener("click", addKeyframe);
document
  .querySelector("#deleteKeyframe")!
  .addEventListener("click", deleteKeyframe);
for (const input of [durationInput, ...positionInputs, ...lookAtInputs]) {
  input.addEventListener("input", updateKeyframe);
  input.addEventListener("change", updateKeyframe);
}
document
  .querySelector("#copyCutsceneCode")!
  .addEventListener(
    "click",
    () => void copyCutsceneCode().catch((error) => alert(String(error))),
  );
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
window.addEventListener("beforeunload", stopPreview);
loadSelected();
