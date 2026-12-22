// app/utils/uploads.server.js
// One safe place to save uploaded review/admin media into public/uploads.
//  • The stored name is generated here (time + random + extension); the
//    uploader's file name is never used, so "../" tricks can't escape the folder.
//  • The type comes from the file's first bytes, not from the browser, and
//    only photos and videos are kept (no HTML, SVG, scripts…).
//  • Files over MAX_UPLOAD_BYTES are refused.
import fs from "fs";
import path from "path";
import crypto from "crypto";

export const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const ascii = (buf, start, end) => buf.subarray(start, end).toString("latin1");

// Returns { ext, mediaType } for supported photo/video files, else null.
export function sniffMedia(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: "jpg", mediaType: "image/jpeg" };
  if (buf[0] === 0x89 && ascii(buf, 1, 4) === "PNG") return { ext: "png", mediaType: "image/png" };
  if (ascii(buf, 0, 4) === "GIF8") return { ext: "gif", mediaType: "image/gif" };
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 12) === "WEBP") return { ext: "webp", mediaType: "image/webp" };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { ext: "webm", mediaType: "video/webm" };
  if (ascii(buf, 4, 8) === "ftyp") {
    const brand = ascii(buf, 8, 12).toLowerCase();
    if (brand === "avif" || brand === "avis") return { ext: "avif", mediaType: "image/avif" };
    if (["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(brand)) return { ext: "heic", mediaType: "image/heic" };
    if (brand === "qt  ") return { ext: "mov", mediaType: "video/quicktime" };
    return { ext: "mp4", mediaType: "video/mp4" };
  }
  return null;
}

export class UploadError extends Error {}

// Saves a File from formData. Returns { url, fileName, mediaType } or throws
// UploadError with a message that is safe to show to the user.
export async function saveUpload(file, { imagesOnly = false } = {}) {
  if (!file || typeof file === "string") throw new UploadError("No file uploaded");
  if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) throw new UploadError("File is too large (max 50 MB)");

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > MAX_UPLOAD_BYTES) throw new UploadError("File is too large (max 50 MB)");

  const kind = sniffMedia(buffer);
  if (!kind || (imagesOnly && !kind.mediaType.startsWith("image/"))) {
    throw new UploadError(imagesOnly ? "Only image files can be uploaded" : "Only photo or video files can be uploaded");
  }

  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${kind.ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, fileName), buffer, { flag: "wx" });

  return { url: `/uploads/${fileName}`, fileName, mediaType: kind.mediaType };
}

// A media URL a storefront review may store: only files our upload endpoint
// created (/uploads/<generated name>), optionally on an http(s) host.
const OWN_UPLOAD_RE = /^(?:https?:\/\/[A-Za-z0-9.-]+(?::\d+)?)?\/uploads\/\d+-[A-Za-z0-9._-]+$/;
export function cleanStorefrontMediaUrl(value) {
  const url = String(value ?? "").trim();
  if (!url || url.length > 191 || !OWN_UPLOAD_RE.test(url) || url.includes("..")) return null;
  return url;
}

// Deletes uploaded review files from public/uploads (GDPR redact). Takes the
// review media URLs; only names our upload endpoint generates are touched, and
// a file still used by another review is kept.
const OWN_NAME_RE = /\/uploads\/(\d+-[A-Za-z0-9._-]+)$/;
export async function deleteUploadedFiles(mediaUrls, isStillUsed = async () => false) {
  let deleted = 0;
  for (const name of new Set((mediaUrls || []).map((u) => OWN_NAME_RE.exec(String(u || ""))?.[1]).filter(Boolean))) {
    if (name.includes("..") || path.basename(name) !== name) continue;
    try {
      if (await isStillUsed(name)) continue;
      await fs.promises.unlink(path.join(UPLOAD_DIR, name));
      deleted++;
    } catch (err) {
      if (err?.code !== "ENOENT") console.error("[uploads] delete failed:", name, err?.message || err);
    }
  }
  return deleted;
}
