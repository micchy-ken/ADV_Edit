/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CharacterConfig } from '../types';
import SafeImage from './SafeImage';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Scissors,
  Sparkles,
  X,
} from 'lucide-react';

export const MESSAGE_LENGTH_WARNING_THRESHOLD = 80;

type ZoomLevel = 'md' | 'lg' | 'xl';

interface MessageSplitModalProps {
  isOpen: boolean;
  kind: 'dialogue' | 'narration';
  speaker?: string;
  speakerConfig?: CharacterConfig | null;
  text: string;
  continuationNotice?: string | null;
  hasSplitAtLeastOnce?: boolean;
  onConfirmSplit: (part1: string, part2: string) => void;
  onClose: () => void;
}

/**
 * Pick a sensible default split index:
 * - If text > 80 chars: prefer a natural Japanese sentence/clause boundary at or before 80 chars.
 * - Otherwise: prefer a punctuation boundary near the middle, falling back to exact midpoint.
 */
function findSuggestedSplitIndex(chars: string[]): number {
  const len = chars.length;
  if (len <= 1) return 1;

  const strongBreaks = new Set(['。', '！', '？', '!', '?', '」', '』', '）', ')']);
  const softBreaks = new Set(['、', '，', ',', '…', '―', '　', ' ']);

  if (len > MESSAGE_LENGTH_WARNING_THRESHOLD) {
    const limit = Math.min(MESSAGE_LENGTH_WARNING_THRESHOLD, len - 1);
    const minReasonable = Math.max(1, Math.floor(limit * 0.45));

    // Look backward from char 80 for a strong sentence ending (split AFTER the punctuation)
    for (let i = limit; i >= minReasonable; i--) {
      if (strongBreaks.has(chars[i - 1])) {
        return i;
      }
    }
    // Look backward from char 80 for a softer comma/pause break
    for (let i = limit; i >= minReasonable; i--) {
      if (softBreaks.has(chars[i - 1])) {
        return i;
      }
    }
    return limit;
  }

  const mid = Math.floor(len / 2);
  let bestIdx = mid;
  let bestDist = Infinity;
  for (let i = 1; i < len; i++) {
    if (strongBreaks.has(chars[i - 1])) {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }
  if (bestDist <= Math.ceil(len * 0.3)) {
    return bestIdx;
  }
  for (let i = 1; i < len; i++) {
    if (softBreaks.has(chars[i - 1])) {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }
  return bestDist <= Math.ceil(len * 0.25) ? bestIdx : Math.max(1, mid);
}

export default function MessageSplitModal({
  isOpen,
  kind,
  speaker,
  speakerConfig,
  text,
  continuationNotice,
  hasSplitAtLeastOnce = false,
  onConfirmSplit,
  onClose,
}: MessageSplitModalProps) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [splitIndex, setSplitIndex] = useState<number>(() =>
    findSuggestedSplitIndex(chars)
  );
  const [zoom, setZoom] = useState<ZoomLevel>('lg');

  // Re-initialize suggested split position whenever the modal opens or target text changes
  useEffect(() => {
    if (!isOpen) return;
    setSplitIndex(findSuggestedSplitIndex(chars));
  }, [isOpen, text, chars]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || chars.length < 2) return null;

  const safeSplitIndex = Math.max(1, Math.min(splitIndex, chars.length - 1));
  const rawPart1 = chars.slice(0, safeSplitIndex).join('');
  const rawPart2 = chars.slice(safeSplitIndex).join('');
  const part1 = rawPart1.trim();
  const part2 = rawPart2.trim();
  const part1Len = Array.from(part1).length;
  const part2Len = Array.from(part2).length;
  const totalLen = chars.length;

  const part1Over = part1Len > MESSAGE_LENGTH_WARNING_THRESHOLD;
  const part2Over = part2Len > MESSAGE_LENGTH_WARNING_THRESHOLD;
  const canConfirm = part1.length > 0 && part2.length > 0;

  const tileSizeClass =
    zoom === 'xl'
      ? 'text-2xl sm:text-3xl min-w-[42px] sm:min-w-[48px] px-1.5 py-2 leading-none'
      : zoom === 'lg'
        ? 'text-xl sm:text-2xl min-w-[34px] sm:min-w-[38px] px-1 py-1.5 leading-none'
        : 'text-base sm:text-lg min-w-[26px] sm:min-w-[28px] px-1 py-1 leading-none';

  const handleJumpSuggested = () => {
    setSplitIndex(findSuggestedSplitIndex(chars));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="メッセージ分割"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto sm:hidden" />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Scissors className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  メッセージを2つに分割
                </h2>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  {kind === 'dialogue' && speaker ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                      {speakerConfig && (
                        <span className="w-4 h-4 rounded-full overflow-hidden inline-block shrink-0 border border-slate-200">
                          <SafeImage
                            src={speakerConfig.avatarUrl}
                            alt={speaker}
                            fallbackLabel={speaker}
                            fallbackColor={speakerConfig.color}
                            className="w-full h-full object-cover object-top"
                          />
                        </span>
                      )}
                      <span>{speaker}</span>
                    </span>
                  ) : (
                    <span className="font-semibold text-slate-700">ナレーション</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span
                    className={`tabular-nums font-semibold ${
                      totalLen > MESSAGE_LENGTH_WARNING_THRESHOLD
                        ? 'text-amber-700'
                        : 'text-slate-600'
                    }`}
                  >
                    現在 {totalLen} 文字
                    {totalLen > MESSAGE_LENGTH_WARNING_THRESHOLD && '（80文字超過）'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Character Zoom Selector */}
              <div
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200"
                role="group"
                aria-label="文字サイズ"
              >
                {(
                  [
                    { id: 'md', label: '標準' },
                    { id: 'lg', label: '大' },
                    { id: 'xl', label: '特大' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setZoom(item.id)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      zoom === item.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {continuationNotice && (
            <div className="px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900 flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>{continuationNotice}</span>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <p className="font-medium">
              <span className="text-rose-700 font-bold">2つ目の先頭にしたい文字</span>
              をタップしてください
            </p>
            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-200 border border-teal-400 inline-block" />
                <span>前半 {part1Len}文字</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-200 border border-sky-400 inline-block" />
                <span>後半 {part2Len}文字</span>
              </span>
            </div>
          </div>

          {/* Enlarged Tappable Character Grid */}
          <div className="p-3 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200 max-h-[38dvh] overflow-y-auto">
            <div className="flex flex-wrap items-center gap-y-2 gap-x-1">
              {chars.map((ch, idx) => {
                const isFirstChar = idx === 0;
                const isSplitStart = idx === safeSplitIndex;
                const isInPart1 = idx < safeSplitIndex;
                const isWhitespace = ch === ' ' || ch === '\u3000' || ch === '\t';

                const partColorClass = isInPart1
                  ? part1Over
                    ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                    : 'bg-teal-50 border-teal-200 text-teal-950 hover:bg-teal-100'
                  : isSplitStart
                    ? 'bg-rose-50 border-rose-500 text-rose-950 ring-2 ring-rose-500/40 font-bold'
                    : part2Over
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                      : 'bg-sky-50 border-sky-200 text-sky-950 hover:bg-sky-100';

                return (
                  <React.Fragment key={idx}>
                    {isSplitStart && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-1 mx-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold shadow-xs select-none shrink-0"
                        aria-hidden="true"
                      >
                        <Scissors className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isFirstChar}
                      onClick={() => setSplitIndex(idx)}
                      title={
                        isFirstChar
                          ? '1文字目では分割できません'
                          : `${idx + 1}文字目「${ch}」から2つ目に分割`
                      }
                      className={`inline-flex items-center justify-center rounded-lg border transition-colors select-none ${tileSizeClass} ${partColorClass} ${
                        isFirstChar ? 'opacity-70 cursor-default' : 'cursor-pointer active:scale-95'
                      }`}
                    >
                      {isWhitespace ? (
                        <span className="text-slate-400 text-xs">␣</span>
                      ) : (
                        ch
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Fine-Tune Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeSplitIndex <= 1}
                onClick={() => setSplitIndex((prev) => Math.max(1, prev - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>1文字前</span>
              </button>
              <button
                type="button"
                disabled={safeSplitIndex >= chars.length - 1}
                onClick={() =>
                  setSplitIndex((prev) => Math.min(chars.length - 1, prev + 1))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                <span>1文字後</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {totalLen > MESSAGE_LENGTH_WARNING_THRESHOLD && (
              <button
                type="button"
                onClick={handleJumpSuggested}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>80文字以内の区切りに合わせる</span>
              </button>
            )}
          </div>

          {/* 2-Part Split Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              className={`p-3 rounded-xl border space-y-1 ${
                part1Over
                  ? 'bg-amber-50/70 border-amber-300'
                  : 'bg-teal-50/50 border-teal-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  1つ目（{kind === 'dialogue' && speaker ? speaker : 'ナレーション'}）
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                    part1Over
                      ? 'bg-amber-200/80 text-amber-950'
                      : 'bg-teal-100 text-teal-900'
                  }`}
                >
                  {part1Over && <AlertTriangle className="w-3 h-3" />}
                  <span>{part1Len}文字</span>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                {part1 || '（空）'}
              </p>
            </div>

            <div
              className={`p-3 rounded-xl border space-y-1 ${
                part2Over
                  ? 'bg-amber-50/70 border-amber-300'
                  : 'bg-sky-50/50 border-sky-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  2つ目（{kind === 'dialogue' && speaker ? speaker : 'ナレーション'}）
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                    part2Over
                      ? 'bg-amber-200/80 text-amber-950'
                      : 'bg-sky-100 text-sky-900'
                  }`}
                >
                  {part2Over && <AlertTriangle className="w-3 h-3" />}
                  <span>{part2Len}文字</span>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                {part2 || '（空）'}
              </p>
            </div>
          </div>

          {(part1Over || part2Over) && (
            <p className="text-[11px] text-amber-800 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                分割後も80文字を超える部分は、そのまま続けてさらに分割できます。
              </span>
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            {hasSplitAtLeastOnce ? '完了して閉じる' : 'キャンセル'}
          </button>

          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => onConfirmSplit(part1, part2)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-xl transition-colors cursor-pointer"
          >
            <Scissors className="w-4 h-4" />
            <span>
              {part1Over || part2Over ? 'ここで分割（続けて分割）' : 'ここで2つに分割'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
