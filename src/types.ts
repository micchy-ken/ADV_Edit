/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface CharacterConfig {
  key: string;
  displayName: string;
  avatarUrl: string;
  color: string;
  position: 'left' | 'right' | 'center';
}

export interface ItemConfig {
  key: string;
  name: string;
  imageUrl: string;
}

export interface ScenarioConfig {
  id: string;
  name?: string;
  themeColor: string;
  characters: Record<string, CharacterConfig>;
  scenes: Record<string, string>;
  items?: Record<string, ItemConfig>;
}

export type DialogueType =
  | 'dialogue'
  | 'click-wait'
  | 'scene-change'
  | 'characters-change'
  | 'spotlight'
  | 'spotlight-end'
  | 'show-item';

export interface DialogueItem {
  id: string;
  type: DialogueType;
  speaker?: string;
  text?: string;
  sceneName?: string;
  assetId?: string;
  sceneTitle?: string;
  characters?: string[];
  itemName?: string;
  index: number;
}

export interface ParsedScenario {
  id: string;
  title: string;
  items: DialogueItem[];
  initialCharacters?: string[];
  nextScenarioUrl?: string;
}

export type RecordStatus = 'none' | 'queued' | 'recording' | 'done' | 'failed';
export type RecordJobStatus = 'queued' | 'recording' | 'done' | 'failed' | 'canceled';
export type RecordFormat = 'vertical' | 'horizontal';
export type RecordMode = 'cinema' | 'ending' | 'all';
export type RecordResolution = '1080p' | '4k';
export type RecordFps = 60 | 30;

/**
 * Raw row schema returned by PostgREST `record_jobs` table.
 */
