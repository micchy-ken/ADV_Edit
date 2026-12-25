/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BgmTrack,
  EnqueueTiktokUploadInput,
  EnqueueYoutubeUploadInput,
  RecordJob,
  SaveYoutubePresetInput,
  TiktokAccount,
  TiktokUploadJob,
  YoutubeChannel,
  YoutubePreset,
  YoutubeUploadJob,
} from '../types';
import YoutubeUploadModal from './YoutubeUploadModal';
import TiktokUploadModal from './TiktokUploadModal';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileVideo,
  FolderOpen,
  ListVideo,
  Loader2,
  Monitor,
  Music,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Timer,
  Trash2,
  XCircle,
  Youtube,
} from 'lucide-react';

interface RecordQueueViewProps {
  jobs: RecordJob[];
  isTableAvailable: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  youtubeChannels: YoutubeChannel[];
  youtubeUploadJobs: YoutubeUploadJob[];
  isYoutubeTableAvailable: boolean;
  youtubePresets: YoutubePreset[];
  isYoutubePresetTableAvailable: boolean;
  tiktokAccounts: TiktokAccount[];
  tiktokUploadJobs: TiktokUploadJob[];
  isTiktokTableAvailable: boolean;
  bgmTracks: BgmTrack[];
  isBgmTableAvailable: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotification: () => void;
  onRefresh: () => void;
  onCancelJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
  onRetryJob: (job: RecordJob) => void;
  onUploadToYoutube: (input: EnqueueYoutubeUploadInput) => Promise<boolean>;
  onSaveYoutubePreset: (input: SaveYoutubePresetInput) => Promise<YoutubePreset | null>;
  onCancelYoutubeJob: (jobId: string) => Promise<boolean>;
  onDeleteYoutubeJob: (jobId: string) => Promise<boolean>;
  onOpenYoutubeSettings: () => void;
  onUploadToTiktok: (input: EnqueueTiktokUploadInput) => Promise<boolean>;
  onCancelTiktokJob: (jobId: string) => Promise<boolean>;
  onDeleteTiktokJob: (jobId: string) => Promise<boolean>;
  onOpenTiktokSettings: () => void;
  onOpenDocument: (documentId: string) => void;
}

export function formatDurationJapanese(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return '—';
  }
  if (sec < 60) {
    return `${sec < 10 ? sec.toFixed(1) : Math.round(sec)}秒`;
  }
  const totalSec = Math.round(sec);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const remSec = totalSec % 60;
  if (hours > 0) {
    return `${hours}時間${String(mins).padStart(2, '0')}分${String(remSec).padStart(2, '0')}秒`;
  }
  return `${mins}分${String(remSec).padStart(2, '0')}秒`;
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

