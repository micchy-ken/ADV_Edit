/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Parse YouTube tags from either:
 * - comma / Japanese comma / newline separated strings ("ADV, ノベルゲーム, Shorts")
 * - space-separated hashtags ("#Shorts #ハウルの動く城 #日常ガチャ #ビジュノベ")
 * - mixed formats
 *
 * Strips leading `#`/`＃`, deduplicates preserving order, and caps total length
 * safely under YouTube Data API's 500-character tags budget.
 */
export function parseYoutubeTags(rawTags: string): string[] {
  const rawSegments = String(rawTags || '').split(/[,、\n]+/);
  const extracted: string[] = [];

  for (const seg of rawSegments) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    if (/[#＃]/.test(trimmed)) {
      const tokens = trimmed
        .replace(/[#＃]/g, ' #')
        .split(/[\s\u3000]+/)
        .map((t) => t.trim().replace(/^[#＃]+/, ''))
        .filter(Boolean);
      extracted.push(...tokens);
    } else {
      extracted.push(trimmed);
    }
  }

  const unique = Array.from(new Set(extracted));
  const result: string[] = [];
  let totalLen = 0;
  for (const tag of unique) {
    const nextLen = totalLen + tag.length + (result.length > 0 ? 1 : 0);
    if (nextLen > 450) break;
    result.push(tag);
    totalLen = nextLen;
  }
  return result;
}

/**
 * Normalize tags into a comma-separated string compatible with both
 * existing and updated NAS publish-worker versions.
 */
export function formatYoutubeTagsForUpload(rawTags: string): string {
  return parseYoutubeTags(rawTags).join(', ');
}
