import type { THEME_IMAGE_TYPES } from "./api";

type ImageType = (typeof THEME_IMAGE_TYPES)[number];

/** The picture type the bytes themselves say they are. */
export function sniffImageType(data: Uint8Array): ImageType | null {
  const at = (offset: number, bytes: number[]) =>
    bytes.every((byte, index) => data[offset + index] === byte);

  if (at(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  // "RIFF" ???? "WEBP"
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) {
    return "image/webp";
  }
  return null;
}
