/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BgmTrack,
  BgmTrackRecord,
  BlogContentMode,
  BlogProvider,
  BlogTarget,
  BlogTargetRecord,
  BlogVisibility,
  DocumentEyecatch,
  DocumentEyecatchRecord,
  DocumentRecord,
  EditorDraft,
  EnqueueTiktokUploadInput,
  EnqueueYoutubeUploadInput,
  PublishJob,
  PublishJobRecord,
  PublishJobStatus,
  RecordFormat,
  RecordFps,
  RecordJob,
  RecordJobRecord,
  RecordJobStatus,
  RecordMode,
  RecordQueueOptions,
  RecordResolution,
  RecordStatus,
  SaveBlogTargetInput,
  SaveTiktokAccountInput,
  SaveYoutubeChannelInput,
  SaveYoutubePresetInput,
  ScenarioConfig,
  ScriptTemplate,
  ScriptTemplateKind,
  ScriptTemplateRecord,
  TiktokAccount,
  TiktokAccountRecord,
  TiktokUploadJob,
  TiktokUploadJobRecord,
  TiktokUploadJobStatus,
  YoutubeChannel,
  YoutubeChannelRecord,
  YoutubePreset,
  YoutubePresetRecord,
  YoutubeUploadJob,
  YoutubeUploadJobRecord,
  YoutubeUploadJobStatus,
  YoutubeVisibility,
} from '../types';
import { parseBlogContent } from '../utils/parser';
import { formatYoutubeTagsForUpload } from '../utils/youtubeTags';

export const POSTGREST_BASE_URL = 'https://micchy.synology.me:9945';
export const ACCESS_KEY_STORAGE_KEY = 'editor_access_key';

