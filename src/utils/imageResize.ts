/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PreparedEyecatchImage {
  imageData: string;
  mimeType: 'image/jpeg';
  filename: string;
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_DIMENSION = 1280;
const SOFT_MAX_BYTES = 450 * 1024;

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

function toJpegFilename(rawName?: string): string {
  const base = (rawName || 'eyecatch').trim();
  const stripped = base.replace(/\.[a-zA-Z0-9]+$/, '') || 'eyecatch';
  return `${stripped}.jpg`;
}

/**
 * 任意の画像ファイル（PNG / JPEG / WebP 等）を最大 1280px・JPEG に自動変換・軽量化する。
 * はてなフォトライフ AtomAPI で確実に受け付けられる image/jpeg を出力する。
 */
export async function prepareEyecatchImage(
  file: Blob,
  originalFilename?: string
): Promise<PreparedEyecatchImage> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('画像ファイルが大きすぎます（20MB以下にしてください）。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('画像の読み込みに失敗しました。対応している画像形式か確認してください。'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('画像サイズを取得できませんでした。');
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('画像変換用キャンバスの初期化に失敗しました。');
    }

    // 透過 PNG/WebP を JPEG 化した際に黒背景にならないよう白で塗りつぶす
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let imageData = canvas.toDataURL('image/jpeg', 0.86);
    let sizeBytes = estimateDataUrlBytes(imageData);
    if (sizeBytes > SOFT_MAX_BYTES) {
      imageData = canvas.toDataURL('image/jpeg', 0.76);
      sizeBytes = estimateDataUrlBytes(imageData);
    }

    const rawName =
      originalFilename || (file instanceof File ? file.name : undefined) || 'eyecatch.jpg';

    return {
      imageData,
      mimeType: 'image/jpeg',
      filename: toJpegFilename(rawName),
      width,
      height,
      sizeBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
