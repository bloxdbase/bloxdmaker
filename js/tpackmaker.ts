import { downloadText, safeFilename } from "./app.js";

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
const resolutionInput = document.querySelector<HTMLSelectElement>("#textureResolution")!;
const colorInput = document.querySelector<HTMLInputElement>("#textureColor")!;
const brushInput = document.querySelector<HTMLInputElement>("#brushSize")!;
const brushSizeValue = document.querySelector<HTMLElement>("#brushSizeValue")!;
const toolInput = document.querySelector<HTMLSelectElement>("#toolMode")!;
const nameInput = document.querySelector<HTMLInputElement>("#textureName")!;
const info = document.querySelector<HTMLElement>("#textureInfo")!;
const undoStack: ImageData[] = [];
let drawing = false;
let lastCell = "";

const api: TPackApi = {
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
        if (cell === lastCell) return;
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
        if (previous) context.putImageData(previous, 0, 0);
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
canvas.addEventListener("pointermove", event => { if (drawing) api.paint(event); });
canvas.addEventListener("pointerup", () => { drawing = false; lastCell = ""; });
canvas.addEventListener("pointercancel", () => { drawing = false; lastCell = ""; });

resolutionInput.addEventListener("change", () => api.setResolution(Number(resolutionInput.value)));
colorInput.addEventListener("input", () => { api.color = colorInput.value; });
brushInput.addEventListener("input", () => {
    api.brushSize = Number(brushInput.value);
    brushSizeValue.textContent = brushInput.value;
});
toolInput.addEventListener("change", () => { api.tool = toolInput.value as TPackApi["tool"]; });
document.querySelector("#clearTexture")!.addEventListener("click", () => api.clearTexture());
document.querySelector("#undoTexture")!.addEventListener("click", () => api.undo());
document.querySelector("#exportTexture")!.addEventListener("click", () => api.exportTexture());
api.renderInfo();
