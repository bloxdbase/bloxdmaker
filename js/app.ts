/** Shared browser utilities used by BloxdMaker editors. */
/**
 * Downloads text content as a file.
 * @param {Filename} filename The name of the file to download.
 * @param {ContentType} content The content of the file to download.
 * @param {string} [mime="application/json"] The MIME type of the file to download.
 */
export function downloadText(filename: Filename, content: ContentType, mime = "application/json"): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Filename = string;

export type ContentType = string;

export async function copyText(content: string): Promise<void> {
    if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        return;
    }
    const field = document.createElement("textarea");
    field.value = content;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied) throw new Error("Clipboard access is unavailable. Copy the text manually.");
}

export function safeFilename(value: string, fallback: string): string {
    const cleaned = value.trim().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "");
    return cleaned || fallback;
}
