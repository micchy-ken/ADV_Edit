/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CharacterConfig, ItemConfig, ScenarioConfig } from '../types';
import {
  AssignmentIssue,
  findNextAssignmentIssue,
  replaceIssueFromLineOnward,
} from '../utils/assetRemap';
import { SOLID_COLOR_SCENES } from './SharedInsertPanels';
import SafeImage from './SafeImage';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Package,
  SkipForward,
  UserCheck,
  X,
} from 'lucide-react';

interface ReplacementLogEntry {
  lineNumber: number;
  kindLabel: string;
  fromName: string;
  toName: string;
  count: number;
}

interface AssignmentCheckModalProps {
  isOpen: boolean;
  content: string;
  defaultAssetId: string;
  scenarios: Record<string, ScenarioConfig>;
  onUpdateContent: (nextContent: string) => void;
  onClose: () => void;
}

const KIND_LABELS: Record<AssignmentIssue['kind'], string> = {
  character: 'キャラクター',
  scene: 'シーン',
  item: 'アイテム',
  asset: 'アセット',
};

const SOURCE_LABELS: Record<AssignmentIssue['source'], string> = {
  cast: '【登場人物】',
  spotlight: '【スポット】',
  dialogue: 'セリフ話者',
  scene: '【シーン】',
  item: '【アイテム】',
  asset: 'アセットタグ',
};

