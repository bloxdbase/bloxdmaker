import { copyText, downloadText, safeFilename } from "./app.js";
const PARTS = ["Head", "Body", "LeftArm", "RightArm", "LeftLeg", "RightLeg"];
const canvas = document.querySelector("#animationCanvas");
const ctx = canvas.getContext("2d");
const frameList = document.querySelector("#frameList");
const codeField = document.querySelector("#generatedCode");
const partSelect = document.querySelector("#partSelect");
const axisInputs = {
    x: document.querySelector("#partX"),
    y: document.querySelector("#partY"),
    z: document.querySelector("#partZ")
};
const fpsInput = document.querySelector("#fps");
const animationName = document.querySelector("#animationName");
const entityId = document.querySelector("#entityId");
let frames = [createPose(), createPose()];
let selectedFrame = 0;
let playing = false;
let animationTimer = 0;
function createPose() {
    const pose = {};
    for (const part of PARTS)
        pose[part] = { x: 0, y: 0, z: 0 };
    return pose;
}
function clonePose(pose) {
    return JSON.parse(JSON.stringify(pose));
}
function safePart(value) {
    return PARTS.includes(value) ? value : "Head";
}
function generateAnimationCode() {
    return JSON.stringify({
        entityId: entityId.value.trim() || "player",
        name: safeFilename(animationName.value, "animation"),
        fps: Math.max(1, Math.min(60, Number(fpsInput.value) || 8)),
        frames
    }, null, 2);
}
function updateCode() { codeField.value = generateAnimationCode(); }
function drawLimb(x1, y1, x2, y2, width) {
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#9fb4ee";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}
function renderCanvas() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0b1428";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#263858";
    ctx.lineWidth = 1;
    for (let y = 30; y < canvas.height; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }
    const pose = frames[selectedFrame] ?? createPose();
    const cx = canvas.width / 2, top = 75;
    const head = pose.Head, body = pose.Body;
    ctx.save();
    ctx.translate(cx, top + 45);
    ctx.rotate(head.z * Math.PI / 180);
    ctx.fillStyle = "#f0c9a5";
    ctx.fillRect(-25, -25, 50, 50);
    ctx.restore();
    ctx.save();
    ctx.translate(cx, top + 125);
    ctx.rotate(body.z * Math.PI / 180);
    ctx.fillStyle = "#647ce0";
    ctx.fillRect(-31, -31, 62, 80);
    ctx.restore();
    const armY = top + 105;
    const leftAngle = pose.LeftArm.z * Math.PI / 180;
    const rightAngle = pose.RightArm.z * Math.PI / 180;
    drawLimb(cx - 28, armY, cx - 68 + Math.sin(leftAngle) * 35, armY + 62 - Math.cos(leftAngle) * 18, 17);
    drawLimb(cx + 28, armY, cx + 68 + Math.sin(rightAngle) * 35, armY + 62 - Math.cos(rightAngle) * 18, 17);
    const legY = top + 205;
    const leftLeg = pose.LeftLeg.z * Math.PI / 180, rightLeg = pose.RightLeg.z * Math.PI / 180;
    drawLimb(cx - 15, legY, cx - 25 + Math.sin(leftLeg) * 35, legY + 88, 20);
    drawLimb(cx + 15, legY, cx + 25 + Math.sin(rightLeg) * 35, legY + 88, 20);
    ctx.fillStyle = "#dbeafe";
    ctx.font = "13px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(`Frame ${selectedFrame + 1} / ${frames.length}`, cx, 395);
}
function renderEditor() {
    const part = safePart(partSelect.value);
    for (const axis of ["x", "y", "z"])
        axisInputs[axis].value = String(frames[selectedFrame][part][axis]);
    renderCanvas();
    renderFrames();
    updateCode();
}
function renderFrames() {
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
function updatePart(part, axis, value) {
    const name = safePart(String(part));
    frames[selectedFrame][name][axis] = Number.isFinite(value) ? value : 0;
    renderCanvas();
    updateCode();
}
function selectFrame(index) {
    if (index < 0 || index >= frames.length)
        return;
    selectedFrame = index;
    renderEditor();
}
function addFrame() { frames.push(createPose()); selectFrame(frames.length - 1); }
function duplicateFrame() { frames.splice(selectedFrame + 1, 0, clonePose(frames[selectedFrame])); selectFrame(selectedFrame + 1); }
function deleteFrame() {
    if (frames.length <= 1) {
        frames[0] = createPose();
        renderEditor();
        return;
    }
    frames.splice(selectedFrame, 1);
    selectedFrame = Math.min(selectedFrame, frames.length - 1);
    renderEditor();
}
function stopAnimation() {
    playing = false;
    if (animationTimer)
        window.clearInterval(animationTimer);
    animationTimer = 0;
    renderEditor();
}
function playAnimation() {
    if (playing)
        return;
    playing = true;
    let index = selectedFrame;
    const delay = 1000 / Math.max(1, Math.min(60, Number(fpsInput.value) || 8));
    animationTimer = window.setInterval(() => {
        if (!playing)
            return;
        selectedFrame = index;
        renderEditor();
        index = (index + 1) % frames.length;
    }, delay);
}
async function copyAnimationCode() {
    await copyText(generateAnimationCode());
}
function exportAnimation() {
    downloadText(`${safeFilename(animationName.value, "animation")}.json`, generateAnimationCode());
}
document.querySelector("#addFrame").addEventListener("click", addFrame);
document.querySelector("#duplicateFrame").addEventListener("click", duplicateFrame);
document.querySelector("#deleteFrame").addEventListener("click", deleteFrame);
document.querySelector("#playAnimation").addEventListener("click", playAnimation);
document.querySelector("#stopAnimation").addEventListener("click", stopAnimation);
document.querySelector("#copyCode").addEventListener("click", () => void copyAnimationCode().catch(error => alert(String(error))));
document.querySelector("#exportCode").addEventListener("click", exportAnimation);
partSelect.addEventListener("change", renderEditor);
for (const axis of ["x", "y", "z"])
    axisInputs[axis].addEventListener("input", () => updatePart(partSelect.value, axis, Number(axisInputs[axis].value)));
for (const input of [fpsInput, animationName, entityId])
    input.addEventListener("input", updateCode);
document.querySelector("#resetPart").addEventListener("click", () => {
    const part = safePart(partSelect.value);
    frames[selectedFrame][part] = { x: 0, y: 0, z: 0 };
    renderEditor();
});
window.addEventListener("beforeunload", stopAnimation);
renderEditor();
