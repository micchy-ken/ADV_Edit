/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BgmTrack,
  EnqueueTiktokUploadInput,
  RecordJob,
  TiktokAccount,
} from '../types';
import {
  AlertCircle,
  Loader2,
  Monitor,
  Music,
  RefreshCw,
  Send,
  Settings,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';

interface TiktokUploadModalProps {
  job: RecordJob;
  accounts: TiktokAccount[];
  isTiktokTableAvailable: boolean;
  bgmTracks: BgmTrack[];
  isBgmTableAvailable: boolean;
  onRefreshBgmTracks: () => void;
  onClose: () => void;
  onOpenTiktokSettings: () => void;
  onSubmit: (input: EnqueueTiktokUploadInput) => Promise<boolean>;
}

function formatTrackDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function TiktokUploadModal({
  job,
  accounts,
  isTiktokTableAvailable,
  bgmTracks,
  isBgmTableAvailable,
  onRefreshBgmTracks,
  onClose,
  onOpenTiktokSettings,
  onSubmit,
}: TiktokUploadModalProps) {
  const sortedAccounts = useMemo(
    () => [...accounts].sort((a, b) => a.sortOrder - b.sortOrder),
    [accounts]
  );

  const initialAccount = sortedAccounts[0] || null;
  const isVertical = job.format === 'vertical';
  const isEndingOnly = job.mode === 'ending';
  const isAllMode = job.mode === 'all';
  const autoEdStartSec = useMemo(() => {
    if (!isAllMode) return null;
    if (
      job.videoDurationSec !== null &&
      Number.isFinite(job.videoDurationSec) &&
      job.videoDurationSec > 0
    ) {
      return Number(Math.max(0, job.videoDurationSec - job.duration - 0.3).toFixed(1));
    }
    return null;
  }, [isAllMode, job.videoDurationSec, job.duration]);

  const [selectedAccountId, setSelectedAccountId] = useState<string>(initialAccount?.id || '');
  const [selectedBgmFilename, setSelectedBgmFilename] = useState<string>('');
  const [bgmVolume, setBgmVolume] = useState<number>(50);
  const [selectedEdBgmFilename, setSelectedEdBgmFilename] = useState<string>('');
  const [edBgmVolume, setEdBgmVolume] = useState<number>(60);
  const [edStartSecInput, setEdStartSecInput] = useState<string>(() =>
    autoEdStartSec !== null ? String(autoEdStartSec) : ''
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isSubmitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId || !job.outputFile || isSubmitting) return;
    const acc = sortedAccounts.find((a) => a.id === selectedAccountId);
    if (!acc) return;

    const parsedEdStart =
      isAllMode && edStartSecInput.trim() !== '' && Number.isFinite(Number(edStartSecInput))
        ? Math.max(0, Number(edStartSecInput))
        : null;

    setIsSubmitting(true);
    try {
      const ok = await onSubmit({
        recordJobId: job.id,
        documentId: job.documentId,
        tiktokAccountId: acc.id,
        accountName: acc.name,
        videoFilename: job.outputFile,
        videoFormat: job.format,
        videoMode: job.mode,
        title: job.title,
        bgmFilename: isEndingOnly ? null : selectedBgmFilename || null,
        bgmVolume,
        edBgmFilename: isEndingOnly || isAllMode ? selectedEdBgmFilename || null : null,
        edBgmVolume,
        edStartSec: isAllMode ? parsedEdStart : null,
        bgmFadeOutSec: 2.0,
      });
      if (ok) onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tt-upload-modal-title"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-900 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <Music className="w-5 h-5 text-cyan-400 shrink-0" />
            <h2
              id="tt-upload-modal-title"
              className="text-base font-bold truncate"
            >
              TikTok へ下書き送信（Inbox）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="閉じる"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Recording summary */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
            <div className="font-bold text-slate-900 truncate">{job.title}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold bg-white border border-slate-200 rounded text-slate-700">
                {isVertical ? (
                  <Smartphone className="w-3 h-3" />
                ) : (
                  <Monitor className="w-3 h-3" />
                )}
                <span>{isVertical ? 'スマホ縦 (9:16)' : 'PC横 (16:9)'}</span>
              </span>
              <span className="px-2 py-0.5 font-semibold bg-white border border-slate-200 rounded text-slate-700">
                {job.resolution === '4k' ? '4K' : '1080p'} / {job.fps}fps
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-500 truncate" title={job.outputFile || ''}>
              ファイル: {job.outputFile}
            </p>
            {!isVertical && (
              <p className="flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>PC横動画です（TikTok は「スマホ縦」録画がおすすめです）</span>
              </p>
            )}
          </div>

          {!isTiktokTableAvailable ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
              <p className="font-bold">TikTok 連携テーブルが未作成です</p>
              <p>
                PostgreSQL に{' '}
                <code className="font-mono bg-amber-100 px-1 rounded">tiktok_publishing.sql</code>{' '}
                を適用すると録画キューからの下書き送信が利用できます。
              </p>
            </div>
          ) : sortedAccounts.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5">
              <p className="font-bold">まだ TikTok アカウントが登録されていません</p>
              <p>
                「ヘッダ・ブログ &gt; TikTok連携」タブで Client Key / Secret / Refresh Token を暗号化登録してから送信してください。
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTiktokSettings();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>TikTok連携を設定する</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="tt-account" className="text-xs font-semibold text-slate-700">
                    送信先 TikTok アカウント
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTiktokSettings();
                    }}
                    className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    アカウント管理
                  </button>
                </div>
                <select
                  id="tt-account"
                  required
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                >
                  {sortedAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Optional BGM (defaults to None so user can attach TikTok trending official sound in app) */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Music className="w-3.5 h-3.5 text-teal-700" />
                    <span>BGM 合成（任意・既定は無音）</span>
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshBgmTracks}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>曲リスト更新</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  <strong>「なし（無音）」</strong>のまま送ると、スマホの TikTok アプリ上で<strong>公式トレンド音源</strong>を1タップで綺麗に付けられます。自前の曲を入れたい場合のみ以下で選択してください。
                </p>

                {isBgmTableAvailable && bgmTracks.length > 0 && (
                  <div className="space-y-2.5">
                    {!isEndingOnly && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="tt-bgm-select"
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          {isAllMode ? '本編 BGM（ループ・2秒FO）' : 'BGM（ループ・2秒FO）'}
                        </label>
                        <select
                          id="tt-bgm-select"
                          value={selectedBgmFilename}
                          onChange={(e) => setSelectedBgmFilename(e.target.value)}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                        >
                          <option value="">なし（無音のまま送信・公式音源向け）</option>
                          {bgmTracks.map((track) => {
                            const dur = formatTrackDuration(track.durationSec);
                            return (
                              <option key={track.filename} value={track.filename}>
                                {track.label}
                                {dur ? ` (${dur})` : ''}
                              </option>
                            );
                          })}
                        </select>

                        {selectedBgmFilename && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Volume2 className="w-3.5 h-3.5 text-teal-700" />
                                <span>本編音量</span>
                              </span>
                              <span className="font-mono font-bold tabular-nums">{bgmVolume}%</span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              step={5}
                              value={bgmVolume}
                              onChange={(e) => setBgmVolume(Number(e.target.value))}
                              className="w-full accent-teal-700 cursor-pointer"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {(isEndingOnly || isAllMode) && (
                      <div
                        className={`space-y-1.5 ${
                          isAllMode ? 'pt-2 border-t border-slate-200' : ''
                        }`}
                      >
                        <label
                          htmlFor="tt-ed-bgm-select"
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          ED BGM（一発再生・終わり2秒FO）
                        </label>
                        <select
                          id="tt-ed-bgm-select"
                          value={selectedEdBgmFilename}
                          onChange={(e) => setSelectedEdBgmFilename(e.target.value)}
                          className="w-full px-3 py-2 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                        >
                          <option value="">なし</option>
                          {bgmTracks.map((track) => {
                            const dur = formatTrackDuration(track.durationSec);
                            return (
                              <option key={track.filename} value={track.filename}>
                                {track.label}
                                {dur ? ` (${dur})` : ''}
                              </option>
                            );
                          })}
                        </select>

                        {selectedEdBgmFilename && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Volume2 className="w-3.5 h-3.5 text-indigo-700" />
                                <span>ED 音量</span>
                              </span>
                              <span className="font-mono font-bold tabular-nums">{edBgmVolume}%</span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              step={5}
                              value={edBgmVolume}
                              onChange={(e) => setEdBgmVolume(Number(e.target.value))}
                              className="w-full accent-indigo-700 cursor-pointer"
                            />
                          </div>
                        )}

                        {isAllMode && selectedEdBgmFilename && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600">
                            <label htmlFor="tt-ed-start" className="font-semibold">
                              ED 開始時刻（秒）:
                            </label>
                            <input
                              id="tt-ed-start"
                              type="number"
                              min={0}
                              step={0.1}
                              value={edStartSecInput}
                              onChange={(e) => setEdStartSecInput(e.target.value)}
                              className="w-24 px-2 py-1 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-md text-slate-900 tabular-nums"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-950 leading-relaxed">
                送信が完了すると、スマホの <strong>TikTok アプリの受信トレイ（通知）</strong> に「動画が準備できました」と届きます。通知をタップして公式音源やキャプションを付けて公開してください（1日5件まで）。
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedAccountId}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5 text-cyan-400" />
                  )}
                  <span>{isSubmitting ? 'キュー投入中...' : 'TikTok 下書きへ送信'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
