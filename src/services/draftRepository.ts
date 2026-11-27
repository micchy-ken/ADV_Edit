/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { EditorDraft, ScenarioConfig } from '../types';

const DRAFTS_STORAGE_KEY = 'adv-editor-drafts-v1';

/**
 * Storage abstraction designed so LocalDraftRepository can later be swapped
 * for a PostgreSQL-backed ApiDraftRepository without changing UI components.
 */
export interface DraftRepository {
  list(): Promise<EditorDraft[]>;
  get(id: string): Promise<EditorDraft | null>;
  create(input: { title: string; assetId: string; content: string }): Promise<EditorDraft>;
  update(
    id: string,
    patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>
  ): Promise<EditorDraft | null>;
  remove(id: string): Promise<void>;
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

class LocalDraftRepository implements DraftRepository {
  private readAll(): EditorDraft[] {
    try {
      const raw = window.localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as EditorDraft[]) : [];
    } catch {
      return [];
    }
  }

  private writeAll(drafts: EditorDraft[]): void {
    try {
      window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
    } catch {
      // Ignore storage write errors
    }
  }

  async list(): Promise<EditorDraft[]> {
    return this.readAll().sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  async get(id: string): Promise<EditorDraft | null> {
    return this.readAll().find((d) => d.id === id) ?? null;
  }

  async create(input: { title: string; assetId: string; content: string }): Promise<EditorDraft> {
    const now = new Date().toISOString();
    const draft: EditorDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: input.title.trim() || `${input.assetId} の下書き`,
      assetId: input.assetId,
      content: input.content,
      createdAt: now,
      updatedAt: now,
    };

    const existing = this.readAll();
    this.writeAll([draft, ...existing]);
    return draft;
  }

  async update(
    id: string,
    patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>
  ): Promise<EditorDraft | null> {
    const existing = this.readAll();
    let updatedDraft: EditorDraft | null = null;

    const next = existing.map((item) => {
      if (item.id !== id) return item;
      updatedDraft = {
        ...item,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      return updatedDraft;
    });

    if (updatedDraft) {
      this.writeAll(next);
    }
    return updatedDraft;
  }

  async remove(id: string): Promise<void> {
    const existing = this.readAll();
    this.writeAll(existing.filter((item) => item.id !== id));
  }
}

export const draftRepository: DraftRepository = new LocalDraftRepository();
