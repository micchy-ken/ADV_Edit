/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BlogTarget, PublishJob } from '../types';

export interface ResolvedPublishLink {
  url: string;
  label: string;
  isEditUrl: boolean;
}

/**
 * はてなブログの記事編集画面 URL を組み立てる:
 *   https://blog.hatena.ne.jp/{hatenaId}/{blogId}/edit?entry={entryId}
 */
export function buildHatenaEditUrl(
  job: Pick<PublishJob, 'externalPostId'>,
  blogTarget?: Pick<BlogTarget, 'provider' | 'hatenaId' | 'blogId'> | null
): string | null {
  const rawId = (job.externalPostId || '').trim();
  if (!rawId) return null;

  const fullAtomMatch = rawId.match(
    /^https?:\/\/blog\.hatena\.ne\.jp\/([^/?#]+)\/([^/?#]+)\/atom\/entry\/([^/?#]+)/i
  );
  if (fullAtomMatch) {
    return `https://blog.hatena.ne.jp/${fullAtomMatch[1]}/${fullAtomMatch[2]}/edit?entry=${encodeURIComponent(fullAtomMatch[3])}`;
  }

  // `tag:...` 形式の Atom ID しか取れなかった場合は編集URLを組めない
  if (rawId.startsWith('tag:') || rawId.includes('://')) {
    return null;
  }

  if (blogTarget && blogTarget.provider === 'hatena' && blogTarget.hatenaId && blogTarget.blogId) {
    return `https://blog.hatena.ne.jp/${encodeURIComponent(blogTarget.hatenaId)}/${encodeURIComponent(blogTarget.blogId)}/edit?entry=${encodeURIComponent(rawId)}`;
  }

  return null;
}

/**
 * 投稿ジョブの公開設定（下書き / 公開）に応じて最適なリンク先を返す。
 * - 下書き投稿: はてなブログ API が返す仮 URL は手動公開時に時刻がズレるため、
 *   常に確実に開ける「はてなブログ編集画面 URL」を優先する。
 * - 公開投稿: そのまま本番の公開 URL を返す。
 */
export function resolvePublishJobLink(
  job: Pick<PublishJob, 'visibility' | 'publishedUrl' | 'externalPostId'>,
  blogTarget?: Pick<BlogTarget, 'provider' | 'hatenaId' | 'blogId'> | null
): ResolvedPublishLink | null {
  const editUrl = buildHatenaEditUrl(job, blogTarget);
  const publishedUrl = (job.publishedUrl || '').trim() || null;

  if (job.visibility === 'draft') {
    if (editUrl) {
      return {
        url: editUrl,
        label: '下書きを編集',
        isEditUrl: true,
      };
    }
    if (publishedUrl) {
      return {
        url: publishedUrl,
        label: '仮URLを開く',
        isEditUrl: false,
      };
    }
    return null;
  }

  if (publishedUrl) {
    return {
      url: publishedUrl,
      label: '記事を開く',
      isEditUrl: false,
    };
  }
  if (editUrl) {
    return {
      url: editUrl,
      label: '記事を編集',
      isEditUrl: true,
    };
  }
  return null;
}