export interface RecordJobRecord {
  id: string;
  document_id: string;
  title?: string | null;
  status?: RecordJobStatus | string | null;
  record_format?: RecordFormat | string | null;
  record_mode?: RecordMode | string | null;
  record_duration?: number | null;
  record_resolution?: RecordResolution | string | null;
  record_fps?: number | null;
  record_tmp?: number | null;
  record_params?: string | null;
  output_file?: string | null;
  video_duration_sec?: number | string | null;
  elapsed_sec?: number | string | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

/**
 * Recording queue job view model backed by PostgREST `record_jobs`.
 */
export interface RecordJob {
  id: string;
  documentId: string;
  title: string;
  status: RecordJobStatus;
  format: RecordFormat;
  mode: RecordMode;
  duration: number;
  resolution: RecordResolution;
  fps: RecordFps;
  tempo: number | null;
  params: string | null;
  outputFile: string | null;
  videoDurationSec: number | null;
  elapsedSec: number | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/**
 * Raw row schema returned by PostgREST `documents` table.
 */
export interface DocumentRecord {
  id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  archived?: boolean | null;
  record_status?: RecordStatus | string | null;
  record_format?: RecordFormat | string | null;
  record_mode?: RecordMode | string | null;
  record_duration?: number | null;
  record_resolution?: RecordResolution | string | null;
  record_fps?: number | null;
  record_file?: string | null;
  record_error?: string | null;
  recorded_at?: string | null;
}

/**
 * Editor draft view model backed by PostgREST `documents`.
 */
export interface EditorDraft {
  id: string;
  title: string;
  assetId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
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

export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';

export type AssetSyncSource = 'github' | 'none';

export type PlayerPlaybackMode = 'standard' | 'cinema' | 'ending' | 'all';

export type PlaybackScope = 'scenario' | 'ending' | 'all';

export interface RecordQueueOptions {
  recordMode?: RecordMode;
  playbackScope?: PlaybackScope;
  durationSec?: number;
  resolution?: RecordResolution;
  fps?: RecordFps;
  tempo?: number;
  cinemaMode?: boolean;
  queryParams?: string;
}

export interface AssetSyncState {
  status: 'idle' | 'syncing' | 'ready' | 'error';
  source: AssetSyncSource;
  branch?: string;
  commitSha?: string;
  syncedAt: string | null;
  errorMessage: string | null;
  scenarioCount: number;
}

export type ScriptTemplateKind = 'header' | 'footer';

/**
 * Raw row schema returned by PostgREST `script_templates` table.
 */
export interface ScriptTemplateRecord {
  id: string;
  kind?: ScriptTemplateKind | string | null;
  name?: string | null;
  content?: string | null;
  sort_order?: number | null;
  created_at: string;
  updated_at: string;
}

/**
 * Header / Footer template view model backed by PostgREST `script_templates`.
 */
export interface ScriptTemplate {
  id: string;
  kind: ScriptTemplateKind;
  name: string;
  content: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type BlogProvider = 'hatena' | 'note';
export type BlogContentMode = 'html-wysiwyg' | 'plain' | 'html-raw';
export type BlogVisibility = 'draft' | 'publish';
export type PublishJobStatus = 'queued' | 'publishing' | 'done' | 'failed' | 'canceled';

/**
 * Raw row schema returned by PostgREST `blog_targets_public` view (never contains credentials).
 */
export interface BlogTargetRecord {
  id: string;
  name?: string | null;
  provider?: BlogProvider | string | null;
  hatena_id?: string | null;
  blog_id?: string | null;
  endpoint_url?: string | null;
  content_mode?: BlogContentMode | string | null;
  default_header_id?: string | null;
  default_footer_id?: string | null;
  default_visibility?: BlogVisibility | string | null;
  default_categories?: string | null;
  has_credentials?: boolean | null;
  sort_order?: number | null;
  created_at: string;
  updated_at: string;
}

export interface BlogTarget {
  id: string;
  name: string;
  provider: BlogProvider;
  hatenaId: string;
  blogId: string;
  endpointUrl: string;
  contentMode: BlogContentMode;
  defaultHeaderId: string | null;
  defaultFooterId: string | null;
  defaultVisibility: BlogVisibility;
  defaultCategories: string;
  hasCredentials: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveBlogTargetInput {
  id?: string | null;
  name: string;
  provider?: BlogProvider;
  hatenaId: string;
  blogId: string;
  endpointUrl?: string;
  contentMode: BlogContentMode;
  defaultHeaderId: string | null;
  defaultFooterId: string | null;
  defaultVisibility: BlogVisibility;
  defaultCategories: string;
  /** Plaintext API key sent only over HTTPS to pgcrypto RPC; omit/empty on update to keep existing key */
  apiKey?: string;
  sortOrder: number;
}

/**
 * Raw row schema returned by PostgREST `publish_jobs` table.
 */
export interface PublishJobRecord {
  id: string;
  document_id: string;
  blog_target_id: string;
  blog_name?: string | null;
  title?: string | null;
  body_content?: string | null;
  visibility?: BlogVisibility | string | null;
  categories?: string | null;
  scheduled_at?: string | null;
  status?: PublishJobStatus | string | null;
  published_url?: string | null;
  external_post_id?: string | null;
  eyecatch_url?: string | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface PublishJob {
  id: string;
  documentId: string;
  blogTargetId: string;
  blogName: string;
  title: string;
  bodyContent: string;
  visibility: BlogVisibility;
  categories: string;
  scheduledAt: string | null;
  status: PublishJobStatus;
  publishedUrl: string | null;
  externalPostId: string | null;
  eyecatchUrl: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/**
 * Raw row schema returned by PostgREST `document_eyecatches` table.
 */
export interface DocumentEyecatchRecord {
  document_id: string;
  image_data: string;
  mime_type?: string | null;
  filename?: string | null;
  width?: number | null;
  height?: number | null;
  size_bytes?: number | null;
  updated_at: string;
}

export interface DocumentEyecatch {
  documentId: string;
  imageData: string;
  mimeType: string;
  filename: string;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
  updatedAt: string;
}

export type YoutubeVisibility = 'private' | 'unlisted' | 'public';
export type YoutubeUploadJobStatus = 'queued' | 'uploading' | 'done' | 'failed' | 'canceled';

/**
 * Raw row schema returned by PostgREST `youtube_channels_public` view (never contains credentials).
 */
export interface YoutubeChannelRecord {
  id: string;
  name?: string | null;
  default_description?: string | null;
  default_tags?: string | null;
  default_category_id?: string | null;
  default_visibility?: YoutubeVisibility | string | null;
  default_made_for_kids?: boolean | null;
  has_credentials?: boolean | null;
  sort_order?: number | null;
  created_at: string;
  updated_at: string;
}

export interface YoutubeChannel {
  id: string;
  name: string;
  defaultDescription: string;
  defaultTags: string;
  defaultCategoryId: string;
  defaultVisibility: YoutubeVisibility;
  defaultMadeForKids: boolean;
  hasCredentials: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveYoutubeChannelInput {
  id?: string | null;
  name: string;
  defaultDescription: string;
  defaultTags: string;
  defaultCategoryId: string;
  defaultVisibility: YoutubeVisibility;
  defaultMadeForKids: boolean;
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  sortOrder: number;
}

/**
 * Raw row schema returned by PostgREST `youtube_presets` table.
 */
export interface YoutubePresetRecord {
  id: string;
  name?: string | null;
  description?: string | null;
  tags?: string | null;
  category_id?: string | null;
  visibility?: YoutubeVisibility | string | null;
  bgm_filename?: string | null;
  bgm_volume?: number | null;
  ed_bgm_filename?: string | null;
  ed_bgm_volume?: number | null;
  sort_order?: number | null;
  created_at: string;
  updated_at: string;
}

export interface YoutubePreset {
  id: string;
  name: string;
  description: string;
  tags: string;
  categoryId: string | null;
  visibility: YoutubeVisibility | null;
  bgmFilename: string | null;
  bgmVolume: number | null;
  edBgmFilename: string | null;
  edBgmVolume: number | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveYoutubePresetInput {
  id?: string | null;
  name: string;
  description: string;
  tags: string;
  categoryId: string | null;
  visibility: YoutubeVisibility | null;
  bgmFilename: string | null;
  bgmVolume: number | null;
  edBgmFilename: string | null;
  edBgmVolume: number | null;
  sortOrder?: number;
}

/**
 * Raw row schema returned by PostgREST `youtube_upload_jobs` table.
 */
export interface YoutubeUploadJobRecord {
  id: string;
  record_job_id?: string | null;
  document_id: string;
  youtube_channel_id: string;
  channel_name?: string | null;
  video_filename?: string | null;
  video_format?: RecordFormat | string | null;
  video_mode?: RecordMode | string | null;
  title?: string | null;
  description?: string | null;
  tags?: string | null;
  category_id?: string | null;
  visibility?: YoutubeVisibility | string | null;
  publish_at?: string | null;
  made_for_kids?: boolean | null;
  use_eyecatch_thumbnail?: boolean | null;
  bgm_filename?: string | null;
  bgm_volume?: number | null;
  ed_bgm_filename?: string | null;
  ed_bgm_volume?: number | null;
  ed_start_sec?: number | null;
  bgm_fade_out_sec?: number | null;
  status?: YoutubeUploadJobStatus | string | null;
  youtube_video_id?: string | null;
  youtube_url?: string | null;
  thumbnail_applied?: boolean | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface YoutubeUploadJob {
  id: string;
  recordJobId: string | null;
  documentId: string;
  youtubeChannelId: string;
  channelName: string;
  videoFilename: string;
  videoFormat: RecordFormat;
  videoMode: RecordMode;
  title: string;
  description: string;
  tags: string;
  categoryId: string;
  visibility: YoutubeVisibility;
  publishAt: string | null;
  madeForKids: boolean;
  useEyecatchThumbnail: boolean;
  bgmFilename: string | null;
  bgmVolume: number;
  edBgmFilename: string | null;
  edBgmVolume: number;
  edStartSec: number | null;
  bgmFadeOutSec: number;
  status: YoutubeUploadJobStatus;
  youtubeVideoId: string | null;
  youtubeUrl: string | null;
  thumbnailApplied: boolean;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface EnqueueYoutubeUploadInput {
  recordJobId: string | null;
  documentId: string;
  youtubeChannelId: string;
  channelName: string;
  videoFilename: string;
  videoFormat: RecordFormat;
  videoMode?: RecordMode;
  title: string;
  description: string;
  tags: string;
  categoryId: string;
  visibility: YoutubeVisibility;
  publishAt: string | null;
  madeForKids: boolean;
  useEyecatchThumbnail: boolean;
  bgmFilename?: string | null;
  bgmVolume?: number;
  edBgmFilename?: string | null;
  edBgmVolume?: number;
  edStartSec?: number | null;
  bgmFadeOutSec?: number;
}

/**
 * Raw row schema returned by PostgREST `bgm_tracks` table (synced from NAS adv-bgm folder).
 */
export interface BgmTrackRecord {
  filename: string;
  label?: string | null;
  duration_sec?: number | null;
  size_bytes?: number | null;
  updated_at: string;
}

export interface BgmTrack {
  filename: string;
  label: string;
  durationSec: number | null;
  sizeBytes: number | null;
  updatedAt: string;
}

export type TiktokUploadJobStatus = 'queued' | 'uploading' | 'done' | 'failed' | 'canceled';

/**
 * Raw row schema returned by PostgREST `tiktok_accounts_public` view (never contains credentials).
 */
export interface TiktokAccountRecord {
  id: string;
  name?: string | null;
  has_credentials?: boolean | null;
  sort_order?: number | null;
  created_at: string;
  updated_at: string;
}

export interface TiktokAccount {
  id: string;
  name: string;
  hasCredentials: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveTiktokAccountInput {
  id?: string | null;
  name: string;
  clientKey?: string;
  clientSecret?: string;
  refreshToken?: string;
  sortOrder: number;
}

/**
 * Raw row schema returned by PostgREST `tiktok_upload_jobs` table.
 */
export interface TiktokUploadJobRecord {
  id: string;
  record_job_id?: string | null;
  document_id: string;
  tiktok_account_id: string;
  account_name?: string | null;
  video_filename?: string | null;
  video_format?: RecordFormat | string | null;
  video_mode?: RecordMode | string | null;
  title?: string | null;
  bgm_filename?: string | null;
  bgm_volume?: number | null;
  ed_bgm_filename?: string | null;
  ed_bgm_volume?: number | null;
  ed_start_sec?: number | null;
  bgm_fade_out_sec?: number | null;
  status?: TiktokUploadJobStatus | string | null;
  tiktok_publish_id?: string | null;
  error_message?: string | null;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface TiktokUploadJob {
  id: string;
  recordJobId: string | null;
  documentId: string;
  tiktokAccountId: string;
  accountName: string;
  videoFilename: string;
  videoFormat: RecordFormat;
  videoMode: RecordMode;
  title: string;
  bgmFilename: string | null;
  bgmVolume: number;
  edBgmFilename: string | null;
  edBgmVolume: number;
  edStartSec: number | null;
  bgmFadeOutSec: number;
  status: TiktokUploadJobStatus;
  tiktokPublishId: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface EnqueueTiktokUploadInput {
  recordJobId: string | null;
  documentId: string;
  tiktokAccountId: string;
  accountName: string;
  videoFilename: string;
  videoFormat: RecordFormat;
  videoMode: RecordMode;
  title: string;
  bgmFilename?: string | null;
  bgmVolume?: number;
  edBgmFilename?: string | null;
  edBgmVolume?: number;
  edStartSec?: number | null;
  bgmFadeOutSec?: number;
}
