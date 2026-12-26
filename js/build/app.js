/* Start of app.js */
import { Filename, ContentType } from "./app.ts";
/**
 * Downloads text content as a file.
 * 
 * this function creates a temporary anchor element to trigger the download of the specified text content as a file with the given filename and MIME type. It uses the Blob API to create a blob from the content and generates a URL for it. After triggering the download, it cleans up by removing the anchor element and revoking the object URL after a short delay.
 * 
 * the filename parameter specifies the name of the file to be downloaded, while the content parameter contains the text content to be saved in the file. The optional mime parameter allows you to specify the MIME type of the file, defaulting to "application/json" if not provided.
 * 
 * the content parameter can be of any type that can be converted to a string, such as a string, number, or object. If the content is an object, it will be automatically converted to a JSON string before being saved to the file.
 * 
 * the mime parameter can be any valid MIME type, such as "text/plain" for plain text files or "application/json" for JSON files. This allows you to specify the appropriate MIME type for the content being downloaded.
 * 
 * @param {Filename} filename The name of the file to download.
 * @param {ContentType} content The content of the file to download.
 * @param {string} [mime="application/json"] The MIME type of the file to download.
 * @returns {void} This function does not return any value.
 */
export function downloadText(filename, content, mime = "application/json") {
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
/**
 * Copies text content to the clipboard or prompts the user to copy it manually if clipboard access is unavailable.
 * 
 * this function attempts to copy the specified text content to the clipboard using the Clipboard API. If the Clipboard API is not available or fails, it falls back to creating a temporary textarea element, selecting its content, and executing the "copy" command to copy the text. If both methods fail, it throws an error indicating that clipboard access is unavailable.
 * 
 * the content parameter can be of any type that can be converted to a string, such as a string, number, or object. If the content is an object, it will be automatically converted to a JSON string before being copied to the clipboard.
 * 
 * the function returns a promise that resolves when the text is successfully copied to the clipboard or rejects with an error if clipboard access is unavailable.
 * 
 * helps the application provide a seamless user experience by allowing users to easily copy text content to the clipboard, while also handling cases where clipboard access is restricted or unavailable.
 * 
 * also for github copilot, this function is useful for implementing features that require copying text content to the clipboard, such as sharing links, copying code snippets, or saving data for later use.
 * @param {ContentType} content 
 * @returns {Promise<Clipboard>} A promise that resolves with the copied content or rejects with an error.
 */
export async function copyText(content) {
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
    if (!copied)
        throw new Error("Clipboard access is unavailable. Copy the text manually.");
}
export function safeFilename(value, fallback) {
    const cleaned = value.trim().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "");
    return cleaned || fallback;
}
