import { BadRequestException } from "@/utils/app-error.utils";

export const CATEGORY_ICON_MAX_BYTES = 1024 * 1024;

// Do not trust the filename or the multipart Content-Type alone. Only raster
// formats that can be rendered in an image element are accepted.
export function validateCategoryIcon(buffer: Buffer, mimeType: string): string {
  if (!buffer.length || buffer.length > CATEGORY_ICON_MAX_BYTES) {
    throw new BadRequestException("Icon must be between 1 byte and 1 MB");
  }
  const png = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  const jpeg = buffer.length >= 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  const webp = buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (png && mimeType === "image/png") 
    return "png";
  if (jpeg && mimeType === "image/jpeg") 
    return "jpg";
  if (webp && mimeType === "image/webp") 
    return "webp";
  throw new BadRequestException("Icon must be a PNG, JPEG, or WebP image");
}