export default function AssignmentCheckModal({
  isOpen,
  content,
  defaultAssetId,
  scenarios,
  onUpdateContent,
  onClose,
}: AssignmentCheckModalProps) {
  const [skippedKeys, setSkippedKeys] = useState<Set<string>>(() => new Set());
  const [logs, setLogs] = useState<ReplacementLogEntry[]>([]);
  const [browseAssetId, setBrowseAssetId] = useState<string>(defaultAssetId);

  // Reset scan state each time modal opens
  useEffect(() => {
    if (isOpen) {
      setSkippedKeys(new Set());
      setLogs([]);
    }
  }, [isOpen]);

  const currentIssue = useMemo<AssignmentIssue | null>(() => {
    if (!isOpen) return null;
    return findNextAssignmentIssue({
      content,
      scenarios,
      defaultAssetId,
      skippedKeys,
    });
  }, [isOpen, content, scenarios, defaultAssetId, skippedKeys]);

  useEffect(() => {
    if (currentIssue) {
      setBrowseAssetId(currentIssue.contextAssetId);
    }
  }, [currentIssue?.issueKey, currentIssue?.contextAssetId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const allAssetIds = useMemo(() => Object.keys(scenarios), [scenarios]);

  const browseAsset = useMemo(
    () =>
      scenarios[browseAssetId] ||
      (currentIssue ? scenarios[currentIssue.contextAssetId] : undefined) ||
      scenarios[allAssetIds[0]],
    [scenarios, browseAssetId, currentIssue, allAssetIds]
  );

  const candidateCharacters = useMemo<CharacterConfig[]>(
    () => (browseAsset ? Object.values(browseAsset.characters) : []),
    [browseAsset]
  );

  const candidateScenes = useMemo<[string, string][]>(
    () => (browseAsset ? Object.entries(browseAsset.scenes) : []),
    [browseAsset]
  );

  const candidateItems = useMemo<ItemConfig[]>(
    () => (browseAsset?.items ? Object.values(browseAsset.items) : []),
    [browseAsset]
  );

  if (!isOpen) return null;

  const handleSelectReplacement = (targetAssetId: string, targetName: string) => {
    if (!currentIssue) return;
    const { nextContent, replacedCount } = replaceIssueFromLineOnward({
      content,
      issue: currentIssue,
      targetAssetId,
      targetName,
    });

    const displayTarget =
      currentIssue.kind === 'asset' ||
      targetAssetId === currentIssue.contextAssetId ||
      (currentIssue.kind === 'scene' && (targetName === '黒' || targetName === '白'))
        ? targetName
        : `（${targetAssetId}）${targetName}`;

    // If replacing a bare dialogue line with a guest character (without 【登場人物】),
    // accept the resulting bare speaker in this scan so we don't re-flag it immediately.
    if (
      currentIssue.kind === 'character' &&
      currentIssue.source === 'dialogue' &&
      targetAssetId !== currentIssue.contextAssetId
    ) {
      setSkippedKeys((prev) => {
        const next = new Set(prev);
        next.add(`character::${currentIssue.contextAssetId}::${targetName}`);
        return next;
      });
    }

    onUpdateContent(nextContent);
    setLogs((prev) => [
      {
        lineNumber: currentIssue.lineIndex + 1,
        kindLabel: KIND_LABELS[currentIssue.kind],
        fromName: currentIssue.unknownName,
        toName: displayTarget,
        count: replacedCount,
      },
      ...prev,
    ]);
  };

  const handleSkipCurrent = () => {
    if (!currentIssue) return;
    setSkippedKeys((prev) => {
      const next = new Set(prev);
      next.add(currentIssue.issueKey);
      return next;
    });
  };

  const isGuestBrowsing = Boolean(
    currentIssue && browseAsset && browseAsset.id !== currentIssue.contextAssetId
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="割り当てチェック"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {currentIssue ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                割り当てチェック
              </h2>
              <p className="text-xs text-slate-500">
                {currentIssue
                  ? `1行目から走査中 · 未登録の${KIND_LABELS[currentIssue.kind]}を検出`
                  : '1行目から最終行までの走査が完了しました'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {logs.length > 0 && (
              <span className="px-2 py-0.5 text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded-md tabular-nums">
                置換 {logs.length} 件
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!currentIssue ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-bold text-slate-900">
                  {skippedKeys.size === 0
                    ? '未割り当てのキャラ・シーンはありません！'
                    : '最終行までチェックを完了しました'}
                </p>
                <p className="text-xs text-slate-500">
                  {logs.length > 0
                    ? `${logs.length} 種類の項目を置換しました。`
                    : skippedKeys.size > 0
                      ? `${skippedKeys.size} 件をスキップしました。`
                      : 'すべてのキャラクター・シーン・アイテムが現在のアセットに一致しています。'}
                </p>
              </div>

              {logs.length > 0 && (
                <div className="mt-4 text-left bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5 max-h-48 overflow-y-auto">
                  <div className="text-[11px] font-semibold text-slate-500">置換履歴</div>
                  {logs.map((entry, idx) => (
                    <div
                      key={`${entry.lineNumber}-${entry.fromName}-${idx}`}
                      className="text-xs text-slate-700 flex flex-wrap items-center gap-1.5"
                    >
                      <span className="font-mono text-[11px] text-slate-400">
                        L{entry.lineNumber}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-white border border-slate-200 rounded">
                        {entry.kindLabel}
                      </span>
                      <span className="font-semibold text-slate-900">{entry.fromName}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="font-bold text-teal-800">{entry.toName}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        （{entry.count}箇所）
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Issue Callout Card */}
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 font-mono font-bold bg-amber-600 text-white rounded-md tabular-nums">
                    {currentIssue.lineIndex + 1} 行目
                  </span>
                  <span className="px-2 py-0.5 font-semibold bg-white text-amber-900 border border-amber-300 rounded-md">
                    {SOURCE_LABELS[currentIssue.source]}
                  </span>
                  <span className="text-amber-900">
                    アセット: <strong>{currentIssue.contextAssetId}</strong>
                  </span>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-amber-200 font-mono text-xs text-slate-800 break-all">
                  {currentIssue.lineText}
                </div>

                <p className="text-xs text-amber-950 leading-relaxed">
                  <strong className="px-1.5 py-0.5 bg-amber-200/80 rounded text-amber-950">
                    {currentIssue.unknownName}
                  </strong>{' '}
                  は「{currentIssue.contextAssetId}」に未登録です。置換先を選ぶと、
                  <strong>{currentIssue.lineIndex + 1}行目以降の同名の{KIND_LABELS[currentIssue.kind]}</strong>
                  をまとめて置換します。
                </p>
              </div>

              {/* Asset switcher when picking guest character/scene/item */}
              {currentIssue.kind !== 'asset' && allAssetIds.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="check-browse-asset-select"
                    className="text-xs font-semibold text-slate-700"
                  >
                    置換先の候補アセット
                  </label>
                  <div className="flex items-center gap-2">
                    {isGuestBrowsing && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                        別アセット（ゲスト指定）
                      </span>
                    )}
                    <select
                      id="check-browse-asset-select"
                      value={browseAsset?.id || ''}
                      onChange={(e) => setBrowseAssetId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      {scenarios[currentIssue.contextAssetId] && (
                        <option value={currentIssue.contextAssetId}>
                          {currentIssue.contextAssetId}（現在のアセット）
                        </option>
                      )}
                      {allAssetIds
                        .filter((id) => id !== currentIssue.contextAssetId)
                        .map((id) => (
                          <option key={id} value={id}>
                            {id}（別アセット）
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Candidate Grid by Issue Kind */}
              {currentIssue.kind === 'character' && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                    <span>置換先キャラクターをクリック</span>
                  </div>
                  {candidateCharacters.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 bg-slate-50 rounded-lg">
                      このアセットにはキャラクターが登録されていません。別アセットを選ぶかスキップしてください。
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {candidateCharacters.map((char) => (
                        <button
                          key={char.key}
                          type="button"
                          onClick={() =>
                            handleSelectReplacement(
                              browseAsset?.id || currentIssue.contextAssetId,
                              char.key
                            )
                          }
                          className="group flex items-center gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-teal-600 hover:bg-teal-50/50 transition-colors text-left cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <SafeImage
                              src={char.avatarUrl}
                              alt={char.displayName || char.key}
                              fallbackLabel={char.displayName || char.key}
                              fallbackColor={char.color}
                              className="w-full h-full object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 group-hover:text-teal-900 truncate">
                              {char.displayName || char.key}
                            </div>
                            {char.displayName && char.displayName !== char.key && (
                              <div className="text-[11px] text-slate-500 truncate">
                                {char.key}
                              </div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentIssue.kind === 'scene' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-teal-700" />
                    <span>置換先シーンをクリック</span>
                  </div>

                  {/* Built-in solid color scenes */}
                  <div className="flex flex-wrap gap-2">
                    {SOLID_COLOR_SCENES.map((solid) => (
                      <button
                        key={solid.key}
                        type="button"
                        onClick={() =>
                          handleSelectReplacement(currentIssue.contextAssetId, solid.key)
                        }
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:border-teal-600 hover:bg-teal-50 transition-colors cursor-pointer"
                      >
                        <span
                          className="w-4 h-4 rounded border border-slate-300 shrink-0"
                          style={{ backgroundColor: solid.swatch }}
                        />
                        <span>{solid.label}</span>
                      </button>
                    ))}
                  </div>

                  {candidateScenes.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 bg-slate-50 rounded-lg">
                      このアセットにはシーンが登録されていません。
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {candidateScenes.map(([sceneKey, sceneUrl]) => (
                        <button
                          key={sceneKey}
                          type="button"
                          onClick={() =>
                            handleSelectReplacement(
                              browseAsset?.id || currentIssue.contextAssetId,
                              sceneKey
                            )
                          }
                          className="group rounded-xl overflow-hidden border border-slate-200 hover:border-teal-600 bg-white text-left transition-colors cursor-pointer"
                        >
                          <div className="aspect-video w-full bg-slate-900 overflow-hidden">
                            <SafeImage
                              src={sceneUrl}
                              alt={sceneKey}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          </div>
                          <div className="px-2.5 py-2 text-xs font-bold text-slate-900 group-hover:text-teal-900 truncate">
                            {sceneKey}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentIssue.kind === 'item' && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-teal-700" />
                    <span>置換先アイテムをクリック</span>
                  </div>
                  {candidateItems.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 bg-slate-50 rounded-lg">
                      このアセットにはアイテムが登録されていません。別アセットを選ぶかスキップしてください。
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {candidateItems.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            handleSelectReplacement(
                              browseAsset?.id || currentIssue.contextAssetId,
                              item.key
                            )
                          }
                          className="group flex items-center gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-teal-600 hover:bg-teal-50/50 transition-colors text-left cursor-pointer"
                        >
                          <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <SafeImage
                              src={item.imageUrl}
                              alt={item.name || item.key}
                              fallbackLabel={item.name || item.key}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 group-hover:text-teal-900 truncate">
                              {item.name || item.key}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentIssue.kind === 'asset' && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-teal-700" />
                    <span>置換先アセットをクリック</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {allAssetIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSelectReplacement(id, id)}
                        className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-teal-600 hover:bg-teal-50/50 text-left text-sm font-bold text-slate-900 transition-colors cursor-pointer truncate"
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          {currentIssue ? (
            <button
              type="button"
              onClick={handleSkipCurrent}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>この項目をスキップ</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
