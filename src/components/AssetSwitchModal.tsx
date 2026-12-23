/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CharacterConfig, ScenarioConfig } from '../types';
import {
  applyAssetSwitchRemap,
  extractScriptCharacters,
} from '../utils/assetRemap';
import SafeImage from './SafeImage';
import { ArrowRight, ArrowRightLeft, Check, RefreshCw, X } from 'lucide-react';

interface AssetSwitchModalProps {
  isOpen: boolean;
  content: string;
  fromAssetId: string;
  toAssetId: string;
  scenarios: Record<string, ScenarioConfig>;
  onApply: (result: {
    nextAssetId: string;
    nextContent: string;
    replacedCharacterCount: number;
    replacedAssetTagCount: number;
  }) => void;
  onSwitchDisplayOnly: (nextAssetId: string) => void;
  onCancel: () => void;
}

export default function AssetSwitchModal({
  isOpen,
  content,
  fromAssetId,
  toAssetId,
  scenarios,
  onApply,
  onSwitchDisplayOnly,
  onCancel,
}: AssetSwitchModalProps) {
  const toAsset = scenarios[toAssetId];
  const targetCharacters = useMemo<CharacterConfig[]>(
    () => (toAsset ? Object.values(toAsset.characters) : []),
    [toAsset]
  );

  const detectedChars = useMemo(
    () => (isOpen ? extractScriptCharacters(content, scenarios, fromAssetId) : []),
    [isOpen, content, scenarios, fromAssetId]
  );

  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [replaceAssetTags, setReplaceAssetTags] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) return;
    const initial: Record<string, string> = {};
    for (const detected of detectedChars) {
      const exactMatch = targetCharacters.find(
        (c) => c.key === detected.name || c.displayName === detected.name
      );
      initial[detected.name] = exactMatch ? exactMatch.key : '';
    }
    setMapping(initial);
    setReplaceAssetTags(true);
  }, [isOpen, fromAssetId, toAssetId, detectedChars, targetCharacters]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const selectedCount = Object.values(mapping).filter(Boolean).length;

  const handleAutoAssignInOrder = () => {
    if (targetCharacters.length === 0) return;
    const next: Record<string, string> = {};
    detectedChars.forEach((detected, idx) => {
      const exactMatch = targetCharacters.find(
        (c) => c.key === detected.name || c.displayName === detected.name
      );
      next[detected.name] =
        exactMatch?.key ?? targetCharacters[idx % targetCharacters.length].key;
    });
    setMapping(next);
  };

  const handleConfirm = () => {
    const { nextContent, replacedCharacterCount, replacedAssetTagCount } =
      applyAssetSwitchRemap({
        content,
        fromAssetId,
        toAssetId,
        characterMap: mapping,
        replaceAssetTags,
      });
    onApply({
      nextAssetId: toAssetId,
      nextContent,
      replacedCharacterCount,
      replacedAssetTagCount,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label="キャラの割り付けを変える"
    >
      <div
        className="w-full sm:max-w-xl max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-teal-700 shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                キャラの割り付けを変える
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="px-2 py-0.5 font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                {fromAssetId}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="px-2 py-0.5 font-bold bg-teal-50 text-teal-900 border border-teal-200 rounded-md">
                {toAssetId}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="閉じる"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Option: replace 【assetId】 tags too */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={replaceAssetTags}
              onChange={(e) => setReplaceAssetTags(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-teal-700 cursor-pointer"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              本文中のアセットタグ{' '}
              <code className="font-mono font-semibold text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                【{fromAssetId}】
              </code>{' '}
              も{' '}
              <code className="font-mono font-semibold text-teal-900 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                【{toAssetId}】
              </code>{' '}
              にまとめて置換する
            </span>
          </label>

          {detectedChars.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">
                本文中に置換対象のキャラクターが見つかりませんでした。
              </p>
              <p>そのままアセットを切り替えることができます。</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  変更前のキャラ → {toAssetId} のキャラを選択（{detectedChars.length}人検出）
                </p>
                {targetCharacters.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoAssignInOrder}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>順番に自動割当</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {detectedChars.map((item) => {
                  const chosenKey = mapping[item.name] || '';
                  const chosenChar = chosenKey
                    ? targetCharacters.find((c) => c.key === chosenKey) ?? null
                    : null;

                  return (
                    <div
                      key={item.name}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2.5"
                    >
                      {/* Old Character */}
                      <div className="flex items-center gap-2.5 sm:w-[44%] min-w-0">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                          <SafeImage
                            src={item.resolvedChar?.avatarUrl || ''}
                            alt={item.name}
                            fallbackLabel={item.name}
                            fallbackColor={item.resolvedChar?.color || '#64748b'}
                            className="w-full h-full object-cover object-top"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            本文中 {item.count} 箇所
                          </div>
                        </div>
                      </div>

                      <ArrowRight className="hidden sm:block w-4 h-4 text-slate-400 shrink-0" />

                      {/* New Character Selector */}
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                          {chosenChar ? (
                            <SafeImage
                              src={chosenChar.avatarUrl}
                              alt={chosenChar.displayName || chosenChar.key}
                              fallbackLabel={chosenChar.displayName || chosenChar.key}
                              fallbackColor={chosenChar.color}
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] font-medium text-slate-400">
                              未選択
                            </div>
                          )}
                        </div>
                        <select
                          value={chosenKey}
                          onChange={(e) =>
                            setMapping((prev) => ({
                              ...prev,
                              [item.name]: e.target.value,
                            }))
                          }
                          aria-label={`${item.name} の置換先キャラクター`}
                          className={`flex-1 min-w-0 px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border focus:border-teal-700 cursor-pointer ${
                            chosenKey
                              ? 'bg-teal-50/60 border-teal-300 text-teal-950'
                              : 'bg-slate-50 border-slate-300 text-slate-700'
                          }`}
                        >
                          <option value="">そのまま残す（置換しない）</option>
                          {targetCharacters.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.displayName || c.key}
                              {c.displayName && c.displayName !== c.key ? ` (${c.key})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSwitchDisplayOnly(toAssetId)}
            className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            置換せず表示だけ切替
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>
                一気に置換する
                {selectedCount > 0 ? `（${selectedCount}キャラ）` : ''}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
