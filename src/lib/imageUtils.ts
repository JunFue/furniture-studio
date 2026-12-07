import type { ReferenceImageData } from "@/types/furniture";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_EDGE_PX = 1280;

export async function compressReferenceImage(
  file: File
): Promise<ReferenceImageData> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error("Unsupported file format. Please upload a JPG, PNG, or WEBP image.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Image exceeds the 5 MB upload limit.");
  }

  const originalSizeKb = Math.max(1, Math.round(file.size / 1024));
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not decode image file."));
      image.src = objectUrl;
    });

    const scale = Math.min(1, MAX_EDGE_PX / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable for image compression.");
    }

    // Fill white background in case PNG/WEBP has transparency
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const base64Bytes = Math.round(((dataUrl.length - "data:image/jpeg;base64,".length) * 3) / 4);
    const compressedSizeKb = Math.max(1, Math.round(base64Bytes / 1024));

    return {
      dataUrl,
      mimeType: "image/jpeg",
      fileName: file.name,
      width: targetW,
      height: targetH,
      originalSizeKb,
      compressedSizeKb,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