function parseAvantSecFromParams(params: string | null | undefined): number | null {
  if (!params) return null;
  const match = params.match(/(?:^|[?&])avant=(\d+)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatModeLabel(job: RecordJob): string {
  if (job.mode === 'ending') {
    return `ED演出 ${job.duration}秒${job.tempo ? ` / ${job.tempo}bpm` : ''}`;
  }
  if (job.mode === 'all') {
    return `本編→ED ${job.duration}秒${job.tempo ? ` / ${job.tempo}bpm` : ''}`;
  }
  return '本編';
}

export default function RecordQueueView({
  jobs,
  isTableAvailable,
  isLoading,
  errorMessage,
  youtubeChannels,
  youtubeUploadJobs,
  isYoutubeTableAvailable,
  youtubePresets,
  isYoutubePresetTableAvailable,
  tiktokAccounts,
  tiktokUploadJobs,
  isTiktokTableAvailable,
  bgmTracks,
  isBgmTableAvailable,
  notificationPermission,
  onRequestNotification,
  onRefresh,
  onCancelJob,
  onDeleteJob,
  onRetryJob,
  onUploadToYoutube,
  onSaveYoutubePreset,
  onCancelYoutubeJob,
  onDeleteYoutubeJob,
  onOpenYoutubeSettings,
  onUploadToTiktok,
  onCancelTiktokJob,
  onDeleteTiktokJob,
  onOpenTiktokSettings,
  onOpenDocument,
}: RecordQueueViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [youtubeModalJob, setYoutubeModalJob] = useState<RecordJob | null>(null);
  const [tiktokModalJob, setTiktokModalJob] = useState<RecordJob | null>(null);

  const youtubeJobsByRecordId = useMemo(() => {
    const map = new Map<string, YoutubeUploadJob[]>();
    for (const uj of youtubeUploadJobs) {
      if (!uj.recordJobId) continue;
      const list = map.get(uj.recordJobId) || [];
      list.push(uj);
      map.set(uj.recordJobId, list);
    }
    return map;
  }, [youtubeUploadJobs]);

  const tiktokJobsByRecordId = useMemo(() => {
    const map = new Map<string, TiktokUploadJob[]>();
    for (const tj of tiktokUploadJobs) {
      if (!tj.recordJobId) continue;
      const list = map.get(tj.recordJobId) || [];
      list.push(tj);
      map.set(tj.recordJobId, list);
    }
    return map;
  }, [tiktokUploadJobs]);

  const activeYoutubeCount = useMemo(
    () =>
      youtubeUploadJobs.filter((j) => j.status === 'queued' || j.status === 'uploading').length,
    [youtubeUploadJobs]
  );

  const activeTiktokCount = useMemo(
    () =>
      tiktokUploadJobs.filter((j) => j.status === 'queued' || j.status === 'uploading').length,
    [tiktokUploadJobs]
  );

  const recordingJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.status === 'recording')
        .sort(
          (a, b) =>
            new Date(a.startedAt || a.createdAt).getTime() -
            new Date(b.startedAt || b.createdAt).getTime()
        ),
    [jobs]
  );

  const queuedJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.status === 'queued')
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [jobs]
  );

  const historyJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.status === 'done' || j.status === 'failed' || j.status === 'canceled')
        .sort(
          (a, b) =>
            new Date(b.finishedAt || b.createdAt).getTime() -
            new Date(a.finishedAt || a.createdAt).getTime()
        ),
    [jobs]
  );

  const doneCount = useMemo(
    () => historyJobs.filter((j) => j.status === 'done').length,
    [historyJobs]
  );

  // Live 1-second timer while a job is currently recording
  useEffect(() => {
    if (recordingJobs.length === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [recordingJobs.length]);

  const renderQualityBadges = (job: RecordJob) => (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
        {job.format === 'horizontal' ? (
          <Monitor className="w-3 h-3 shrink-0" />
        ) : (
          <Smartphone className="w-3 h-3 shrink-0" />
        )}
        <span>{job.format === 'horizontal' ? 'PC横' : 'スマホ縦'}</span>
      </span>
      <span
        className={`px-2 py-0.5 text-[11px] font-bold rounded-md border whitespace-nowrap ${
          job.resolution === '4k'
            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
            : 'bg-slate-100 text-slate-700 border-slate-200'
        }`}
      >
        {job.resolution === '4k' ? '4K' : '1080p'}
      </span>
      <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200 tabular-nums whitespace-nowrap">
        {job.fps}fps
      </span>
      <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
        {formatModeLabel(job)}
      </span>
      {parseAvantSecFromParams(job.params) !== null && (
        <span className="px-2 py-0.5 text-[11px] font-bold rounded-md bg-violet-50 text-violet-800 border border-violet-200 whitespace-nowrap">
          アバン {parseAvantSecFromParams(job.params)}秒
        </span>
      )}
    </div>
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <ListVideo className="w-6 h-6 text-teal-700 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              録画キュー
            </h1>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            実行中 {recordingJobs.length} 件 · 録画待ち {queuedJobs.length} 件 · 完了 {doneCount} 件
            {activeYoutubeCount > 0 && ` · YouTube送信中/待ち ${activeYoutubeCount} 件`}
            {activeTiktokCount > 0 && ` · TikTok送信中/待ち ${activeTiktokCount} 件`}
            {(recordingJobs.length > 0 ||
              queuedJobs.length > 0 ||
              activeYoutubeCount > 0 ||
              activeTiktokCount > 0) &&
              ' · 10秒ごとに自動更新'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenYoutubeSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Youtube className="w-4 h-4 text-red-600" />
            <span>YouTube連携設定</span>
          </button>
          <button
            type="button"
            onClick={onOpenTiktokSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Music className="w-4 h-4 text-slate-900" />
            <span>TikTok連携設定</span>
          </button>
          {notificationPermission === 'default' && (
            <button
              type="button"
              onClick={onRequestNotification}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-4 h-4" />
              <span>完了をデスクトップ通知</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>最新の状態に更新</span>
          </button>
        </div>
      </div>

      {/* Missing table notice before SQL migration */}
      {!isTableAvailable && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
          <p className="font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>録画キュー用テーブル（record_jobs）が未作成です</span>
          </p>
          <p className="text-amber-900 leading-relaxed">
            PostgreSQL に <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">record_jobs</code>{' '}
            テーブルを追加して PostgREST を再読み込みすると、同じシナリオの連続予約・順番待ち一覧・完了実時間の記録が自動で有効になります。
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

      {/* Section 1: Active Queue (Recording + Queued) */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <span>実行中・録画待ち</span>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            ({recordingJobs.length + queuedJobs.length})
          </span>
        </h2>

        {recordingJobs.length === 0 && queuedJobs.length === 0 ? (
          <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-sm text-slate-500">
            現在実行中・待機中の録画予約はありません。シナリオ一覧や編集画面から複数件まとめて予約できます。
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Currently Recording Jobs */}
            {recordingJobs.map((job) => {
              const startedMs = job.startedAt ? new Date(job.startedAt).getTime() : NaN;
              const liveElapsedSec = Number.isFinite(startedMs)
                ? Math.max(0, (nowMs - startedMs) / 1000)
                : null;

              return (
                <div
                  key={job.id}
                  className="bg-sky-50/70 border border-sky-300 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-sky-600 text-white rounded-md whitespace-nowrap">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>実行中</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenDocument(job.documentId)}
                        className="text-base font-bold text-slate-900 hover:text-teal-800 truncate text-left cursor-pointer"
                      >
                        {job.title}
                      </button>
                    </div>
                    {renderQualityBadges(job)}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 md:text-right shrink-0">
                    <div className="space-y-0.5 tabular-nums">
                      <div className="inline-flex items-center gap-1 text-sm font-bold text-sky-900">
                        <Timer className="w-4 h-4 text-sky-700" />
                        <span>経過 {formatDurationJapanese(liveElapsedSec)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        開始: {formatDateTime(job.startedAt || job.createdAt)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Queued Jobs (FIFO order) */}
            {queuedJobs.map((job, idx) => (
              <div
                key={job.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded-md whitespace-nowrap tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>待ち #{idx + 1}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenDocument(job.documentId)}
                      className="text-base font-semibold text-slate-900 hover:text-teal-800 truncate text-left cursor-pointer"
                    >
                      {job.title}
                    </button>
                  </div>
                  {renderQualityBadges(job)}
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    予約: {formatDateTime(job.createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCancelJob(job.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>予約取消</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Completed / Failed / Canceled History */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <span>完了・履歴</span>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            ({historyJobs.length})
          </span>
        </h2>

        {historyJobs.length === 0 ? (
          <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-sm text-slate-500">
            まだ完了した録画履歴はありません。
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {historyJobs.map((job) => {
              const isDone = job.status === 'done';
              const isFailed = job.status === 'failed';
              const ytJobs = youtubeJobsByRecordId.get(job.id) || [];
              const ttJobs = tiktokJobsByRecordId.get(job.id) || [];

              return (
                <div
                  key={job.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isDone ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>完了</span>
                        </span>
                      ) : isFailed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-red-50 text-red-700 border border-red-200 rounded-md whitespace-nowrap">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>失敗</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded-md whitespace-nowrap">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>取消</span>
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenDocument(job.documentId)}
                        className="font-bold text-sm sm:text-base text-slate-900 hover:text-teal-800 truncate text-left cursor-pointer"
                      >
                        {job.title}
                      </button>
                    </div>

                    {renderQualityBadges(job)}

                    {isDone && job.outputFile && (
                      <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-800 truncate">
                        <FileVideo className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate" title={job.outputFile}>
                          {job.outputFile}
                        </span>
                      </div>
                    )}

                    {isFailed && job.errorMessage && (
                      <p className="text-xs text-red-700 break-words">{job.errorMessage}</p>
                    )}

                    {/* YouTube upload statuses for this recording */}
                    {ytJobs.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {ytJobs.map((uj) => (
                          <div
                            key={uj.id}
                            className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                          >
                            <Youtube className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            <span className="font-semibold text-slate-800">{uj.channelName}</span>
                            {uj.status === 'uploading' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-sky-600 text-white rounded">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>アップロード中</span>
                              </span>
                            ) : uj.status === 'queued' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                <Clock className="w-3 h-3" />
                                <span>アップロード待ち</span>
                              </span>
                            ) : uj.status === 'done' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>
                                  {uj.publishAt
                                    ? `予約公開 (${formatDateTime(uj.publishAt)})`
                                    : uj.visibility === 'public'
                                      ? '公開済み'
                                      : uj.visibility === 'unlisted'
                                        ? '限定公開'
                                        : '非公開投稿'}
                                </span>
                              </span>
                            ) : uj.status === 'failed' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-red-50 text-red-700 border border-red-200 rounded">
                                <AlertCircle className="w-3 h-3" />
                                <span>YouTube失敗</span>
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 font-semibold bg-slate-100 text-slate-500 rounded">
                                取消
                              </span>
                            )}

                            {uj.bgmFilename && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded max-w-[160px] truncate">
                                <Music className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">
                                  {uj.edBgmFilename ? '本編:' : ''}
                                  {uj.bgmFilename.replace(/\.[^.]+$/, '')}
                                </span>
                              </span>
                            )}

                            {uj.edBgmFilename && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-purple-50 text-purple-800 border border-purple-200 rounded max-w-[160px] truncate">
                                <Music className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">
                                  ED:{uj.edBgmFilename.replace(/\.[^.]+$/, '')}
                                </span>
                              </span>
                            )}

                            {uj.thumbnailApplied && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded">
                                サムネ済
                              </span>
                            )}

                            {uj.youtubeUrl && (
                              <a
                                href={uj.youtubeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold text-red-700 hover:underline"
                              >
                                <span>YouTubeで開く</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}

                            {uj.status === 'failed' && uj.errorMessage && (
                              <span className="text-red-700 break-all">{uj.errorMessage}</span>
                            )}

                            {uj.status === 'queued' ? (
                              <button
                                type="button"
                                onClick={() => void onCancelYoutubeJob(uj.id)}
                                className="ml-auto text-red-700 hover:underline font-semibold cursor-pointer"
                              >
                                取消
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void onDeleteYoutubeJob(uj.id)}
                                title="YouTube履歴を削除"
                                className="ml-auto text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {/* TikTok Inbox upload statuses for this recording */}
                    {ttJobs.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {ttJobs.map((tj) => (
                          <div
                            key={tj.id}
                            className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                          >
                            <Music className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                            <span className="font-semibold text-slate-800">{tj.accountName}</span>
                            {tj.status === 'uploading' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-sky-600 text-white rounded">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>TikTok送信中</span>
                              </span>
                            ) : tj.status === 'queued' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                <Clock className="w-3 h-3" />
                                <span>TikTok送信待ち</span>
                              </span>
                            ) : tj.status === 'done' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>TikTok受信トレイへ送信済み（アプリで確認）</span>
                              </span>
                            ) : tj.status === 'failed' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 font-bold bg-red-50 text-red-700 border border-red-200 rounded">
                                <AlertCircle className="w-3 h-3" />
                                <span>TikTok失敗</span>
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 font-semibold bg-slate-100 text-slate-500 rounded">
                                取消
                              </span>
                            )}

                            {tj.bgmFilename && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded max-w-[150px] truncate">
                                <Music className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">
                                  {tj.bgmFilename.replace(/\.[^.]+$/, '')}
                                </span>
                              </span>
                            )}

                            {tj.status === 'failed' && tj.errorMessage && (
                              <span className="text-red-700 break-all">{tj.errorMessage}</span>
                            )}

                            {tj.status === 'queued' ? (
                              <button
                                type="button"
                                onClick={() => void onCancelTiktokJob(tj.id)}
                                className="ml-auto text-red-700 hover:underline font-semibold cursor-pointer"
                              >
                                取消
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void onDeleteTiktokJob(tj.id)}
                                title="TikTok履歴を削除"
                                className="ml-auto text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Elapsed Time + Video Duration + Actions */}
                  <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0">
                    <div className="flex items-center gap-4 text-xs tabular-nums">
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-slate-400">実時間</div>
                        <div className="text-sm font-bold text-slate-900 inline-flex items-center gap-1">
                          <Timer className="w-3.5 h-3.5 text-teal-700" />
                          <span>{formatDurationJapanese(job.elapsedSec)}</span>
                        </div>
                      </div>

                      {job.videoDurationSec !== null && (
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-400">動画尺</div>
                          <div className="text-sm font-semibold text-slate-700">
                            {formatDurationJapanese(job.videoDurationSec)}
                          </div>
                        </div>
                      )}

                      <div className="space-y-0.5">
                        <div className="text-[11px] text-slate-400">完了日時</div>
                        <div className="text-xs font-medium text-slate-600 whitespace-nowrap">
                          {formatDateTime(job.finishedAt || job.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="inline-flex flex-wrap items-center gap-1.5">
                      {isDone && job.outputFile && (
                        <>
                          <button
                            type="button"
                            onClick={() => setYoutubeModalJob(job)}
                            title="この録画ファイルを YouTube へアップロード"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Youtube className="w-3.5 h-3.5" />
                            <span>YouTube投稿</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTiktokModalJob(job)}
                            title="この録画ファイルを TikTok アプリ受信トレイ（下書き）へ送信"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Music className="w-3.5 h-3.5 text-cyan-400" />
                            <span>TikTok送信</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onRetryJob(job)}
                        title="同じ設定でもう一度録画予約する"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>再予約</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDocument(job.documentId)}
                        title="このシナリオをエディターで開く"
                        className="inline-flex items-center justify-center p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-teal-800 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteJob(job.id)}
                        title="この履歴を削除"
                        aria-label="この履歴を削除"
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 bg-white border border-slate-200 rounded-lg hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {youtubeModalJob && (
        <YoutubeUploadModal
          job={youtubeModalJob}
          channels={youtubeChannels}
          isYoutubeTableAvailable={isYoutubeTableAvailable}
          presets={youtubePresets}
          isPresetTableAvailable={isYoutubePresetTableAvailable}
          bgmTracks={bgmTracks}
          isBgmTableAvailable={isBgmTableAvailable}
          onRefreshBgmTracks={onRefresh}
          onSavePreset={onSaveYoutubePreset}
          onClose={() => setYoutubeModalJob(null)}
          onOpenYoutubeSettings={onOpenYoutubeSettings}
          onSubmit={onUploadToYoutube}
        />
      )}

      {tiktokModalJob && (
        <TiktokUploadModal
          job={tiktokModalJob}
          accounts={tiktokAccounts}
          isTiktokTableAvailable={isTiktokTableAvailable}
          bgmTracks={bgmTracks}
          isBgmTableAvailable={isBgmTableAvailable}
          onRefreshBgmTracks={onRefresh}
          onClose={() => setTiktokModalJob(null)}
          onOpenTiktokSettings={onOpenTiktokSettings}
          onSubmit={onUploadToTiktok}
        />
      )}
    </main>
  );
}
