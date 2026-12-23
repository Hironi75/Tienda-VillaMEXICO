const MAX_EDGE = 1440;
const STORAGE_LIMIT = 5 * 1024 * 1024;
const supported = new Set(['image/jpeg','image/png','image/webp','image/avif']);

export async function optimizeProductPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); }
    catch { throw Error('No se pudo abrir la foto. Prueba con una imagen JPEG, PNG o WebP.'); }

    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('El navegador no pudo preparar la foto.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const optimized = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve, 'image/webp', 0.86));
    // Keep the source when re-encoding would increase its size at the same resolution.
    const result = scale === 1 && supported.has(file.type) && (!optimized || file.size <= optimized.size) ? file : optimized;
    if (!result || result.size > STORAGE_LIMIT) throw Error('No se pudo reducir la foto a 5 MB. Elige una imagen más pequeña.');
    return result;
  } finally {
    URL.revokeObjectURL(url);
  }
}
