/**
 * Image Optimizer Utility
 * 原本の高解像度画像を維持しつつ、ゲーム再生用やブラウザ表示用に
 * 軽量化（リサイズ & WebP/JPEG圧縮）されたBlob URLやDataURLを生成・キャッシュします。
 */

const optimizedImageCache = new Map<string, string>();
const optimizingPromises = new Map<string, Promise<string>>();

export interface OptimizeOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  format?: 'image/webp' | 'image/jpeg';
}

/**
 * 画像URLを入力とし、指定された最大解像度と品質でリサイズ・圧縮した Blob URL を返します。
 */
export async function getOptimizedImageUrl(
  srcUrl: string,
  options: OptimizeOptions = {}
): Promise<string> {
  if (!srcUrl) return srcUrl;
  
  // Data URL (すでに小さい場合など) や Blob URL、SVGなどはスキップまたは判定
  if (srcUrl.startsWith('data:image/svg+xml') || srcUrl.startsWith('blob:')) {
    return srcUrl;
  }

  const {
    maxWidth = 640,
    maxHeight = 960,
    quality = 0.82,
    format = 'image/webp',
  } = options;

  const cacheKey = `${srcUrl}_${maxWidth}x${maxHeight}_q${quality}_${format}`;

  if (optimizedImageCache.has(cacheKey)) {
    return optimizedImageCache.get(cacheKey)!;
  }

  if (optimizingPromises.has(cacheKey)) {
    return optimizingPromises.get(cacheKey)!;
  }

  const promise = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width === 0 || height === 0) {
          resolve(srcUrl);
          return;
        }

        // 縦横比を保ちながらリサイズを計算
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(srcUrl);
          return;
        }

        // 高品質なスケーリングフィルタ設定
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(srcUrl);
              return;
            }
            const optimizedUrl = URL.createObjectURL(blob);
            optimizedImageCache.set(cacheKey, optimizedUrl);
            resolve(optimizedUrl);
          },
          format,
          quality
        );
      } catch (err) {
        console.warn('Image optimization failed, falling back to original:', err);
        resolve(srcUrl);
      }
    };

    img.onerror = () => {
      // 読み込みエラー時は元のURLを返却
      resolve(srcUrl);
    };

    img.src = srcUrl;
  });

  optimizingPromises.set(cacheKey, promise);
  
  try {
    const result = await promise;
    return result;
  } finally {
    optimizingPromises.delete(cacheKey);
  }
}

/**
 * データURL (base64) を直接リサイズ・圧縮して新しいDataURLを生成します。
 * （アセット追加時やストレージ保存用）
 */
export async function createOptimizedDataUrl(
  dataUrl: string,
  options: OptimizeOptions = {}
): Promise<string> {
  const {
    maxWidth = 640,
    maxHeight = 960,
    quality = 0.82,
    format = 'image/webp',
  } = options;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;

      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      const resDataUrl = canvas.toDataURL(format, quality);
      resolve(resDataUrl);
    };

    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
