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
export type RecordFormat = 'vertical' | 'horizontal';
export type RecordMode = 'cinema' | 'ending' | 'all';
export type RecordResolution = '1080p' | '4k';
export type RecordFps = 60 | 30;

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
