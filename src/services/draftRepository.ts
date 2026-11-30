/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DocumentRecord, EditorDraft, ScenarioConfig } from '../types';
import { parseBlogContent } from '../utils/parser';

export const POSTGREST_BASE_URL = 'https://micchy.synology.me:9945';
export const ACCESS_KEY_STORAGE_KEY = 'editor_access_key';
const ARCHIVED_IDS_STORAGE_KEY = 'adv_archived_document_ids_v1';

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

function getLocalArchivedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(ARCHIVED_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

function setLocalArchivedId(id: string, archived: boolean): void {
  try {
    const set = getLocalArchivedIds();
    if (archived) {
      set.add(id);
    } else {
      set.delete(id);
    }
    window.localStorage.setItem(ARCHIVED_IDS_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore storage errors
  }
}

type RemoteArchiveColumn = 'is_archived' | 'archived' | 'archived_at' | null;

function detectRemoteArchiveColumn(row?: DocumentRecord): RemoteArchiveColumn {
  if (!row || typeof row !== 'object') return null;
  if ('is_archived' in row) return 'is_archived';
  if ('archived' in row) return 'archived';
  if ('archived_at' in row) return 'archived_at';
  return null;
}

function resolveArchivedFlag(
  row: DocumentRecord,
  remoteColumn: RemoteArchiveColumn,
  localArchivedIds: Set<string>
): boolean {
  if (remoteColumn === 'is_archived') return Boolean(row.is_archived);
  if (remoteColumn === 'archived') return Boolean(row.archived);
  if (remoteColumn === 'archived_at') return Boolean(row.archived_at);
  return localArchivedIds.has(row.id);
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
  const defaultKey = fallbackAssetId && scenarios[fallbackAssetId]
    ? fallbackAssetId
    : scenarioKeys[0] || '汎用';

  if (!content) return defaultKey;

  const parsed = parseBlogContent(content);
  const parsedId = parsed[0]?.id?.trim();
  if (parsedId) {
    if (scenarios[parsedId]) return parsedId;
    const partial = scenarioKeys.find(
      (k) => parsedId.includes(k) || k.includes(parsedId)
    );
    if (partial) return partial;
  }

  for (const key of scenarioKeys) {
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

function mapDocumentToDraft(
  doc: DocumentRecord,
  scenarios: Record<string, ScenarioConfig>,
  remoteColumn: RemoteArchiveColumn,
  localArchivedIds: Set<string>,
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
    archived: resolveArchivedFlag(doc, remoteColumn, localArchivedIds),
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

class PostgrestDraftRepository {
  private remoteArchiveColumn: RemoteArchiveColumn = null;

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

    if (rows.length > 0) {
      this.remoteArchiveColumn = detectRemoteArchiveColumn(rows[0]);
    }
    const localArchivedIds = getLocalArchivedIds();

    return rows.map((row) =>
      mapDocumentToDraft(row, scenarios, this.remoteArchiveColumn, localArchivedIds)
    );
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
      },
    });

    const data = (await res.json()) as DocumentRecord | DocumentRecord[];
    const created = Array.isArray(data) ? data[0] : data;
    if (!created || !created.id) {
      throw new ApiRequestError(500, '作成されたドキュメントのレスポンスが空でした。');
    }

    const detected = detectRemoteArchiveColumn(created);
    if (detected) {
      this.remoteArchiveColumn = detected;
    }

    return mapDocumentToDraft(
      created,
      scenarios,
      this.remoteArchiveColumn,
      getLocalArchivedIds(),
      input.assetId
    );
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
          draft: mapDocumentToDraft(
            row,
            scenarios,
            this.remoteArchiveColumn,
            getLocalArchivedIds(),
            preferredAssetId
          ),
        };
      }
    } catch {
      // Empty response body is fine for PATCH
    }

    return { updatedAt };
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    const encodedId = assertValidDocumentId(id);
    setLocalArchivedId(id, archived);

    if (!this.remoteArchiveColumn) {
      return;
    }

    const body: Record<string, unknown> =
      this.remoteArchiveColumn === 'archived_at'
        ? { archived_at: archived ? new Date().toISOString() : null }
        : { [this.remoteArchiveColumn]: archived };

    await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'PATCH',
      body,
    });
  }

  async remove(id: string): Promise<void> {
    const encodedId = assertValidDocumentId(id);
    await postgrestFetch(`/documents?id=eq.${encodedId}`, {
      method: 'DELETE',
    });
    setLocalArchivedId(id, false);
  }
}

export const draftRepository = new PostgrestDraftRepository();
