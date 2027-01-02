/**
 * Shrinks a chosen picture before upload. JPEG, because every browser can
 * write it (Safari cannot write WebP from a canvas).
 */
export const MAX_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_EDGE = 1600;

export async function resizeImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot resize pictures");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Could not read that picture")),
      "image/jpeg",
      0.85
    )
  );
}
