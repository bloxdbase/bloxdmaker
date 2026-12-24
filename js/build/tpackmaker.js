import { safeFilename } from "./app.js";
const canvas = document.querySelector("#textureCanvas");
const context = canvas.getContext("2d", { willReadFrequently: true });
const resolutionInput = document.querySelector("#textureResolution");
const colorInput = document.querySelector("#textureColor");
const brushInput = document.querySelector("#brushSize");
const brushSizeValue = document.querySelector("#brushSizeValue");
const toolInput = document.querySelector("#toolMode");
const nameInput = document.querySelector("#textureName");
const info = document.querySelector("#textureInfo");
const undoStack = [];
let drawing = false;
let lastCell = "";
const api = {
    canvas, context, resolution: 256, color: colorInput.value, brushSize: 1, tool: "brush",
    setResolution(size) {
        this.resolution = size;
        canvas.width = size;
        canvas.height = size;
        context.imageSmoothingEnabled = false;
        undoStack.length = 0;
        this.renderInfo();
    },
    paint(event) {
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor((event.clientX - rect.left) / rect.width * canvas.width);
        const y = Math.floor((event.clientY - rect.top) / rect.height * canvas.height);
        const cell = `${x}:${y}`;
        if (cell === lastCell)
            return;
        lastCell = cell;
        const size = this.brushSize;
        context.fillStyle = this.tool === "eraser" ? "#ffffff" : this.color;
        context.fillRect(x - Math.floor(size / 2), y - Math.floor(size / 2), size, size);
    },
    clearTexture() {
        undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
    },
    undo() {
        const previous = undoStack.pop();
        if (previous)
            context.putImageData(previous, 0, 0);
    },
    exportTexture() {
        const link = document.createElement("a");
        link.download = `${safeFilename(nameInput.value, "texture")}.png`;
        link.href = canvas.toDataURL("image/png");
        link.click();
    },
    renderInfo() {
        info.textContent = `${canvas.width} × ${canvas.height} pixels`;
    }
};
context.fillStyle = "#ffffff";
context.fillRect(0, 0, canvas.width, canvas.height);
canvas.addEventListener("pointerdown", event => {
    undoStack.push(context.getImageData(0, 0, canvas.width, canvas.height));
    drawing = true;
    lastCell = "";
    canvas.setPointerCapture(event.pointerId);
    api.paint(event);
});
canvas.addEventListener("pointermove", event => { if (drawing)
    api.paint(event); });
canvas.addEventListener("pointerup", () => { drawing = false; lastCell = ""; });
canvas.addEventListener("pointercancel", () => { drawing = false; lastCell = ""; });
resolutionInput.addEventListener("change", () => api.setResolution(Number(resolutionInput.value)));
colorInput.addEventListener("input", () => { api.color = colorInput.value; });
brushInput.addEventListener("input", () => {
    api.brushSize = Number(brushInput.value);
    brushSizeValue.textContent = brushInput.value;
});
toolInput.addEventListener("change", () => { api.tool = toolInput.value; });
document.querySelector("#clearTexture").addEventListener("click", () => api.clearTexture());
document.querySelector("#undoTexture").addEventListener("click", () => api.undo());
document.querySelector("#exportTexture").addEventListener("click", () => api.exportTexture());
api.renderInfo();
