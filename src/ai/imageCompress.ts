export interface CompressedImagePayload {
  mimeType: 'image/webp' | 'image/jpeg';
  base64: string;
  width: number;
  height: number;
}

export async function compressQuestionImage(
  file: File | Blob,
  maxDim = 1536,
  quality = 0.84
): Promise<CompressedImagePayload> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not create 2D canvas context for image compression.');
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode compressed image.'));
      },
      'image/webp',
      quality
    );
  });

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  return {
    mimeType: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg',
    base64,
    width: w,
    height: h,
  };
}
