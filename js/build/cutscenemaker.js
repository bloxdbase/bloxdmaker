import { copyText, downloadText, safeFilename } from "./app.js";
const timeline = document.querySelector("#cutsceneTimeline");
const codeField = document.querySelector("#cutsceneCode");
const modeInput = document.querySelector("#cameraMode");
const durationInput = document.querySelector("#cameraDuration");
const coordinateInputs = {
    x: document.querySelector("#cameraX"),
    y: document.querySelector("#cameraY"),
    z: document.querySelector("#cameraZ")
};
let keyframes = [
    { mode: "position", duration: 2, x: 0, y: 5, z: 10 },
    { mode: "lookAt", duration: 2, x: 0, y: 2, z: 0 }
];
let selectedIndex = 0;
function makeKeyframe() {
    return { mode: "position", duration: 2, x: 0, y: 5, z: 10 };
}
function generateCode() {
    return JSON.stringify({ format: "BloxdMaker-cutscene-data", version: 1, keyframes }, null, 2);
}
function updateKeyframe() {
    const current = keyframes[selectedIndex];
    if (!current)
        return;
    current.mode = modeInput.value;
    current.duration = Math.max(0.1, Number(durationInput.value) || 0.1);
    current.x = Number(coordinateInputs.x.value) || 0;
    current.y = Number(coordinateInputs.y.value) || 0;
    current.z = Number(coordinateInputs.z.value) || 0;
    renderTimeline();
    codeField.value = generateCode();
}
function loadSelected() {
    const current = keyframes[selectedIndex];
    if (!current)
        return;
    modeInput.value = current.mode;
    durationInput.value = String(current.duration);
    coordinateInputs.x.value = String(current.x);
    coordinateInputs.y.value = String(current.y);
    coordinateInputs.z.value = String(current.z);
    renderTimeline();
    codeField.value = generateCode();
}
function renderTimeline() {
    timeline.replaceChildren();
    keyframes.forEach((frame, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `keyframe${index === selectedIndex ? " selected" : ""}`;
        button.innerHTML = `<strong>Keyframe ${index + 1}</strong><br><small>${frame.mode} · ${frame.duration}s</small>`;
        button.addEventListener("click", () => selectKeyframe(index));
        timeline.append(button);
    });
}
function selectKeyframe(index) {
    if (index < 0 || index >= keyframes.length)
        return;
    selectedIndex = index;
    loadSelected();
}
function addKeyframe() {
    const previous = keyframes[selectedIndex] ?? makeKeyframe();
    keyframes.splice(selectedIndex + 1, 0, { ...previous });
    selectKeyframe(selectedIndex + 1);
}
function deleteKeyframe() {
    if (keyframes.length <= 1) {
        keyframes[0] = makeKeyframe();
        selectedIndex = 0;
    }
    else {
        keyframes.splice(selectedIndex, 1);
        selectedIndex = Math.min(selectedIndex, keyframes.length - 1);
    }
    loadSelected();
}
async function copyCutsceneCode() { await copyText(generateCode()); }
function exportCutsceneCode() {
    downloadText(`${safeFilename("cutscene", "cutscene")}.json`, generateCode());
}
document.querySelector("#addKeyframe").addEventListener("click", addKeyframe);
document.querySelector("#deleteKeyframe").addEventListener("click", deleteKeyframe);
for (const input of [modeInput, durationInput, ...Object.values(coordinateInputs)]) {
    input.addEventListener("input", updateKeyframe);
    input.addEventListener("change", updateKeyframe);
}
document.querySelector("#copyCutsceneCode").addEventListener("click", () => void copyCutsceneCode().catch(error => alert(String(error))));
document.querySelector("#exportCutsceneCode").addEventListener("click", exportCutsceneCode);
loadSelected();
