/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { ScriptTemplate, ScriptTemplateKind } from '../types';
import {
  buildPlayerLaunchLinkTag,
  PlayerTargetConfig,
} from '../services/githubScenarioSync';
import {
  AlertCircle,
  Check,
  FileCode2,
  Link as LinkIcon,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

interface TemplateManagerViewProps {
  templates: ScriptTemplate[];
  isTableAvailable: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  playerTarget: PlayerTargetConfig;
  onRefresh: () => void;
  onCreateTemplate: (input: {
    kind: ScriptTemplateKind;
    name: string;
    content: string;
    sortOrder: number;
  }) => Promise<boolean>;
  onUpdateTemplate: (
    id: string,
    patch: { name: string; content: string; sortOrder: number }
  ) => Promise<boolean>;
  onDeleteTemplate: (id: string) => Promise<boolean>;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
  } catch {
    return iso;
  }
}

export default function TemplateManagerView({
  templates,
  isTableAvailable,
  isLoading,
  errorMessage,
  playerTarget,
  onRefresh,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
}: TemplateManagerViewProps) {
  const [activeKind, setActiveKind] = useState<ScriptTemplateKind>('header');
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [contentInput, setContentInput] = useState('');
  const [sortOrderInput, setSortOrderInput] = useState('0');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const headerCount = useMemo(
    () => templates.filter((t) => t.kind === 'header').length,
    [templates]
  );
  const footerCount = useMemo(
    () => templates.filter((t) => t.kind === 'footer').length,
    [templates]
  );

  const visibleTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.kind === activeKind)
        .sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        }),
    [templates, activeKind]
  );

  const openCreateForm = () => {
    setEditingId('new');
    setNameInput('');
    setContentInput('');
    setSortOrderInput(String(visibleTemplates.length * 10));
    setConfirmDeleteId(null);
  };

  const openEditForm = (tpl: ScriptTemplate) => {
    setEditingId(tpl.id);
    setNameInput(tpl.name);
    setContentInput(tpl.content);
    setSortOrderInput(String(tpl.sortOrder));
    setConfirmDeleteId(null);
  };

  const closeForm = () => {
    setEditingId(null);
    setNameInput('');
    setContentInput('');
    setSortOrderInput('0');
  };

  const handleInsertLaunchLink = () => {
    const tag = buildPlayerLaunchLinkTag(playerTarget);
    setContentInput((prev) => (prev ? `${prev}\n${tag}` : tag));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || isSaving) return;
    setIsSaving(true);
    const parsedOrder = Number(sortOrderInput);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;

    try {
      const ok =
        editingId === 'new'
          ? await onCreateTemplate({
              kind: activeKind,
              name: nameInput.trim(),
              content: contentInput,
              sortOrder,
            })
          : editingId
            ? await onUpdateTemplate(editingId, {
                name: nameInput.trim(),
                content: contentInput,
                sortOrder,
              })
            : false;
      if (ok) {
        closeForm();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await onDeleteTemplate(id);
    if (ok) {
      setConfirmDeleteId(null);
      if (editingId === id) closeForm();
    }
  };

  const kindLabel = activeKind === 'header' ? 'ヘッダ' : 'フッタ';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="w-6 h-6 text-teal-700 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              ヘッダ・フッタ設定
            </h1>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            ヘッダ {headerCount} 件 · フッタ {footerCount} 件（詳細モーダルの全文コピー時に前後に空行1行で付与）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>更新</span>
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            disabled={!isTableAvailable}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{kindLabel}を追加</span>
          </button>
        </div>
      </div>

      {/* Table Missing Notice */}
      {!isTableAvailable && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
          <p className="font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>ヘッダ・フッタ用テーブル（script_templates）が未作成です</span>
          </p>
          <p className="text-amber-900 leading-relaxed">
            PostgreSQL に{' '}
            <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">script_templates</code>{' '}
            テーブルを作成して PostgREST を再読み込みすると、ここでヘッダ・フッタを複数登録できるようになります。
          </p>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1 font-semibold bg-white border border-red-300 rounded-md hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            再試行
          </button>
        </div>
      )}

      {/* Kind Switch Tabs */}
      <div
        className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
        role="tablist"
        aria-label="ヘッダ・フッタ切替"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeKind === 'header'}
          onClick={() => {
            setActiveKind('header');
            closeForm();
            setConfirmDeleteId(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeKind === 'header'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>ヘッダ</span>
          <span className="text-slate-400 font-normal">({headerCount})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeKind === 'footer'}
          onClick={() => {
            setActiveKind('footer');
            closeForm();
            setConfirmDeleteId(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeKind === 'footer'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>フッタ</span>
          <span className="text-slate-400 font-normal">({footerCount})</span>
        </button>
      </div>

      {/* Create / Edit Form Card */}
      {editingId !== null && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border-2 border-teal-600 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              {editingId === 'new' ? `新しい${kindLabel}を登録` : `${kindLabel}を編集`}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              aria-label="閉じる"
              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="tpl-name-input"
                className="block text-xs font-semibold text-slate-700"
              >
                {kindLabel}名（プルダウン表示名）
              </label>
              <input
                id="tpl-name-input"
                type="text"
                required
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={
                  activeKind === 'header'
                    ? '例: はてなブログ用ヘッダ（プレイヤー起動リンク付き）'
                    : '例: 共通フッタ（SNS案内・次回予告）'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tpl-order-input"
                className="block text-xs font-semibold text-slate-700"
              >
                表示順（小さい順）
              </label>
              <input
                id="tpl-order-input"
                type="number"
                step={1}
                value={sortOrderInput}
                onChange={(e) => setSortOrderInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="tpl-content-input"
                className="block text-xs font-semibold text-slate-700"
              >
                本文（複数行・HTMLタグ対応）
              </label>
              <button
                type="button"
                onClick={handleInsertLaunchLink}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors cursor-pointer"
                title={`選択中のプレイヤー (${playerTarget.label}) の起動リンクHTMLを挿入`}
              >
                <LinkIcon className="w-3 h-3" />
                <span>プレイヤー起動リンクを挿入</span>
              </button>
            </div>
            <textarea
              id="tpl-content-input"
              rows={6}
              value={contentInput}
              onChange={(e) => setContentInput(e.target.value)}
              spellCheck={false}
              placeholder={`${kindLabel}として本文の${activeKind === 'header' ? '先頭' : '末尾'}に付与するテキストを入力してください...`}
              className="w-full px-3.5 py-2.5 font-mono text-xs sm:text-sm leading-6 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-teal-700"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={!nameInput.trim() || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{isSaving ? '保存中...' : '保存する'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Template List */}
      {visibleTemplates.length === 0 ? (
        <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2.5">
          <FileCode2 className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-700">
            登録されている{kindLabel}はまだありません。
          </p>
          {isTableAvailable && editingId === null && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>最初の{kindLabel}を作成</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleTemplates.map((tpl) => {
            const lineCount = tpl.content ? tpl.content.split(/\r?\n/).length : 0;
            return (
              <div
                key={tpl.id}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                        {tpl.name}
                      </h3>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded tabular-nums">
                        順: {tpl.sortOrder}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {lineCount} 行 · {tpl.content.length} 文字 · 更新 {formatDateTime(tpl.updatedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(tpl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>編集</span>
                    </button>

                    {confirmDeleteId === tpl.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          戻す
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(tpl.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除確定</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(tpl.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>削除</span>
                      </button>
                    )}
                  </div>
                </div>

                <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 whitespace-pre-wrap break-all max-h-36 overflow-y-auto">
                  {tpl.content || '（空）'}
                </pre>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
