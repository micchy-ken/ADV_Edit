/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorDraft,
  PlayerPlaybackMode,
  RecordFormat,
  RecordFps,
  RecordMode,
  RecordQueueOptions,
  RecordResolution,
  SaveStatus,
  ScenarioConfig,
} from '../types';
import type { PlayerTargetConfig } from '../services/githubScenarioSync';
import { parseBlogContent } from '../utils/parser';
import { buildPlayFromHereScript } from '../utils/scriptLines';
import InsertionPalette, { InsertMode } from './InsertionPalette';
import ChatScriptComposer from './ChatScriptComposer';
import AssetSwitchModal from './AssetSwitchModal';
import AssignmentCheckModal from './AssignmentCheckModal';
import {
  RecordQueueButtons,
  RecordStatusBadge,
  RecordStatusDetail,
} from './RecordStatusControls';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Film,
  ListChecks,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';

export type EditorInputMode = 'chat' | 'text';

export interface PreviewOverride {
  content: string;
  label?: string;
}

interface ScriptEditorWorkspaceProps {
  draft: EditorDraft;
  scenarios: Record<string, ScenarioConfig>;
  playerTarget: PlayerTargetConfig;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  saveError: string | null;
  queueingRecordFormat: RecordFormat | null;
  recordQueueError: string | null;
  allowMultipleRecordQueue?: boolean;
  onUpdateDraft: (patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>) => void;
  onManualSave: () => void;
  onOpenPreview: (override?: PreviewOverride, mode?: PlayerPlaybackMode) => void;
  onQueueRecording: (format: RecordFormat, options?: RecordQueueOptions) => void;
}

function formatTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function ScriptEditorWorkspace({
  draft,
  scenarios,
  playerTarget,
  saveStatus,
  lastSavedAt,
  saveError,
  queueingRecordFormat,
  recordQueueError,
  allowMultipleRecordQueue = false,
  onUpdateDraft,
  onManualSave,
  onOpenPreview,
  onQueueRecording,
}: ScriptEditorWorkspaceProps) {
  // Default to LINE-style chat composer on smartphones/tablets, 2-column text editor on desktop
  const [editorMode, setEditorMode] = useState<EditorInputMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'chat' : 'text'
  );

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingSwitchAssetId, setPendingSwitchAssetId] = useState<string | null>(null);
  const [isAssignmentCheckOpen, setIsAssignmentCheckOpen] = useState(false);
  const [selectedRecordMode, setSelectedRecordMode] = useState<RecordMode>(draft.recordMode);
  const [selectedRecordDurationInput, setSelectedRecordDurationInput] = useState<string>(
    String(draft.recordDuration)
  );
  const [selectedRecordResolution, setSelectedRecordResolution] = useState<RecordResolution>(
    draft.recordResolution
  );
  const [selectedRecordFps, setSelectedRecordFps] = useState<RecordFps>(30);
  const [selectedRecordAvantSec, setSelectedRecordAvantSec] = useState<0 | 5 | 8 | 15>(0);

  useEffect(() => {
    setSelectedRecordMode(draft.recordMode);
    setSelectedRecordDurationInput(String(draft.recordDuration));
    setSelectedRecordResolution(draft.recordResolution);
    setSelectedRecordFps(30);
    setSelectedRecordAvantSec(0);
  }, [draft.id, draft.recordMode, draft.recordDuration, draft.recordResolution]);

  const parsedRecordDuration = useMemo(() => {
    const n = Number(selectedRecordDurationInput);
    if (!Number.isFinite(n)) return 30;
    return Math.max(5, Math.min(600, Math.round(n)));
  }, [selectedRecordDurationInput]);

  const handleQueueWithRecordOptions = (format: RecordFormat) => {
    const effectiveAvant = selectedRecordMode === 'ending' ? 0 : selectedRecordAvantSec;
    const avantSuffix = effectiveAvant > 0 ? `&avant=${effectiveAvant}` : '';
    const queryParams =
      selectedRecordMode === 'ending'
        ? `mode=ending&duration=${parsedRecordDuration}`
        : selectedRecordMode === 'all'
          ? `mode=all&duration=${parsedRecordDuration}${avantSuffix}`
          : `mode=cinema${avantSuffix}`;
    onQueueRecording(format, {
      recordMode: selectedRecordMode,
      durationSec: parsedRecordDuration,
      resolution: selectedRecordResolution,
      fps: selectedRecordFps,
      queryParams,
    });
  };

  const recordOptionsDisabled = allowMultipleRecordQueue
    ? queueingRecordFormat !== null
    : draft.recordStatus === 'queued' ||
      draft.recordStatus === 'recording' ||
      queueingRecordFormat !== null;

  const recordModeControls = (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <select
        value={selectedRecordMode}
        onChange={(e) => setSelectedRecordMode(e.target.value as RecordMode)}
        disabled={recordOptionsDisabled}
        aria-label="録画モード"
        className="px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 disabled:opacity-60 cursor-pointer"
      >
        <option value="cinema">本編</option>
        <option value="ending">ED演出のみ</option>
        <option value="all">本編→ED</option>
      </select>
      {(selectedRecordMode === 'ending' || selectedRecordMode === 'all') && (
        <label className="inline-flex items-center gap-1 text-xs text-slate-600">
          <span className="whitespace-nowrap">ED</span>
          <input
            type="number"
            min={5}
            max={600}
            step={1}
            value={selectedRecordDurationInput}
            onChange={(e) => setSelectedRecordDurationInput(e.target.value)}
            disabled={recordOptionsDisabled}
            aria-label="ED秒数"
            className="w-16 px-2 py-1 text-xs font-semibold tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 disabled:opacity-60"
          />
          <span>秒</span>
        </label>
      )}
      {selectedRecordMode !== 'ending' && (
        <select
          value={String(selectedRecordAvantSec)}
          onChange={(e) => {
            const v = Number(e.target.value);
            setSelectedRecordAvantSec(v === 5 || v === 8 || v === 15 ? v : 0);
          }}
          disabled={recordOptionsDisabled}
          aria-label="冒頭アバン秒数"
          title="冒頭アバン（フラッシュ導入・黒タイトル省略）"
          className="px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-800 disabled:opacity-60 cursor-pointer"
        >
          <option value="0">アバンなし</option>
          <option value="5">アバン5秒</option>
          <option value="8">アバン8秒</option>
          <option value="15">アバン15秒</option>
        </select>
      )}
      <select
        value={selectedRecordResolution}
        onChange={(e) => setSelectedRecordResolution(e.target.value as RecordResolution)}
        disabled={recordOptionsDisabled}
        aria-label="録画解像度"
        title="録画解像度（1080p / 4K）"
        className="px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-800 disabled:opacity-60 cursor-pointer"
      >
        <option value="1080p">1080p</option>
        <option value="4k">4K</option>
      </select>
      <select
        value={String(selectedRecordFps)}
        onChange={(e) => setSelectedRecordFps(Number(e.target.value) === 60 ? 60 : 30)}
        disabled={recordOptionsDisabled}
        aria-label="録画フレームレート"
        title="フレームレート（30fps / 60fps）"
        className="px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-800 disabled:opacity-60 cursor-pointer"
      >
        <option value="30">30fps</option>
        <option value="60">60fps</option>
      </select>
    </div>
  );

  const parsedScenarios = useMemo(() => parseBlogContent(draft.content), [draft.content]);

  const stats = useMemo(() => {
    const lines = draft.content ? draft.content.split(/\r?\n/).length : 0;
    const dialogueCount = parsedScenarios.reduce(
      (sum, sc) => sum + sc.items.filter((i) => i.type === 'dialogue').length,
      0
    );
    return {
      scenarioCount: parsedScenarios.length,
      dialogueCount,
      lines,
      chars: draft.content.length,
    };
  }, [draft.content, parsedScenarios]);

  const handleInsert = (
    snippet: string,
    options?: { mode?: InsertMode; cursorOffsetFromEnd?: number }
  ) => {
    const textarea = textareaRef.current;
    const content = draft.content;
    const start = textarea ? textarea.selectionStart : content.length;
    const end = textarea ? textarea.selectionEnd : content.length;

    const before = content.slice(0, start);
    const after = content.slice(end);
    const mode = options?.mode ?? 'line';

    let insertion = snippet;
    if (mode === 'line') {
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
      const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
      insertion =
        (needsLeadingNewline ? '\n' : '') +
        snippet +
        (needsTrailingNewline && !snippet.endsWith(': ') ? '\n' : '');
    }

    const nextContent = before + insertion + after;
    const nextCursorPos =
      before.length + insertion.length - (options?.cursorOffsetFromEnd ?? 0);

    onUpdateDraft({ content: nextContent });

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursorPos, nextCursorPos);
      }
    });
  };

  const handlePrependRequiredTags = () => {
    const header = `【タイトル】\n${draft.title || `${draft.assetId} のシナリオ`}\n\n【${draft.assetId}】\n`;
    onUpdateDraft({ content: header + draft.content });
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(draft.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      if (textareaRef.current) {
        textareaRef.current.select();
      }
    }
  };

  const handlePlayFromBlock = (blockIndex: number) => {
    const sliced = buildPlayFromHereScript({
      content: draft.content,
      scenarios,
      defaultAssetId: draft.assetId,
      defaultTitle: draft.title,
      startBlockIndex: blockIndex,
    });
    onOpenPreview({ content: sliced.content, label: sliced.previewLabel });
  };

  const handlePlayFromCursor = () => {
    const el = textareaRef.current;
    const pos = el ? el.selectionStart ?? 0 : 0;
    const lineIndex = draft.content.slice(0, pos).split(/\r?\n/).length - 1;
    const sliced = buildPlayFromHereScript({
      content: draft.content,
      scenarios,
      defaultAssetId: draft.assetId,
      defaultTitle: draft.title,
      startLineIndex: lineIndex,
    });
    onOpenPreview({ content: sliced.content, label: sliced.previewLabel });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onOpenPreview();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onManualSave();
    }
  };

  const saveLabel = (() => {
    switch (saveStatus) {
      case 'unsaved':
        return '未保存（停止1秒後に自動保存）';
      case 'saving':
        return 'サーバーに保存中...';
      case 'saved': {
        const timeStr = formatTime(lastSavedAt || draft.updatedAt);
        return timeStr ? `保存済み (${timeStr})` : '保存済み';
      }
      case 'error':
        return saveError || '保存に失敗しました';
      default: {
        const timeStr = formatTime(draft.updatedAt);
        return timeStr ? `同期済み (${timeStr})` : '待機中';
      }
    }
  })();

  const modeSwitcher = (
    <div
      className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg shrink-0"
      role="tablist"
      aria-label="編集モード切替"
    >
      <button
        type="button"
        role="tab"
        aria-selected={editorMode === 'chat'}
        onClick={() => setEditorMode('chat')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          editorMode === 'chat'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>チャット</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={editorMode === 'text'}
        onClick={() => setEditorMode('text')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          editorMode === 'text'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <FileText className="w-3.5 h-3.5" />
        <span>テキスト</span>
      </button>
    </div>
  );

  const assetIds = useMemo(() => Object.keys(scenarios), [scenarios]);

  const handleRequestChangeAsset = (nextAssetId: string) => {
    if (!nextAssetId || nextAssetId === draft.assetId || !scenarios[nextAssetId]) return;
    setPendingSwitchAssetId(nextAssetId);
  };

  const modals = (
    <>
      <AssetSwitchModal
        isOpen={Boolean(pendingSwitchAssetId)}
        content={draft.content}
        fromAssetId={draft.assetId}
        toAssetId={pendingSwitchAssetId || draft.assetId}
        scenarios={scenarios}
        onApply={({ nextAssetId, nextContent }) => {
          onUpdateDraft({ assetId: nextAssetId, content: nextContent });
          setPendingSwitchAssetId(null);
        }}
        onSwitchDisplayOnly={(nextAssetId) => {
          onUpdateDraft({ assetId: nextAssetId });
          setPendingSwitchAssetId(null);
        }}
        onCancel={() => setPendingSwitchAssetId(null)}
      />
      <AssignmentCheckModal
        isOpen={isAssignmentCheckOpen}
        content={draft.content}
        defaultAssetId={draft.assetId}
        scenarios={scenarios}
        onUpdateContent={(nextContent) => onUpdateDraft({ content: nextContent })}
        onClose={() => setIsAssignmentCheckOpen(false)}
      />
    </>
  );

  // --- MODE 1: CHAT COMPOSER (LINE-Style, Thumb-Friendly) ---
  if (editorMode === 'chat') {
    return (
      <div className="flex flex-col h-[calc(100dvh-56px)] bg-slate-50">
        {/* Compact Top Sub-Bar */}
        <div className="px-3 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={draft.title}
              onChange={(e) => onUpdateDraft({ title: e.target.value })}
              aria-label="ドキュメントのタイトル"
              placeholder="タイトルを入力..."
              className="w-full text-sm sm:text-base font-bold text-slate-900 bg-transparent border-none p-0 focus:outline-none focus:ring-0 truncate placeholder:text-slate-400"
            />
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums mt-0.5">
              {assetIds.length > 0 ? (
                <select
                  value={scenarios[draft.assetId] ? draft.assetId : assetIds[0]}
                  onChange={(e) => handleRequestChangeAsset(e.target.value)}
                  aria-label="表示するアセット"
                  title="表示するアセットを切り替え（キャラの割り付け変更ポップアップ）"
                  className="max-w-[160px] px-1.5 py-0.5 text-[11px] font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded cursor-pointer focus:border-teal-700"
                >
                  {assetIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="truncate">{draft.assetId}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>セリフ {stats.dialogueCount}</span>
              <span aria-hidden="true">·</span>
              <span>{stats.chars} 文字</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {modeSwitcher}
            <button
              type="button"
              onClick={() => setIsAssignmentCheckOpen(true)}
              aria-label="割り当てチェック"
              title="1行目から未割り当てのキャラ・シーンをチェック"
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">割り当てチェック</span>
            </button>
            <button
              type="button"
              onClick={handleCopyAll}
              aria-label="本文をコピー"
              title="本文をコピー"
              className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-teal-700" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Recording Status & Reservation Bar (Chat Mode) */}
        <div className="px-3 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">録画状態</span>
            <RecordStatusBadge
              status={draft.recordStatus}
              format={draft.recordFormat}
              compact
            />
            <RecordStatusDetail
              status={draft.recordStatus}
              recordFile={draft.recordFile}
              recordError={draft.recordError}
              inline
            />
            {recordQueueError && (
              <span className="text-[11px] text-red-700">{recordQueueError}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {recordModeControls}
            <RecordQueueButtons
              status={draft.recordStatus}
              currentFormat={draft.recordFormat}
              queueingFormat={queueingRecordFormat}
              onQueue={handleQueueWithRecordOptions}
              size="sm"
              allowMultiple={allowMultipleRecordQueue}
            />
          </div>
        </div>

        <ChatScriptComposer
          draft={draft}
          scenarios={scenarios}
          playerTarget={playerTarget}
          saveStatus={saveStatus}
          lastSavedAt={lastSavedAt}
          saveError={saveError}
          onUpdateDraft={onUpdateDraft}
          onManualSave={onManualSave}
          onPlayFromHere={handlePlayFromBlock}
        />

        {modals}
      </div>
    );
  }

  // --- MODE 2: 2-COLUMN TEXT EDITOR (Ready for future Option 2 bottom dock on mobile) ---
  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-57px)] min-h-[calc(100vh-57px)]">
      {/* Left Column: Insertion Palette */}
      <div className="w-full lg:w-[400px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 lg:h-full overflow-hidden">
        <InsertionPalette
          scenarios={scenarios}
          activeAssetId={draft.assetId}
          playerTarget={playerTarget}
          defaultTitle={draft.title}
          onChangeActiveAsset={handleRequestChangeAsset}
          onInsert={handleInsert}
        />
      </div>

      {/* Right Column: Manuscript Writing Workspace */}
      <section className="flex-1 min-w-0 flex flex-col bg-slate-50/70 lg:h-full">
        {/* Manuscript Header Toolbar */}
        <div className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex-1 min-w-[200px]">
            <input
              type="text"
              value={draft.title}
              onChange={(e) => onUpdateDraft({ title: e.target.value })}
              aria-label="ドキュメントのタイトル"
              placeholder="タイトルを入力..."
              className="w-full text-base font-bold text-slate-900 bg-transparent border-none p-0 focus:outline-none focus:ring-0 placeholder:text-slate-400"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
              <span>{stats.scenarioCount} シナリオ検出</span>
              <span aria-hidden="true">·</span>
              <span>セリフ {stats.dialogueCount}</span>
              <span aria-hidden="true">·</span>
              <span>{stats.lines} 行</span>
              <span aria-hidden="true">·</span>
              <span>{stats.chars} 文字</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {modeSwitcher}

            <button
              type="button"
              onClick={() => setIsAssignmentCheckOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title="1行目から走査して未割り当てのキャラ・シーンを置換する"
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>割り当てチェック</span>
            </button>

            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-700" />
                  <span>コピー完了</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>本文をコピー</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePlayFromCursor}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title="現在のカーソル行から途中再生"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>カーソルから再生</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPreview(undefined, 'standard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title="本番Adv_Playerで最初からプレビュー (Ctrl/Cmd + Enter)"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>プレビュー</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPreview(undefined, 'cinema')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title="シネマモードでプレビュー (?mode=cinema)"
            >
              <Film className="w-3.5 h-3.5" />
              <span>シネマ再生</span>
            </button>

            <RecordQueueButtons
              status={draft.recordStatus}
              currentFormat={draft.recordFormat}
              queueingFormat={queueingRecordFormat}
              onQueue={handleQueueWithRecordOptions}
              size="md"
              allowMultiple={allowMultipleRecordQueue}
            />
          </div>
        </div>

        {/* Recording Status Bar (Text Mode) */}
        <div className="px-4 sm:px-6 py-2 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-slate-500 font-medium whitespace-nowrap">録画状態:</span>
            <RecordStatusBadge
              status={draft.recordStatus}
              format={draft.recordFormat}
              compact
            />
            <RecordStatusDetail
              status={draft.recordStatus}
              recordFile={draft.recordFile}
              recordError={draft.recordError}
            />
            {recordQueueError && (
              <span className="text-xs text-red-700">{recordQueueError}</span>
            )}
          </div>
          {recordModeControls}
        </div>

        {/* Helpful Diagnostic Banner when scenario tags are missing */}
        {parsedScenarios.length === 0 && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                プレビュー対象が未検出です。本文に「【タイトル】」と「【{draft.assetId}】」を含めてください。
              </span>
            </div>
            <button
              type="button"
              onClick={handlePrependRequiredTags}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>先頭に補完する</span>
            </button>
          </div>
        )}

        {/* Main Script Textarea */}
        <div className="flex-1 min-h-[440px] lg:min-h-0 p-4 sm:p-6 flex flex-col">
          <div className="flex-1 flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden">
            <textarea
              ref={textareaRef}
              value={draft.content}
              onChange={(e) => onUpdateDraft({ content: e.target.value })}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              translate="no"
              placeholder="左のパレットからタイトル・シーン・役名を挿入してシナリオを執筆してください..."
              className="flex-1 w-full h-full resize-none p-5 sm:p-6 font-mono text-sm leading-7 text-slate-900 placeholder:text-slate-400 focus:outline-none notranslate"
            />
            <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Ctrl / Cmd + Enter でプレビュー · Ctrl / Cmd + S で即時保存</span>
              <div className="flex items-center gap-2.5 tabular-nums">
                <span
                  className={
                    saveStatus === 'error'
                      ? 'text-red-700 font-medium'
                      : saveStatus === 'saved'
                        ? 'text-teal-700 font-medium'
                        : 'text-slate-500'
                  }
                >
                  {saveLabel}
                </span>
                {(saveStatus === 'error' || saveStatus === 'unsaved') && (
                  <button
                    type="button"
                    onClick={onManualSave}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{saveStatus === 'error' ? '再試行' : '今すぐ保存'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {modals}
    </div>
  );
}
