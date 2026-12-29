import { api } from "@/lib/api-client";

/**
 * Client-side image upload (shared by every view that attaches photos).
 *
 * Compresses in the browser (longest edge ≤ 512px, JPEG q0.82 — usually
 * 30–150 KB) and stores the bytes through the JSON asset endpoint
 * POST /api/uploads, returning the public URL (/api/uploads/<id>).
 *
 * Why not multipart FormData? The asset endpoint deliberately takes JSON
 * { mime, dataBase64 } — the same origin serves the bytes back with immutable
 * long-cache headers, no external bucket needed.
 */

/** Compress a picked File to raw base64 (no data: prefix), longest edge ≤ 512px. */
export async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image file"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Unsupported image format — use JPEG, PNG or WebP"));
    el.src = dataUrl;
  });
  const scale = Math.min(1, 512 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported in this browser");
  ctx.drawImage(img, 0, 0, w, h);
  const out = canvas.toDataURL("image/jpeg", 0.82);
  const base64 = out.slice(out.indexOf(",") + 1);
  if (!base64) throw new Error("Could not compress the image");
  return base64;
}

/** Compress → POST /api/uploads → public URL (/api/uploads/<id>). */
export async function uploadImageFile(file: File): Promise<string> {
  const base64 = await compressImageFile(file);
  const res = await api<{ url: string }>("/api/uploads", {
    method: "POST",
    body: JSON.stringify({ mime: "image/jpeg", dataBase64: base64 }),
  });
  return res.url;
}
