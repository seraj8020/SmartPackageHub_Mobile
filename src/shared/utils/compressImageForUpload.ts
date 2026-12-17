import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

/** Compress only when larger than this — keeps typical phone snaps crisp. */
export const IMAGE_UPLOAD_SOFT_LIMIT_BYTES = 1_000_000;

/**
 * Progressive JPEG steps: shrink dimensions first, then quality.
 * Stops as soon as size is under the limit so quality stays as high as possible.
 */
const COMPRESS_STEPS: ReadonlyArray<{ maxWidth: number; quality: number }> = [
  { maxWidth: 1920, quality: 0.72 },
  { maxWidth: 1600, quality: 0.65 },
  { maxWidth: 1440, quality: 0.58 },
  { maxWidth: 1280, quality: 0.52 },
];

const RETURN_PHOTO_COMPRESS_STEPS: ReadonlyArray<{ maxWidth: number; quality: number }> = [
  { maxWidth: 1600, quality: 0.68 },
  { maxWidth: 1440, quality: 0.60 },
  { maxWidth: 1280, quality: 0.54 },
];

async function fileSizeBytes(uri: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || info.isDirectory || typeof info.size !== "number") return null;
    return info.size;
  } catch {
    return null;
  }
}

export async function deleteTemporaryUploadFile(uri: string, isTemporary: boolean | undefined): Promise<void> {
  if (!isTemporary) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

/**
 * Returns the original URI when already ≤ 1 MB; otherwise writes a JPEG
 * under the soft limit (best-effort) without aggressive quality loss.
 */
export async function compressImageIfNeeded(
  uri: string,
  maxBytes: number = IMAGE_UPLOAD_SOFT_LIMIT_BYTES,
): Promise<string> {
  const source = uri?.trim();
  if (!source) return uri;

  const originalSize = await fileSizeBytes(source);
  if (originalSize != null && originalSize <= maxBytes) {
    return source;
  }

  let currentUri = source;
  try {
    for (const step of COMPRESS_STEPS) {
      const result = await manipulateAsync(
        currentUri,
        [{ resize: { width: step.maxWidth } }],
        { compress: step.quality, format: SaveFormat.JPEG },
      );
      currentUri = result.uri;
      const size = await fileSizeBytes(currentUri);
      if (size != null && size <= maxBytes) {
        return currentUri;
      }
    }
  } catch {
    // Native manipulator missing / failed — keep original so capture UX still works.
    return source;
  }

  return currentUri;
}

/** Compress (if needed) then return raw base64 JPEG for JSON upload bodies. */
export async function compressImageToBase64(
  uri: string,
  maxBytes: number = IMAGE_UPLOAD_SOFT_LIMIT_BYTES,
): Promise<{ uri: string; base64: string }> {
  const readyUri = await compressImageIfNeeded(uri, maxBytes);
  const base64 = await FileSystem.readAsStringAsync(readyUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: readyUri, base64 };
}

/**
 * Produces a bounded JPEG for resident return evidence before it reaches React
 * state. Unlike the generic helper, it never falls back to a large original.
 */
export async function prepareReturnPhotoForUpload(
  uri: string,
  maxBytes: number = 900_000,
): Promise<{ uri: string; isTemporaryUploadFile: boolean }> {
  const source = uri.trim();
  if (!source) throw new Error("The selected photo could not be read.");

  let currentUri: string | null = null;
  try {
    for (const step of RETURN_PHOTO_COMPRESS_STEPS) {
      const result = await manipulateAsync(
        source,
        [{ resize: { width: step.maxWidth } }],
        { compress: step.quality, format: SaveFormat.JPEG },
      );
      if (currentUri && currentUri !== result.uri) {
        await FileSystem.deleteAsync(currentUri, { idempotent: true }).catch(() => undefined);
      }
      currentUri = result.uri;
      const size = await fileSizeBytes(currentUri);
      // Some platforms omit size for cache URIs — keep the prepared JPEG anyway.
      if (size == null || size <= maxBytes) {
        return { uri: currentUri, isTemporaryUploadFile: true };
      }
    }
  } catch {
    // Fall through to a clear user-facing validation error below.
  }
  // Last compressed frame is still better than failing the capture UX outright.
  if (currentUri) return { uri: currentUri, isTemporaryUploadFile: true };
  throw new Error("This photo is too large to prepare. Please choose a smaller photo and try again.");
}