export class UnauthorizedError extends Error {
  public readonly status = 401;
  constructor(message = 'アクセスキーが無効です（401 Unauthorized）') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ApiRequestError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export function getStoredAccessKey(): string {
  try {
    return (window.localStorage.getItem(ACCESS_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredAccessKey(key: string): void {
  try {
    window.localStorage.setItem(ACCESS_KEY_STORAGE_KEY, key.trim());
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredAccessKey(): void {
  try {
    window.localStorage.removeItem(ACCESS_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Infer the most suitable asset ID from script text so loaded documents
 * automatically display the right character/scene insertion palette.
 */
export function detectAssetIdFromContent(
  content: string,
  scenarios: Record<string, ScenarioConfig>,
  fallbackAssetId?: string
): string {
  const scenarioKeys = Object.keys(scenarios);
  const parsed = content ? parseBlogContent(content) : [];
  const parsedId = parsed[0]?.id?.trim();

  if (scenarioKeys.length === 0) {
    return parsedId || fallbackAssetId || '未取得';
  }

  const defaultKey = fallbackAssetId && scenarios[fallbackAssetId]
    ? fallbackAssetId
    : scenarioKeys[0];

  if (!content) return defaultKey;

  const sortedKeysByLength = [...scenarioKeys].sort((a, b) => b.length - a.length);

  const matchKey = (candidate: string): string | null => {
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    if (scenarios[trimmed]) return trimmed;
    const baseBeforeQuote = trimmed.split('「')[0].trim();
    if (baseBeforeQuote && scenarios[baseBeforeQuote]) return baseBeforeQuote;
    const partial = sortedKeysByLength.find(
      (k) => trimmed.includes(k) || k.includes(trimmed)
    );
    return partial ?? null;
  };

  // 1. Try parsed scenario header ID first
  if (parsedId) {
    const matched = matchKey(parsedId);
    if (matched) return matched;
  }

  // 2. Scan all bracket tags (【...】 / ［...］ / [...]) in order of appearance
  const STRUCTURAL_TAGS = new Set([
    'タイトル',
    'title',
    'シーン',
    '登場人物',
    'スポット',
    'スポット終了',
    'アイテム',
    'おわり',
    '終了',
    '終了タグ',
    '続く',
  ]);
  const tagRegex = /(?:【|［|\[)\s*([^\n【】［］\[\]]+?)\s*(?:】|］|\])/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(content)) !== null) {
    const rawTag = tagMatch[1].trim();
    if (!rawTag) continue;
    if (STRUCTURAL_TAGS.has(rawTag) || STRUCTURAL_TAGS.has(rawTag.toLowerCase())) {
      continue;
    }
    const matched = matchKey(rawTag);
    if (matched) return matched;
  }

  // 3. Final direct check against full-width bracketed keys
  for (const key of sortedKeysByLength) {
    if (content.includes(`【${key}】`)) {
      return key;
    }
  }

  return defaultKey;
}

/**
 * Generate a clean, immediately playable starter script for a chosen asset.
 */
export function buildStarterScript(asset: ScenarioConfig, title?: string): string {
  const charKeys = Object.keys(asset.characters);
  const sceneKeys = Object.keys(asset.scenes);

  const firstScene = sceneKeys.includes('標準') ? '標準' : sceneKeys[0] || '標準';
  const initialChars = charKeys.slice(0, 2);
  const scriptTitle = title?.trim() || `${asset.id} の新規エピソード`;

  const lines: string[] = [
    '【タイトル】',
    scriptTitle,
    '',
    `【${asset.id}】`,
    `【シーン】${firstScene}`,
  ];

  if (initialChars.length > 0) {
    lines.push(`【登場人物】${initialChars.join('、')}`);
    lines.push('');
    lines.push(`${initialChars[0]}: ここから会話シナリオを書き始められます。`);
    if (initialChars[1]) {
      lines.push(`${initialChars[1]}: 左側のパレットから役名やシーンをワンクリックで挿入できます。`);
    }
  } else {
    lines.push('');
    lines.push('ここにナレーションやセリフを入力してください。');
  }

  lines.push('');
  lines.push('【おわり】');

  return lines.join('\n');
}

function normalizeRecordStatus(value: unknown): RecordStatus {
  if (
    value === 'none' ||
    value === 'queued' ||
    value === 'recording' ||
    value === 'done' ||
    value === 'failed'
  ) {
    return value;
  }
  return 'none';
}

function normalizeRecordFormat(value: unknown): RecordFormat {
  if (value === 'horizontal') {
    return 'horizontal';
  }
  return 'vertical';
}

function normalizeRecordMode(value: unknown): RecordMode {
  if (value === 'ending' || value === 'all' || value === 'cinema') {
    return value;
  }
  return 'cinema';
}

function normalizeRecordDuration(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 30;
  return Math.max(5, Math.min(600, Math.round(n)));
}

function normalizeRecordResolution(value: unknown): RecordResolution {
  if (typeof value === 'string' && value.trim().toLowerCase() === '4k') {
    return '4k';
  }
  return '1080p';
}

function normalizeRecordFps(value: unknown): RecordFps {
  const n = typeof value === 'number' ? value : Number(value);
  return n === 60 ? 60 : 30;
}

function normalizeRecordJobStatus(value: unknown): RecordJobStatus {
  if (
    value === 'queued' ||
    value === 'recording' ||
    value === 'done' ||
    value === 'failed' ||
    value === 'canceled'
  ) {
    return value;
  }
  return 'queued';
}

function normalizeNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapRecordJobRow(row: RecordJobRecord): RecordJob {
  return {
    id: row.id,
    documentId: row.document_id,
    title: typeof row.title === 'string' && row.title.trim() ? row.title : '無題のドキュメント',
    status: normalizeRecordJobStatus(row.status),
    format: normalizeRecordFormat(row.record_format),
    mode: normalizeRecordMode(row.record_mode),
    duration: normalizeRecordDuration(row.record_duration),
    resolution: normalizeRecordResolution(row.record_resolution),
    fps: normalizeRecordFps(row.record_fps),
    tempo: normalizeNullableNumber(row.record_tmp),
    params: typeof row.record_params === 'string' && row.record_params.trim() ? row.record_params : null,
    outputFile: typeof row.output_file === 'string' && row.output_file.trim() ? row.output_file : null,
    videoDurationSec: normalizeNullableNumber(row.video_duration_sec),
    elapsedSec: normalizeNullableNumber(row.elapsed_sec),
    errorMessage:
      typeof row.error_message === 'string' && row.error_message.trim() ? row.error_message : null,
    createdAt: row.created_at,
    startedAt: typeof row.started_at === 'string' && row.started_at.trim() ? row.started_at : null,
    finishedAt:
      typeof row.finished_at === 'string' && row.finished_at.trim() ? row.finished_at : null,
  };
}

function normalizeTemplateKind(value: unknown): ScriptTemplateKind {
  return value === 'footer' ? 'footer' : 'header';
}

function mapScriptTemplateRow(row: ScriptTemplateRecord): ScriptTemplate {
  const sortNum = typeof row.sort_order === 'number' ? row.sort_order : Number(row.sort_order);
  return {
    id: row.id,
    kind: normalizeTemplateKind(row.kind),
    name: typeof row.name === 'string' && row.name.trim() ? row.name : '無題テンプレート',
    content: typeof row.content === 'string' ? row.content : '',
    sortOrder: Number.isFinite(sortNum) ? Math.round(sortNum) : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeBlogProvider(value: unknown): BlogProvider {
  return value === 'note' ? 'note' : 'hatena';
}

function normalizeBlogContentMode(value: unknown): BlogContentMode {
  if (value === 'plain' || value === 'html-raw') return value;
  return 'html-wysiwyg';
}

function normalizeBlogVisibility(value: unknown): BlogVisibility {
  return value === 'publish' ? 'publish' : 'draft';
}

function normalizePublishJobStatus(value: unknown): PublishJobStatus {
  if (
    value === 'queued' ||
    value === 'publishing' ||
    value === 'done' ||
    value === 'failed' ||
    value === 'canceled'
  ) {
    return value;
  }
  return 'queued';
}

function mapBlogTargetRow(row: BlogTargetRecord): BlogTarget {
  const sortNum = typeof row.sort_order === 'number' ? row.sort_order : Number(row.sort_order);
  return {
    id: row.id,
    name: typeof row.name === 'string' && row.name.trim() ? row.name : '無題ブログ',
    provider: normalizeBlogProvider(row.provider),
    hatenaId: typeof row.hatena_id === 'string' ? row.hatena_id : '',
    blogId: typeof row.blog_id === 'string' ? row.blog_id : '',
    endpointUrl: typeof row.endpoint_url === 'string' ? row.endpoint_url : '',
    contentMode: normalizeBlogContentMode(row.content_mode),
    defaultHeaderId:
      typeof row.default_header_id === 'string' && row.default_header_id.trim()
        ? row.default_header_id
        : null,
    defaultFooterId:
      typeof row.default_footer_id === 'string' && row.default_footer_id.trim()
        ? row.default_footer_id
        : null,
    defaultVisibility: normalizeBlogVisibility(row.default_visibility),
    defaultCategories: typeof row.default_categories === 'string' ? row.default_categories : '',
    hasCredentials: Boolean(row.has_credentials),
    sortOrder: Number.isFinite(sortNum) ? Math.round(sortNum) : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeYoutubeVisibility(value: unknown): YoutubeVisibility {
  if (value === 'public' || value === 'unlisted') return value;
  return 'private';
}

function normalizeYoutubeUploadStatus(value: unknown): YoutubeUploadJobStatus {
  if (
    value === 'queued' ||
    value === 'uploading' ||
    value === 'done' ||
    value === 'failed' ||
    value === 'canceled'
  ) {
    return value;
  }
  return 'queued';
}

function mapYoutubeChannelRow(row: YoutubeChannelRecord): YoutubeChannel {
  return {
    id: row.id,
    name: typeof row.name === 'string' && row.name.trim() ? row.name : 'YouTubeチャンネル',
    defaultDescription: typeof row.default_description === 'string' ? row.default_description : '',
    defaultTags: typeof row.default_tags === 'string' ? row.default_tags : '',
    defaultCategoryId:
      typeof row.default_category_id === 'string' && row.default_category_id.trim()
        ? row.default_category_id.trim()
        : '24',
    defaultVisibility: normalizeYoutubeVisibility(row.default_visibility),
    defaultMadeForKids: Boolean(row.default_made_for_kids),
    hasCredentials: Boolean(row.has_credentials),
    sortOrder: typeof row.sort_order === 'number' && Number.isFinite(row.sort_order) ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeNullableYoutubeVisibility(value: unknown): YoutubeVisibility | null {
  if (value === 'private' || value === 'unlisted' || value === 'public') return value;
  return null;
}

function normalizeNullableBgmVolume(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(5, Math.min(100, Math.round(n)));
}

function mapYoutubePresetRow(row: YoutubePresetRecord): YoutubePreset {
  const sortNum = typeof row.sort_order === 'number' ? row.sort_order : Number(row.sort_order);
  return {
    id: row.id,
    name: typeof row.name === 'string' && row.name.trim() ? row.name : '無題プリセット',
    description: typeof row.description === 'string' ? row.description : '',
    tags: typeof row.tags === 'string' ? row.tags : '',
    categoryId:
      typeof row.category_id === 'string' && row.category_id.trim()
        ? row.category_id.trim()
        : null,
    visibility: normalizeNullableYoutubeVisibility(row.visibility),
    bgmFilename:
      typeof row.bgm_filename === 'string' && row.bgm_filename.trim()
        ? row.bgm_filename.trim()
        : null,
    bgmVolume: normalizeNullableBgmVolume(row.bgm_volume),
    edBgmFilename:
      typeof row.ed_bgm_filename === 'string' && row.ed_bgm_filename.trim()
        ? row.ed_bgm_filename.trim()
        : null,
    edBgmVolume: normalizeNullableBgmVolume(row.ed_bgm_volume),
    sortOrder: Number.isFinite(sortNum) ? Math.round(sortNum) : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapYoutubeUploadJobRow(row: YoutubeUploadJobRecord): YoutubeUploadJob {
  return {
    id: row.id,
    recordJobId:
      typeof row.record_job_id === 'string' && row.record_job_id.trim() ? row.record_job_id : null,
    documentId: row.document_id,
    youtubeChannelId: row.youtube_channel_id,
    channelName:
      typeof row.channel_name === 'string' && row.channel_name.trim()
        ? row.channel_name
        : 'YouTube',
    videoFilename: typeof row.video_filename === 'string' ? row.video_filename : '',
    videoFormat: normalizeRecordFormat(row.video_format),
    videoMode: normalizeRecordMode(row.video_mode),
    title: typeof row.title === 'string' && row.title.trim() ? row.title : '無題',
    description: typeof row.description === 'string' ? row.description : '',
    tags: typeof row.tags === 'string' ? row.tags : '',
    categoryId:
      typeof row.category_id === 'string' && row.category_id.trim() ? row.category_id.trim() : '24',
    visibility: normalizeYoutubeVisibility(row.visibility),
    publishAt:
      typeof row.publish_at === 'string' && row.publish_at.trim() ? row.publish_at : null,
    madeForKids: Boolean(row.made_for_kids),
    useEyecatchThumbnail: row.use_eyecatch_thumbnail !== false,
    bgmFilename:
      typeof row.bgm_filename === 'string' && row.bgm_filename.trim()
        ? row.bgm_filename.trim()
        : null,
    bgmVolume:
      typeof row.bgm_volume === 'number' && Number.isFinite(row.bgm_volume)
        ? Math.max(5, Math.min(100, Math.round(row.bgm_volume)))
        : 50,
    edBgmFilename:
      typeof row.ed_bgm_filename === 'string' && row.ed_bgm_filename.trim()
        ? row.ed_bgm_filename.trim()
        : null,
    edBgmVolume:
      typeof row.ed_bgm_volume === 'number' && Number.isFinite(row.ed_bgm_volume)
        ? Math.max(5, Math.min(100, Math.round(row.ed_bgm_volume)))
        : 60,
    edStartSec:
      typeof row.ed_start_sec === 'number' && Number.isFinite(row.ed_start_sec)
        ? row.ed_start_sec
        : null,
    bgmFadeOutSec:
      typeof row.bgm_fade_out_sec === 'number' && Number.isFinite(row.bgm_fade_out_sec)
        ? row.bgm_fade_out_sec
        : 2.0,
    status: normalizeYoutubeUploadStatus(row.status),
    youtubeVideoId:
      typeof row.youtube_video_id === 'string' && row.youtube_video_id.trim()
        ? row.youtube_video_id
        : null,
    youtubeUrl:
      typeof row.youtube_url === 'string' && row.youtube_url.trim() ? row.youtube_url : null,
    thumbnailApplied: Boolean(row.thumbnail_applied),
    errorMessage:
      typeof row.error_message === 'string' && row.error_message.trim() ? row.error_message : null,
    createdAt: row.created_at,
    startedAt:
      typeof row.started_at === 'string' && row.started_at.trim() ? row.started_at : null,
    finishedAt:
      typeof row.finished_at === 'string' && row.finished_at.trim() ? row.finished_at : null,
  };
}

function normalizeTiktokUploadStatus(value: unknown): TiktokUploadJobStatus {
  if (
    value === 'queued' ||
    value === 'uploading' ||
    value === 'done' ||
    value === 'failed' ||
    value === 'canceled'
  ) {
    return value;
  }
  return 'queued';
}

function mapTiktokAccountRow(row: TiktokAccountRecord): TiktokAccount {
  return {
    id: row.id,
    name: typeof row.name === 'string' && row.name.trim() ? row.name : 'TikTokアカウント',
    hasCredentials: Boolean(row.has_credentials),
    sortOrder: typeof row.sort_order === 'number' && Number.isFinite(row.sort_order) ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTiktokUploadJobRow(row: TiktokUploadJobRecord): TiktokUploadJob {
  return {
    id: row.id,
    recordJobId:
      typeof row.record_job_id === 'string' && row.record_job_id.trim() ? row.record_job_id : null,
    documentId: row.document_id,
    tiktokAccountId: row.tiktok_account_id,
    accountName:
      typeof row.account_name === 'string' && row.account_name.trim() ? row.account_name : 'TikTok',
    videoFilename: typeof row.video_filename === 'string' ? row.video_filename : '',
    videoFormat: normalizeRecordFormat(row.video_format),
    videoMode: normalizeRecordMode(row.video_mode),
    title: typeof row.title === 'string' && row.title.trim() ? row.title : '無題',
    bgmFilename:
      typeof row.bgm_filename === 'string' && row.bgm_filename.trim()
        ? row.bgm_filename.trim()
        : null,
    bgmVolume:
      typeof row.bgm_volume === 'number' && Number.isFinite(row.bgm_volume)
        ? Math.max(5, Math.min(100, Math.round(row.bgm_volume)))
        : 50,
    edBgmFilename:
      typeof row.ed_bgm_filename === 'string' && row.ed_bgm_filename.trim()
        ? row.ed_bgm_filename.trim()
        : null,
    edBgmVolume:
      typeof row.ed_bgm_volume === 'number' && Number.isFinite(row.ed_bgm_volume)
        ? Math.max(5, Math.min(100, Math.round(row.ed_bgm_volume)))
        : 60,
    edStartSec:
      typeof row.ed_start_sec === 'number' && Number.isFinite(row.ed_start_sec)
        ? row.ed_start_sec
        : null,
    bgmFadeOutSec:
      typeof row.bgm_fade_out_sec === 'number' && Number.isFinite(row.bgm_fade_out_sec)
        ? row.bgm_fade_out_sec
        : 2.0,
    status: normalizeTiktokUploadStatus(row.status),
    tiktokPublishId:
      typeof row.tiktok_publish_id === 'string' && row.tiktok_publish_id.trim()
        ? row.tiktok_publish_id
        : null,
    errorMessage:
      typeof row.error_message === 'string' && row.error_message.trim() ? row.error_message : null,
    createdAt: row.created_at,
    startedAt:
      typeof row.started_at === 'string' && row.started_at.trim() ? row.started_at : null,
    finishedAt:
      typeof row.finished_at === 'string' && row.finished_at.trim() ? row.finished_at : null,
  };
}

export const EYECATCH_MARKER = '<!-- ADV_EYECATCH_IMAGE -->';

function mapDocumentEyecatchRow(row: DocumentEyecatchRecord): DocumentEyecatch {
  return {
    documentId: row.document_id,
    imageData: row.image_data,
    mimeType: typeof row.mime_type === 'string' && row.mime_type.trim() ? row.mime_type : 'image/jpeg',
    filename: typeof row.filename === 'string' && row.filename.trim() ? row.filename : 'eyecatch.jpg',
    width: typeof row.width === 'number' && Number.isFinite(row.width) ? row.width : null,
    height: typeof row.height === 'number' && Number.isFinite(row.height) ? row.height : null,
    sizeBytes:
      typeof row.size_bytes === 'number' && Number.isFinite(row.size_bytes) ? row.size_bytes : null,
    updatedAt: row.updated_at,
  };
}

function mapPublishJobRow(row: PublishJobRecord): PublishJob {
  return {
    id: row.id,
    documentId: row.document_id,
    blogTargetId: row.blog_target_id,
    blogName: typeof row.blog_name === 'string' && row.blog_name.trim() ? row.blog_name : 'ブログ',
    title: typeof row.title === 'string' && row.title.trim() ? row.title : '無題',
    bodyContent: typeof row.body_content === 'string' ? row.body_content : '',
    visibility: normalizeBlogVisibility(row.visibility),
    categories: typeof row.categories === 'string' ? row.categories : '',
    scheduledAt:
      typeof row.scheduled_at === 'string' && row.scheduled_at.trim() ? row.scheduled_at : null,
    status: normalizePublishJobStatus(row.status),
    publishedUrl:
      typeof row.published_url === 'string' && row.published_url.trim() ? row.published_url : null,
    externalPostId:
      typeof row.external_post_id === 'string' && row.external_post_id.trim()
        ? row.external_post_id
        : null,
    eyecatchUrl:
      typeof row.eyecatch_url === 'string' && row.eyecatch_url.trim() ? row.eyecatch_url : null,
    errorMessage:
      typeof row.error_message === 'string' && row.error_message.trim() ? row.error_message : null,
    createdAt: row.created_at,
    startedAt:
      typeof row.started_at === 'string' && row.started_at.trim() ? row.started_at : null,
    finishedAt:
      typeof row.finished_at === 'string' && row.finished_at.trim() ? row.finished_at : null,
  };
}

function mapDocumentToDraft(
  doc: DocumentRecord,
  scenarios: Record<string, ScenarioConfig>,
  preferredAssetId?: string
): EditorDraft {
  const content = typeof doc.content === 'string' ? doc.content : '';
  return {
    id: doc.id,
    title: typeof doc.title === 'string' && doc.title.trim() ? doc.title : '無題のドキュメント',
    assetId: detectAssetIdFromContent(content, scenarios, preferredAssetId),
    content,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
    archived: Boolean(doc.archived),
    recordStatus: normalizeRecordStatus(doc.record_status),
    recordFormat: normalizeRecordFormat(doc.record_format),
    recordMode: normalizeRecordMode(doc.record_mode),
    recordDuration: normalizeRecordDuration(doc.record_duration),
    recordResolution: normalizeRecordResolution(doc.record_resolution),
    recordFps: normalizeRecordFps(doc.record_fps),
    recordFile: typeof doc.record_file === 'string' && doc.record_file.trim() ? doc.record_file : null,
    recordError:
      typeof doc.record_error === 'string' && doc.record_error.trim() ? doc.record_error : null,
    recordedAt: typeof doc.recorded_at === 'string' && doc.recorded_at.trim() ? doc.recorded_at : null,
  };
}

function assertValidDocumentId(id: string): string {
  const trimmed = id.trim();
  if (!trimmed || !/^[0-9a-fA-F-]+$/.test(trimmed)) {
    throw new Error('無効なドキュメントIDです。');
  }
  return encodeURIComponent(trimmed);
}

async function postgrestFetch(
  path: string,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: Record<string, unknown>;
    extraHeaders?: Record<string, string>;
    accessKeyOverride?: string;
  }
): Promise<Response> {
  const token = (options.accessKeyOverride ?? getStoredAccessKey()).trim();
  if (!token) {
    throw new UnauthorizedError('アクセスキーが設定されていません。');
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.extraHeaders || {}),
  };

  let response: Response;
  try {
    response = await fetch(`${POSTGREST_BASE_URL}${path}`, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiRequestError(
      0,
      '自宅サーバー（PostgREST）に接続できませんでした。ネットワークやCORS・SSL設定を確認してください。'
    );
  }

  if (response.status === 401) {
    throw new UnauthorizedError(
      'アクセスキーの認証に失敗しました（401）。正しいアクセスキーを再入力してください。'
    );
  }

  if (!response.ok) {
    let detail = '';
    try {
      const text = await response.text();
      if (text) detail = `: ${text.slice(0, 160)}`;
    } catch {
      // Ignore body read error
    }
    throw new ApiRequestError(
      response.status,
      `APIリクエストに失敗しました（HTTP ${response.status}）${detail}`
    );
  }

  return response;
}

export interface RecordStatusSnapshot {
  id: string;
  recordStatus: RecordStatus;
  recordFormat: RecordFormat;
  recordMode: RecordMode;
  recordDuration: number;
  recordResolution: RecordResolution;
  recordFps: RecordFps;
  recordFile: string | null;
  recordError: string | null;
  recordedAt: string | null;
}

class PostgrestDraftRepository {
  private discoveredDocumentColumns = new Set<string>();

  async list(
    scenarios: Record<string, ScenarioConfig>,
    accessKeyOverride?: string
  ): Promise<EditorDraft[]> {
    const res = await postgrestFetch('/documents?select=*&order=updated_at.desc', {
      method: 'GET',
      accessKeyOverride,
    });
    const rows = (await res.json()) as DocumentRecord[];
    if (!Array.isArray(rows)) return [];

    if (rows.length > 0 && rows[0] && typeof rows[0] === 'object') {
      this.discoveredDocumentColumns = new Set(Object.keys(rows[0]));
    }

    return rows.map((row) => mapDocumentToDraft(row, scenarios));
  }

  async fetchRecordStatuses(ids: string[]): Promise<RecordStatusSnapshot[]> {
    const validIds = ids
      .map((id) => id.trim())
      .filter((id) => /^[0-9a-fA-F-]+$/.test(id));
    if (validIds.length === 0) return [];

    const columns = [
      'id',
      'record_status',
      'record_format',
      'record_mode',
      'record_duration',
      'record_file',
      'record_error',
      'recorded_at',
    ];
    if (this.discoveredDocumentColumns.has('record_resolution')) {
      columns.push('record_resolution');
    }
    if (this.discoveredDocumentColumns.has('record_fps')) {
      columns.push('record_fps');
    }

    const res = await postgrestFetch(
      `/documents?select=${columns.join(',')}&id=in.(${validIds.join(',')})`,
      { method: 'GET' }
    );
    const rows = (await res.json()) as Partial<DocumentRecord>[];
    if (!Array.isArray(rows)) return [];

    return rows
      .filter((row): row is Partial<DocumentRecord> & { id: string } => Boolean(row && row.id))
      .map((row) => ({
        id: row.id,
        recordStatus: normalizeRecordStatus(row.record_status),
        recordFormat: normalizeRecordFormat(row.record_format),
        recordMode: normalizeRecordMode(row.record_mode),
        recordDuration: normalizeRecordDuration(row.record_duration),
        recordResolution: normalizeRecordResolution(row.record_resolution),
        recordFps: normalizeRecordFps(row.record_fps),
        recordFile:
          typeof row.record_file === 'string' && row.record_file.trim()
            ? row.record_file
            : null,
        recordError:
          typeof row.record_error === 'string' && row.record_error.trim()
            ? row.record_error
            : null,
        recordedAt:
          typeof row.recorded_at === 'string' && row.recorded_at.trim()
            ? row.recorded_at
            : null,
      }));
  }

  async create(
    input: { title: string; assetId: string; content: string },
    scenarios: Record<string, ScenarioConfig>
  ): Promise<EditorDraft> {
    const res = await postgrestFetch('/documents', {
      method: 'POST',
      extraHeaders: {
        Prefer: 'return=representation',
      },
      body: {
        title: input.title.trim() || `${input.assetId} の新規シナリオ`,
        content: input.content,
        archived: false,
      },
    });

    const data = (await res.json()) as DocumentRecord | DocumentRecord[];
    const created = Array.isArray(data) ? data[0] : data;
    if (!created || !created.id) {
      throw new ApiRequestError(500, '作成されたドキュメントのレスポンスが空でした。');
    }

    return mapDocumentToDraft(created, scenarios, input.assetId);
  }

  async update(
    id: string,
    payload: { title: string; content: string },
    scenarios: Record<string, ScenarioConfig>,
    preferredAssetId?: string
  ): Promise<{ updatedAt: string; draft?: EditorDraft }> {
    const encodedId = assertValidDocumentId(id);
    const updatedAt = new Date().toISOString();

    const res = await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'PATCH',
      extraHeaders: {
        Prefer: 'return=representation',
      },
      body: {
        title: payload.title,
        content: payload.content,
        updated_at: updatedAt,
      },
    });

    if (res.status === 204) {
      return { updatedAt };
    }

    try {
      const data = (await res.json()) as DocumentRecord | DocumentRecord[];
      const row = Array.isArray(data) ? data[0] : data;
      if (row && row.id) {
        return {
          updatedAt: row.updated_at || updatedAt,
          draft: mapDocumentToDraft(row, scenarios, preferredAssetId),
        };
      }
    } catch {
      // Empty response body is fine for PATCH
    }

    return { updatedAt };
  }

  async setArchived(id: string, archived: boolean): Promise<boolean> {
    const encodedId = assertValidDocumentId(id);
    const res = await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'PATCH',
      extraHeaders: {
        Prefer: 'return=representation',
      },
      body: {
        archived,
      },
    });

    if (res.status === 204) {
      return archived;
    }

    try {
      const data = (await res.json()) as DocumentRecord | DocumentRecord[];
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.archived === 'boolean') {
        return row.archived;
      }
    } catch {
      // Empty response body is fine for PATCH
    }

    return archived;
  }

  async queueRecording(
    id: string,
    format: RecordFormat,
    options?: RecordQueueOptions
  ): Promise<{
    recordStatus: RecordStatus;
    recordFormat: RecordFormat;
    recordMode: RecordMode;
    recordDuration: number;
    recordResolution: RecordResolution;
    recordFps: RecordFps;
    recordError: string | null;
    updatedAt: string;
  }> {
    const encodedId = assertValidDocumentId(id);
    const updatedAt = new Date().toISOString();

    const recordMode: RecordMode = options?.recordMode
      ? normalizeRecordMode(options.recordMode)
      : options?.playbackScope === 'ending'
        ? 'ending'
        : options?.playbackScope === 'all'
          ? 'all'
          : 'cinema';
    const recordDuration = normalizeRecordDuration(options?.durationSec);
    const recordResolution = normalizeRecordResolution(options?.resolution);
    const recordFps = normalizeRecordFps(options?.fps);

    const body: Record<string, unknown> = {
      record_status: 'queued',
      record_format: format,
      record_mode: recordMode,
      record_duration: recordDuration,
      record_error: null,
      updated_at: updatedAt,
    };

    if (this.discoveredDocumentColumns.has('record_resolution')) {
      body.record_resolution = recordResolution;
    }
    if (this.discoveredDocumentColumns.has('record_fps')) {
      body.record_fps = recordFps;
    }

    if (options) {
      const tempo =
        typeof options.tempo === 'number' && Number.isFinite(options.tempo) && options.tempo > 0
          ? Math.max(1, Math.min(999, Math.round(options.tempo)))
          : undefined;
      const tmpSuffix = tempo !== undefined ? `&tmp=${tempo}` : '';
      const queryParams =
        options.queryParams ??
        (recordMode === 'ending'
          ? `mode=ending&duration=${recordDuration}${tmpSuffix}`
          : recordMode === 'all'
            ? `mode=all&duration=${recordDuration}${tmpSuffix}`
            : 'mode=cinema');

      if (this.discoveredDocumentColumns.has('record_params')) {
        body.record_params = queryParams;
      }
      if (this.discoveredDocumentColumns.has('record_tempo')) {
        body.record_tempo = recordMode === 'cinema' ? null : (tempo ?? null);
      }
      if (this.discoveredDocumentColumns.has('record_tmp')) {
        body.record_tmp = recordMode === 'cinema' ? null : (tempo ?? null);
      }
    }

    const res = await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'PATCH',
      extraHeaders: {
        Prefer: 'return=representation',
      },
      body,
    });

    if (res.status === 204) {
      return {
        recordStatus: 'queued',
        recordFormat: format,
        recordMode,
        recordDuration,
        recordResolution,
        recordFps,
        recordError: null,
        updatedAt,
      };
    }

    try {
      const data = (await res.json()) as DocumentRecord | DocumentRecord[];
      const row = Array.isArray(data) ? data[0] : data;
      if (row && row.id) {
        return {
          recordStatus: normalizeRecordStatus(row.record_status ?? 'queued'),
          recordFormat: normalizeRecordFormat(row.record_format ?? format),
          recordMode: normalizeRecordMode(row.record_mode ?? recordMode),
          recordDuration: normalizeRecordDuration(row.record_duration ?? recordDuration),
          recordResolution: normalizeRecordResolution(row.record_resolution ?? recordResolution),
          recordFps: normalizeRecordFps(row.record_fps ?? recordFps),
          recordError:
            typeof row.record_error === 'string' && row.record_error.trim()
              ? row.record_error
              : null,
          updatedAt: row.updated_at || updatedAt,
        };
      }
    } catch {
      // Empty response body is fine for PATCH
    }

    return {
      recordStatus: 'queued',
      recordFormat: format,
      recordMode,
      recordDuration,
      recordResolution,
      recordFps,
      recordError: null,
      updatedAt,
    };
  }

  async remove(id: string): Promise<void> {
    const encodedId = assertValidDocumentId(id);
    await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listRecordJobs(
    limit = 100,
    accessKeyOverride?: string
  ): Promise<{ available: boolean; jobs: RecordJob[] }> {
    try {
      const res = await postgrestFetch(
        `/record_jobs?select=*&order=created_at.desc&limit=${Math.max(1, Math.min(300, limit))}`,
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as RecordJobRecord[];
      if (!Array.isArray(rows)) return { available: true, jobs: [] };
      return { available: true, jobs: rows.map(mapRecordJobRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, jobs: [] };
      }
      throw err;
    }
  }

  async enqueueRecordJob(
    documentId: string,
    title: string,
    format: RecordFormat,
    options?: RecordQueueOptions
  ): Promise<RecordJob> {
    const cleanDocId = documentId.trim();
    assertValidDocumentId(cleanDocId);

    const recordMode: RecordMode = options?.recordMode
      ? normalizeRecordMode(options.recordMode)
      : options?.playbackScope === 'ending'
        ? 'ending'
        : options?.playbackScope === 'all'
          ? 'all'
          : 'cinema';
    const recordDuration = normalizeRecordDuration(options?.durationSec);
    const recordResolution = normalizeRecordResolution(options?.resolution);
    const recordFps = normalizeRecordFps(options?.fps);
    const tempo =
      typeof options?.tempo === 'number' && Number.isFinite(options.tempo) && options.tempo > 0
        ? Math.max(1, Math.min(999, Math.round(options.tempo)))
        : null;
    const tmpSuffix = tempo !== null ? `&tmp=${tempo}` : '';
    const queryParams =
      options?.queryParams ??
      (recordMode === 'ending'
        ? `mode=ending&duration=${recordDuration}${tmpSuffix}`
        : recordMode === 'all'
          ? `mode=all&duration=${recordDuration}${tmpSuffix}`
          : 'mode=cinema');

    const res = await postgrestFetch('/record_jobs', {
      method: 'POST',
      extraHeaders: {
        Prefer: 'return=representation',
      },
      body: {
        document_id: cleanDocId,
        title: title.trim() || '無題のドキュメント',
        status: 'queued',
        record_format: format,
        record_mode: recordMode,
        record_duration: recordDuration,
        record_resolution: recordResolution,
        record_fps: recordFps,
        record_tmp: recordMode === 'cinema' ? null : tempo,
        record_params: queryParams,
      },
    });

    const data = (await res.json()) as RecordJobRecord | RecordJobRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, '録画ジョブの作成レスポンスが空でした。');
    }
    return mapRecordJobRow(row);
  }

  async cancelRecordJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/record_jobs?id=eq.${encodedId}&status=eq.queued`, {
      method: 'PATCH',
      body: {
        status: 'canceled',
        finished_at: new Date().toISOString(),
      },
    });
  }

  async deleteRecordJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/record_jobs?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listTemplates(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; templates: ScriptTemplate[] }> {
    try {
      const res = await postgrestFetch(
        '/script_templates?select=*&order=sort_order.asc,updated_at.desc',
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as ScriptTemplateRecord[];
      if (!Array.isArray(rows)) return { available: true, templates: [] };
      return { available: true, templates: rows.map(mapScriptTemplateRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, templates: [] };
      }
      throw err;
    }
  }

  async createTemplate(input: {
    kind: ScriptTemplateKind;
    name: string;
    content: string;
    sortOrder?: number;
  }): Promise<ScriptTemplate> {
    const now = new Date().toISOString();
    const res = await postgrestFetch('/script_templates', {
      method: 'POST',
      extraHeaders: { Prefer: 'return=representation' },
      body: {
        kind: input.kind,
        name: input.name.trim() || (input.kind === 'header' ? '新しいヘッダ' : '新しいフッタ'),
        content: input.content,
        sort_order: typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
          ? Math.round(input.sortOrder)
          : 0,
        updated_at: now,
      },
    });
    const data = (await res.json()) as ScriptTemplateRecord | ScriptTemplateRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'テンプレートの作成レスポンスが空でした。');
    }
    return mapScriptTemplateRow(row);
  }

  async updateTemplate(
    id: string,
    patch: { name: string; content: string; sortOrder?: number }
  ): Promise<ScriptTemplate> {
    const encodedId = assertValidDocumentId(id);
    const now = new Date().toISOString();
    const body: Record<string, unknown> = {
      name: patch.name.trim() || '無題テンプレート',
      content: patch.content,
      updated_at: now,
    };
    if (typeof patch.sortOrder === 'number' && Number.isFinite(patch.sortOrder)) {
      body.sort_order = Math.round(patch.sortOrder);
    }

    const res = await postgrestFetch(`/script_templates?id=eq.${encodedId}`, {
      method: 'PATCH',
      extraHeaders: { Prefer: 'return=representation' },
      body,
    });
    const data = (await res.json()) as ScriptTemplateRecord | ScriptTemplateRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'テンプレートの更新レスポンスが空でした。');
    }
    return mapScriptTemplateRow(row);
  }

  async deleteTemplate(id: string): Promise<void> {
    const encodedId = assertValidDocumentId(id);
    await postgrestFetch(`/script_templates?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listBlogTargets(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; targets: BlogTarget[] }> {
    try {
      const res = await postgrestFetch(
        '/blog_targets_public?select=*&order=sort_order.asc,updated_at.desc',
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as BlogTargetRecord[];
      if (!Array.isArray(rows)) return { available: true, targets: [] };
      return { available: true, targets: rows.map(mapBlogTargetRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, targets: [] };
      }
      throw err;
    }
  }

  async saveBlogTarget(input: SaveBlogTargetInput): Promise<BlogTarget> {
    const res = await postgrestFetch('/rpc/save_blog_target', {
      method: 'POST',
      body: {
        p_id: input.id || null,
        p_name: input.name.trim(),
        p_provider: input.provider || 'hatena',
        p_hatena_id: input.hatenaId.trim(),
        p_blog_id: input.blogId.trim(),
        p_endpoint_url: (input.endpointUrl || '').trim(),
        p_content_mode: input.contentMode,
        p_default_header_id: input.defaultHeaderId || null,
        p_default_footer_id: input.defaultFooterId || null,
        p_default_visibility: input.defaultVisibility,
        p_default_categories: input.defaultCategories.trim(),
        p_api_key: input.apiKey && input.apiKey.trim() ? input.apiKey.trim() : null,
        p_sort_order: Number.isFinite(input.sortOrder) ? Math.round(input.sortOrder) : 0,
      },
    });
    const data = (await res.json()) as BlogTargetRecord | BlogTargetRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'ブログ連携先の保存レスポンスが空でした。');
    }
    return mapBlogTargetRow(row);
  }

  async deleteBlogTarget(id: string): Promise<void> {
    assertValidDocumentId(id);
    await postgrestFetch('/rpc/delete_blog_target', {
      method: 'POST',
      body: { p_id: id.trim() },
    });
  }

  async listPublishJobs(
    limit = 100,
    accessKeyOverride?: string
  ): Promise<{ available: boolean; jobs: PublishJob[] }> {
    const safeLimit = Math.max(1, Math.min(300, limit));
    const baseCols =
      'id,document_id,blog_target_id,blog_name,title,body_content,visibility,categories,scheduled_at,status,published_url,external_post_id,error_message,created_at,started_at,finished_at';
    try {
      const res = await postgrestFetch(
        `/publish_jobs?select=${baseCols},eyecatch_url&order=created_at.desc&limit=${safeLimit}`,
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as PublishJobRecord[];
      if (!Array.isArray(rows)) return { available: true, jobs: [] };
      return { available: true, jobs: rows.map(mapPublishJobRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, jobs: [] };
      }
      // Fallback when eyecatch_url column is not yet added via blog_eyecatch.sql
      if (err instanceof ApiRequestError && err.status === 400) {
        const res = await postgrestFetch(
          `/publish_jobs?select=${baseCols}&order=created_at.desc&limit=${safeLimit}`,
          { method: 'GET', accessKeyOverride }
        );
        const rows = (await res.json()) as PublishJobRecord[];
        if (!Array.isArray(rows)) return { available: true, jobs: [] };
        return { available: true, jobs: rows.map(mapPublishJobRow) };
      }
      throw err;
    }
  }

  async enqueuePublishJob(input: {
    documentId: string;
    blogTargetId: string;
    blogName: string;
    title: string;
    bodyContent: string;
    visibility: BlogVisibility;
    categories: string;
    scheduledAt: string | null;
    eyecatchImageData?: string | null;
    eyecatchMimeType?: string | null;
  }): Promise<PublishJob> {
    assertValidDocumentId(input.documentId);
    assertValidDocumentId(input.blogTargetId);

    const body: Record<string, unknown> = {
      document_id: input.documentId.trim(),
      blog_target_id: input.blogTargetId.trim(),
      blog_name: input.blogName.trim() || 'はてなブログ',
      title: input.title.trim() || '無題',
      body_content: input.bodyContent,
      visibility: input.visibility,
      categories: input.categories.trim(),
      scheduled_at: input.scheduledAt || null,
      status: 'queued',
    };
    if (input.eyecatchImageData) {
      body.eyecatch_image_data = input.eyecatchImageData;
      body.eyecatch_mime_type = input.eyecatchMimeType || 'image/jpeg';
    }

    const res = await postgrestFetch('/publish_jobs', {
      method: 'POST',
      extraHeaders: { Prefer: 'return=representation' },
      body,
    });
    const data = (await res.json()) as PublishJobRecord | PublishJobRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, '投稿ジョブの作成レスポンスが空でした。');
    }
    return mapPublishJobRow(row);
  }

  async getDocumentEyecatch(
    documentId: string
  ): Promise<{ available: boolean; eyecatch: DocumentEyecatch | null }> {
    const encodedId = assertValidDocumentId(documentId);
    try {
      const res = await postgrestFetch(`/document_eyecatches?document_id=eq.${encodedId}`, {
        method: 'GET',
      });
      const rows = (await res.json()) as DocumentEyecatchRecord[];
      if (!Array.isArray(rows) || rows.length === 0) {
        return { available: true, eyecatch: null };
      }
      return { available: true, eyecatch: mapDocumentEyecatchRow(rows[0]) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, eyecatch: null };
      }
      throw err;
    }
  }

  async saveDocumentEyecatch(input: {
    documentId: string;
    imageData: string;
    mimeType: string;
    filename: string;
    width: number;
    height: number;
    sizeBytes: number;
  }): Promise<DocumentEyecatch> {
    assertValidDocumentId(input.documentId);
    const res = await postgrestFetch('/document_eyecatches?on_conflict=document_id', {
      method: 'POST',
      extraHeaders: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: {
        document_id: input.documentId.trim(),
        image_data: input.imageData,
        mime_type: input.mimeType,
        filename: input.filename,
        width: input.width,
        height: input.height,
        size_bytes: input.sizeBytes,
        updated_at: new Date().toISOString(),
      },
    });
    const data = (await res.json()) as DocumentEyecatchRecord | DocumentEyecatchRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.document_id) {
      throw new ApiRequestError(500, 'アイキャッチ画像の保存レスポンスが空でした。');
    }
    return mapDocumentEyecatchRow(row);
  }

  async deleteDocumentEyecatch(documentId: string): Promise<void> {
    const encodedId = assertValidDocumentId(documentId);
    await postgrestFetch(`/document_eyecatches?document_id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listYoutubeChannels(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; channels: YoutubeChannel[] }> {
    try {
      const res = await postgrestFetch(
        '/youtube_channels_public?select=*&order=sort_order.asc,updated_at.desc',
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as YoutubeChannelRecord[];
      if (!Array.isArray(rows)) return { available: true, channels: [] };
      return { available: true, channels: rows.map(mapYoutubeChannelRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, channels: [] };
      }
      throw err;
    }
  }

  async saveYoutubeChannel(input: SaveYoutubeChannelInput): Promise<YoutubeChannel> {
    const res = await postgrestFetch('/rpc/save_youtube_channel', {
      method: 'POST',
      body: {
        p_id: input.id || null,
        p_name: input.name.trim(),
        p_default_description: input.defaultDescription,
        p_default_tags: input.defaultTags.trim(),
        p_default_category_id: input.defaultCategoryId.trim() || '24',
        p_default_visibility: input.defaultVisibility,
        p_default_made_for_kids: Boolean(input.defaultMadeForKids),
        p_client_id: input.clientId && input.clientId.trim() ? input.clientId.trim() : null,
        p_client_secret:
          input.clientSecret && input.clientSecret.trim() ? input.clientSecret.trim() : null,
        p_refresh_token:
          input.refreshToken && input.refreshToken.trim() ? input.refreshToken.trim() : null,
        p_sort_order: Number.isFinite(input.sortOrder) ? Math.round(input.sortOrder) : 0,
      },
    });
    const data = (await res.json()) as YoutubeChannelRecord | YoutubeChannelRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'YouTube チャンネルの保存レスポンスが空でした。');
    }
    return mapYoutubeChannelRow(row);
  }

  async deleteYoutubeChannel(id: string): Promise<void> {
    assertValidDocumentId(id);
    await postgrestFetch('/rpc/delete_youtube_channel', {
      method: 'POST',
      body: { p_id: id.trim() },
    });
  }

  async listYoutubePresets(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; presets: YoutubePreset[] }> {
    try {
      const res = await postgrestFetch(
        '/youtube_presets?select=*&order=sort_order.asc,updated_at.desc',
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as YoutubePresetRecord[];
      if (!Array.isArray(rows)) return { available: true, presets: [] };
      return { available: true, presets: rows.map(mapYoutubePresetRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, presets: [] };
      }
      throw err;
    }
  }

  async saveYoutubePreset(input: SaveYoutubePresetInput): Promise<YoutubePreset> {
    const now = new Date().toISOString();
    const bgmFilename = input.bgmFilename && input.bgmFilename.trim() ? input.bgmFilename.trim() : null;
    const edBgmFilename =
      input.edBgmFilename && input.edBgmFilename.trim() ? input.edBgmFilename.trim() : null;
    const body: Record<string, unknown> = {
      name: input.name.trim() || '無題プリセット',
      description: input.description,
      tags: input.tags.trim(),
      category_id: input.categoryId && input.categoryId.trim() ? input.categoryId.trim() : null,
      visibility: input.visibility || null,
      bgm_filename: bgmFilename,
      bgm_volume:
        bgmFilename && typeof input.bgmVolume === 'number' && Number.isFinite(input.bgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.bgmVolume)))
          : null,
      ed_bgm_filename: edBgmFilename,
      ed_bgm_volume:
        edBgmFilename && typeof input.edBgmVolume === 'number' && Number.isFinite(input.edBgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.edBgmVolume)))
          : null,
      sort_order:
        typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
          ? Math.round(input.sortOrder)
          : 0,
      updated_at: now,
    };

    if (input.id && input.id.trim()) {
      const encodedId = assertValidDocumentId(input.id.trim());
      const res = await postgrestFetch(`/youtube_presets?id=eq.${encodedId}`, {
        method: 'PATCH',
        extraHeaders: { Prefer: 'return=representation' },
        body,
      });
      const data = (await res.json()) as YoutubePresetRecord | YoutubePresetRecord[];
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || !row.id) {
        throw new ApiRequestError(500, 'YouTube プリセットの更新レスポンスが空でした。');
      }
      return mapYoutubePresetRow(row);
    }

    const res = await postgrestFetch('/youtube_presets', {
      method: 'POST',
      extraHeaders: { Prefer: 'return=representation' },
      body,
    });
    const data = (await res.json()) as YoutubePresetRecord | YoutubePresetRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'YouTube プリセットの作成レスポンスが空でした。');
    }
    return mapYoutubePresetRow(row);
  }

  async deleteYoutubePreset(id: string): Promise<void> {
    const encodedId = assertValidDocumentId(id);
    await postgrestFetch(`/youtube_presets?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listYoutubeUploadJobs(
    limit = 100,
    accessKeyOverride?: string
  ): Promise<{ available: boolean; jobs: YoutubeUploadJob[] }> {
    try {
      const safeLimit = Math.max(1, Math.min(300, limit));
      const res = await postgrestFetch(
        `/youtube_upload_jobs?select=*&order=created_at.desc&limit=${safeLimit}`,
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as YoutubeUploadJobRecord[];
      if (!Array.isArray(rows)) return { available: true, jobs: [] };
      return { available: true, jobs: rows.map(mapYoutubeUploadJobRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, jobs: [] };
      }
      throw err;
    }
  }

  async enqueueYoutubeUploadJob(input: EnqueueYoutubeUploadInput): Promise<YoutubeUploadJob> {
    assertValidDocumentId(input.documentId);
    assertValidDocumentId(input.youtubeChannelId);
    if (input.recordJobId) {
      assertValidDocumentId(input.recordJobId);
    }

    const body: Record<string, unknown> = {
      record_job_id: input.recordJobId || null,
      document_id: input.documentId.trim(),
      youtube_channel_id: input.youtubeChannelId.trim(),
      channel_name: input.channelName.trim() || 'YouTube',
      video_filename: input.videoFilename.trim(),
      video_format: input.videoFormat,
      title: input.title.trim().slice(0, 100) || '無題',
      description: input.description,
      tags: formatYoutubeTagsForUpload(input.tags),
      category_id: input.categoryId.trim() || '24',
      visibility: input.visibility,
      publish_at: input.publishAt || null,
      made_for_kids: Boolean(input.madeForKids),
      use_eyecatch_thumbnail: Boolean(input.useEyecatchThumbnail),
      status: 'queued',
    };
    if (input.bgmFilename && input.bgmFilename.trim()) {
      body.bgm_filename = input.bgmFilename.trim();
      const vol =
        typeof input.bgmVolume === 'number' && Number.isFinite(input.bgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.bgmVolume)))
          : 50;
      body.bgm_volume = vol;
    }
    if (input.edBgmFilename && input.edBgmFilename.trim()) {
      body.ed_bgm_filename = input.edBgmFilename.trim();
      const edVol =
        typeof input.edBgmVolume === 'number' && Number.isFinite(input.edBgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.edBgmVolume)))
          : 60;
      body.ed_bgm_volume = edVol;
    }
    if (input.videoMode && (input.edBgmFilename || input.videoMode !== 'cinema')) {
      body.video_mode = input.videoMode;
    }
    if (
      typeof input.edStartSec === 'number' &&
      Number.isFinite(input.edStartSec) &&
      input.edStartSec >= 0
    ) {
      body.ed_start_sec = Number(input.edStartSec.toFixed(2));
    }
    if (
      typeof input.bgmFadeOutSec === 'number' &&
      Number.isFinite(input.bgmFadeOutSec) &&
      input.bgmFadeOutSec > 0 &&
      (input.bgmFilename || input.edBgmFilename)
    ) {
      body.bgm_fade_out_sec = Number(input.bgmFadeOutSec.toFixed(2));
    }

    const res = await postgrestFetch('/youtube_upload_jobs', {
      method: 'POST',
      extraHeaders: { Prefer: 'return=representation' },
      body,
    });
    const data = (await res.json()) as YoutubeUploadJobRecord | YoutubeUploadJobRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'YouTube アップロードジョブの作成レスポンスが空でした。');
    }
    return mapYoutubeUploadJobRow(row);
  }

  async cancelYoutubeUploadJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/youtube_upload_jobs?id=eq.${encodedId}&status=eq.queued`, {
      method: 'PATCH',
      body: {
        status: 'canceled',
        finished_at: new Date().toISOString(),
      },
    });
  }

  async deleteYoutubeUploadJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/youtube_upload_jobs?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async listBgmTracks(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; tracks: BgmTrack[] }> {
    try {
      const res = await postgrestFetch('/bgm_tracks?select=*&order=label.asc,filename.asc', {
        method: 'GET',
        accessKeyOverride,
      });
      const rows = (await res.json()) as BgmTrackRecord[];
      if (!Array.isArray(rows)) return { available: true, tracks: [] };
      return {
        available: true,
        tracks: rows.map((row) => ({
          filename: row.filename,
          label:
            typeof row.label === 'string' && row.label.trim()
              ? row.label.trim()
              : row.filename.replace(/\.[^.]+$/, ''),
          durationSec:
            typeof row.duration_sec === 'number' && Number.isFinite(row.duration_sec)
              ? row.duration_sec
              : null,
          sizeBytes:
            typeof row.size_bytes === 'number' && Number.isFinite(row.size_bytes)
              ? row.size_bytes
              : null,
          updatedAt: row.updated_at,
        })),
      };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, tracks: [] };
      }
      throw err;
    }
  }

  async listTiktokAccounts(
    accessKeyOverride?: string
  ): Promise<{ available: boolean; accounts: TiktokAccount[] }> {
    try {
      const res = await postgrestFetch(
        '/tiktok_accounts_public?select=*&order=sort_order.asc,updated_at.desc',
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as TiktokAccountRecord[];
      if (!Array.isArray(rows)) return { available: true, accounts: [] };
      return { available: true, accounts: rows.map(mapTiktokAccountRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, accounts: [] };
      }
      throw err;
    }
  }

  async saveTiktokAccount(input: SaveTiktokAccountInput): Promise<TiktokAccount> {
    const res = await postgrestFetch('/rpc/save_tiktok_account', {
      method: 'POST',
      body: {
        p_id: input.id || null,
        p_name: input.name.trim(),
        p_client_key: input.clientKey && input.clientKey.trim() ? input.clientKey.trim() : null,
        p_client_secret:
          input.clientSecret && input.clientSecret.trim() ? input.clientSecret.trim() : null,
        p_refresh_token:
          input.refreshToken && input.refreshToken.trim() ? input.refreshToken.trim() : null,
        p_sort_order: Number.isFinite(input.sortOrder) ? Math.round(input.sortOrder) : 0,
      },
    });
    const data = (await res.json()) as TiktokAccountRecord | TiktokAccountRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'TikTok アカウントの保存レスポンスが空でした。');
    }
    return mapTiktokAccountRow(row);
  }

  async deleteTiktokAccount(id: string): Promise<void> {
    assertValidDocumentId(id);
    await postgrestFetch('/rpc/delete_tiktok_account', {
      method: 'POST',
      body: { p_id: id.trim() },
    });
  }

  async listTiktokUploadJobs(
    limit = 100,
    accessKeyOverride?: string
  ): Promise<{ available: boolean; jobs: TiktokUploadJob[] }> {
    try {
      const safeLimit = Math.max(1, Math.min(300, limit));
      const res = await postgrestFetch(
        `/tiktok_upload_jobs?select=*&order=created_at.desc&limit=${safeLimit}`,
        { method: 'GET', accessKeyOverride }
      );
      const rows = (await res.json()) as TiktokUploadJobRecord[];
      if (!Array.isArray(rows)) return { available: true, jobs: [] };
      return { available: true, jobs: rows.map(mapTiktokUploadJobRow) };
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { available: false, jobs: [] };
      }
      throw err;
    }
  }

  async enqueueTiktokUploadJob(input: EnqueueTiktokUploadInput): Promise<TiktokUploadJob> {
    assertValidDocumentId(input.documentId);
    assertValidDocumentId(input.tiktokAccountId);
    if (input.recordJobId) {
      assertValidDocumentId(input.recordJobId);
    }

    const body: Record<string, unknown> = {
      record_job_id: input.recordJobId || null,
      document_id: input.documentId.trim(),
      tiktok_account_id: input.tiktokAccountId.trim(),
      account_name: input.accountName.trim() || 'TikTok',
      video_filename: input.videoFilename.trim(),
      video_format: input.videoFormat,
      video_mode: input.videoMode,
      title: input.title.trim().slice(0, 120) || '無題',
      status: 'queued',
    };
    if (input.bgmFilename && input.bgmFilename.trim()) {
      body.bgm_filename = input.bgmFilename.trim();
      body.bgm_volume =
        typeof input.bgmVolume === 'number' && Number.isFinite(input.bgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.bgmVolume)))
          : 50;
    }
    if (input.edBgmFilename && input.edBgmFilename.trim()) {
      body.ed_bgm_filename = input.edBgmFilename.trim();
      body.ed_bgm_volume =
        typeof input.edBgmVolume === 'number' && Number.isFinite(input.edBgmVolume)
          ? Math.max(5, Math.min(100, Math.round(input.edBgmVolume)))
          : 60;
    }
    if (
      typeof input.edStartSec === 'number' &&
      Number.isFinite(input.edStartSec) &&
      input.edStartSec >= 0
    ) {
      body.ed_start_sec = Number(input.edStartSec.toFixed(2));
    }
    if (
      typeof input.bgmFadeOutSec === 'number' &&
      Number.isFinite(input.bgmFadeOutSec) &&
      input.bgmFadeOutSec > 0
    ) {
      body.bgm_fade_out_sec = Number(input.bgmFadeOutSec.toFixed(2));
    }

    const res = await postgrestFetch('/tiktok_upload_jobs', {
      method: 'POST',
      extraHeaders: { Prefer: 'return=representation' },
      body,
    });
    const data = (await res.json()) as TiktokUploadJobRecord | TiktokUploadJobRecord[];
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      throw new ApiRequestError(500, 'TikTok 送信ジョブの作成レスポンスが空でした。');
    }
    return mapTiktokUploadJobRow(row);
  }

  async cancelTiktokUploadJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/tiktok_upload_jobs?id=eq.${encodedId}&status=eq.queued`, {
      method: 'PATCH',
      body: {
        status: 'canceled',
        finished_at: new Date().toISOString(),
      },
    });
  }

  async deleteTiktokUploadJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/tiktok_upload_jobs?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }

  async cancelPublishJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/publish_jobs?id=eq.${encodedId}&status=eq.queued`, {
      method: 'PATCH',
      body: {
        status: 'canceled',
        finished_at: new Date().toISOString(),
      },
    });
  }

  async deletePublishJob(jobId: string): Promise<void> {
    const encodedId = assertValidDocumentId(jobId);
    await postgrestFetch(`/publish_jobs?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
  }
}

export const draftRepository = new PostgrestDraftRepository();
