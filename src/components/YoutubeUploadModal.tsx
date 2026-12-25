/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BgmTrack,
  DocumentEyecatch,
  EnqueueYoutubeUploadInput,
  RecordJob,
  SaveYoutubePresetInput,
  YoutubeChannel,
  YoutubePreset,
  YoutubeVisibility,
} from '../types';
import { draftRepository } from '../services/draftRepository';
import { parseYoutubeTags } from '../utils/youtubeTags';
import {
  Bookmark,
  CalendarClock,
  Check,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Music,
  RefreshCw,
  Save,
  Settings,
  Smartphone,
  Upload,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';

export const YOUTUBE_CATEGORY_OPTIONS: Array<{ id: string; label: string }> = [
  { id: '24', label: 'エンターテイメント (24)' },
  { id: '22', label: 'ブログ・人物 (22)' },
  { id: '1', label: '映画とアニメ (1)' },
  { id: '20', label: 'ゲーム (20)' },
  { id: '23', label: 'コメディ (23)' },
  { id: '10', label: '音楽 (10)' },
  { id: '27', label: '教育 (27)' },
];

interface YoutubeUploadModalProps {
  job: RecordJob;
  channels: YoutubeChannel[];
  isYoutubeTableAvailable: boolean;
  presets: YoutubePreset[];
  isPresetTableAvailable: boolean;
  bgmTracks: BgmTrack[];
  isBgmTableAvailable: boolean;
  onRefreshBgmTracks: () => void;
  onSavePreset: (input: SaveYoutubePresetInput) => Promise<YoutubePreset | null>;
  onClose: () => void;
  onOpenYoutubeSettings: () => void;
  onSubmit: (input: EnqueueYoutubeUploadInput) => Promise<boolean>;
}

function formatTrackDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getDefaultScheduleInput(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export default function YoutubeUploadModal({
  job,
  channels,
  isYoutubeTableAvailable,
  presets,
  isPresetTableAvailable,
  bgmTracks,
  isBgmTableAvailable,
  onRefreshBgmTracks,
  onSavePreset,
  onClose,
  onOpenYoutubeSettings,
  onSubmit,
}: YoutubeUploadModalProps) {
  const sortedChannels = useMemo(
    () => [...channels].sort((a, b) => a.sortOrder - b.sortOrder),
    [channels]
  );

  const sortedPresets = useMemo(
    () =>
      [...presets].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [presets]
  );

  const initialChannel = sortedChannels[0] || null;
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
      // record-doc.js は ED 終了後に TAIL_WAIT_MS (0.3s) 待機して終了する
      return Number(Math.max(0, job.videoDurationSec - job.duration - 0.3).toFixed(1));
    }
    return null;
  }, [isAllMode, job.videoDurationSec, job.duration]);

  const [selectedChannelId, setSelectedChannelId] = useState<string>(initialChannel?.id || '');
  const [title, setTitle] = useState<string>(job.title.slice(0, 100));
  const [description, setDescription] = useState<string>(() => {
    const base = initialChannel?.defaultDescription || '';
    if (isVertical && !base.toLowerCase().includes('#shorts')) {
      return base ? `${base}\n#Shorts` : '#Shorts';
    }
    return base;
  });
  const [tags, setTags] = useState<string>(() => {
    const base = initialChannel?.defaultTags || '';
    if (isVertical && !base.toLowerCase().includes('shorts')) {
      return base ? `${base}, Shorts` : 'Shorts';
    }
    return base;
  });
  const [categoryId, setCategoryId] = useState<string>(initialChannel?.defaultCategoryId || '24');
  const [visibility, setVisibility] = useState<YoutubeVisibility>(
    initialChannel?.defaultVisibility || 'private'
  );
  const [useScheduledPublish, setUseScheduledPublish] = useState<boolean>(false);
  const [publishAtInput, setPublishAtInput] = useState<string>(getDefaultScheduleInput);
  const [madeForKids, setMadeForKids] = useState<boolean>(
    initialChannel?.defaultMadeForKids || false
  );
  const [useEyecatchThumbnail, setUseEyecatchThumbnail] = useState<boolean>(true);
  const [selectedBgmFilename, setSelectedBgmFilename] = useState<string>('');
  const [bgmVolume, setBgmVolume] = useState<number>(50);
  const [selectedEdBgmFilename, setSelectedEdBgmFilename] = useState<string>('');
  const [edBgmVolume, setEdBgmVolume] = useState<number>(60);
  const [edStartSecInput, setEdStartSecInput] = useState<string>(() =>
    autoEdStartSec !== null ? String(autoEdStartSec) : ''
  );
  const [eyecatch, setEyecatch] = useState<DocumentEyecatch | null>(null);
  const [isLoadingEyecatch, setIsLoadingEyecatch] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Preset selection & quick-save state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [appliedPresetSummary, setAppliedPresetSummary] = useState<string | null>(null);
  const [isQuickSaveOpen, setIsQuickSaveOpen] = useState<boolean>(false);
  const [quickPresetName, setQuickPresetName] = useState<string>('');
  const [quickIncludeCatVis, setQuickIncludeCatVis] = useState<boolean>(true);
  const [quickIncludeBgm, setQuickIncludeBgm] = useState<boolean>(true);
  const [isSavingQuickPreset, setIsSavingQuickPreset] = useState<boolean>(false);
  const [quickSaveNotice, setQuickSaveNotice] = useState<string | null>(null);

  const parsedTagPreview = useMemo(() => parseYoutubeTags(tags), [tags]);
  const selectedPreset = useMemo(
    () => sortedPresets.find((p) => p.id === selectedPresetId) || null,
    [sortedPresets, selectedPresetId]
  );

  useEffect(() => {
    let active = true;
    setIsLoadingEyecatch(true);
    void draftRepository
      .getDocumentEyecatch(job.documentId)
      .then((res) => {
        if (!active) return;
        setEyecatch(res.eyecatch);
        setUseEyecatchThumbnail(Boolean(res.eyecatch));
      })
      .catch(() => {
        if (!active) return;
        setEyecatch(null);
      })
      .finally(() => {
        if (active) setIsLoadingEyecatch(false);
      });
    return () => {
      active = false;
    };
  }, [job.documentId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isSubmitting]);

  const handleSelectChannel = (nextId: string) => {
    setSelectedChannelId(nextId);
    setSelectedPresetId('');
    setAppliedPresetSummary(null);
    const ch = sortedChannels.find((c) => c.id === nextId);
    if (!ch) return;
    const desc = ch.defaultDescription || '';
    setDescription(
      isVertical && !desc.toLowerCase().includes('#shorts')
        ? desc
          ? `${desc}\n#Shorts`
          : '#Shorts'
        : desc
    );
    const t = ch.defaultTags || '';
    setTags(
      isVertical && !t.toLowerCase().includes('shorts') ? (t ? `${t}, Shorts` : 'Shorts') : t
    );
    setCategoryId(ch.defaultCategoryId || '24');
    setVisibility(ch.defaultVisibility);
    setMadeForKids(ch.defaultMadeForKids);
  };

  const handleSelectPreset = (nextPresetId: string) => {
    setSelectedPresetId(nextPresetId);
    setQuickSaveNotice(null);
    if (!nextPresetId) {
      setAppliedPresetSummary(null);
      return;
    }
    const preset = sortedPresets.find((p) => p.id === nextPresetId);
    if (!preset) {
      setAppliedPresetSummary(null);
      return;
    }

    const appliedFields: string[] = ['説明文', 'タグ'];
    setDescription(preset.description);
    setTags(preset.tags);

    if (preset.categoryId) {
      setCategoryId(preset.categoryId);
      appliedFields.push('カテゴリ');
    }
    if (preset.visibility) {
      setVisibility(preset.visibility);
      appliedFields.push('公開設定');
    }
    if (preset.bgmFilename && !isEndingOnly) {
      setSelectedBgmFilename(preset.bgmFilename);
      if (preset.bgmVolume !== null) {
        setBgmVolume(preset.bgmVolume);
      }
      appliedFields.push('本編BGM');
    }
    if (preset.edBgmFilename && (isEndingOnly || isAllMode)) {
      setSelectedEdBgmFilename(preset.edBgmFilename);
      if (preset.edBgmVolume !== null) {
        setEdBgmVolume(preset.edBgmVolume);
      }
      appliedFields.push('ED BGM');
    }

    setAppliedPresetSummary(`「${preset.name}」の ${appliedFields.join('・')} を適用しました`);
  };

  const handleOpenQuickSave = () => {
    setQuickSaveNotice(null);
    if (!isQuickSaveOpen) {
      setQuickPresetName(selectedPreset ? selectedPreset.name : '');
      setQuickIncludeCatVis(true);
      setQuickIncludeBgm(Boolean(selectedBgmFilename || selectedEdBgmFilename));
    }
    setIsQuickSaveOpen((prev) => !prev);
  };

  const handleQuickSavePreset = async (mode: 'new' | 'overwrite') => {
    const cleanName = quickPresetName.trim();
    if (!cleanName || isSavingQuickPreset) return;
    if (mode === 'overwrite' && !selectedPreset) return;

    setIsSavingQuickPreset(true);
    setQuickSaveNotice(null);
    try {
      const saved = await onSavePreset({
        id: mode === 'overwrite' && selectedPreset ? selectedPreset.id : null,
        name: cleanName,
        description,
        tags,
        categoryId: quickIncludeCatVis ? categoryId : null,
        visibility: quickIncludeCatVis ? visibility : null,
        bgmFilename: quickIncludeBgm && !isEndingOnly && selectedBgmFilename ? selectedBgmFilename : null,
        bgmVolume: quickIncludeBgm && !isEndingOnly && selectedBgmFilename ? bgmVolume : null,
        edBgmFilename:
          quickIncludeBgm && (isEndingOnly || isAllMode) && selectedEdBgmFilename
            ? selectedEdBgmFilename
            : null,
        edBgmVolume:
          quickIncludeBgm && (isEndingOnly || isAllMode) && selectedEdBgmFilename
            ? edBgmVolume
            : null,
        sortOrder:
          mode === 'overwrite' && selectedPreset
            ? selectedPreset.sortOrder
            : sortedPresets.length * 10,
      });
      if (saved) {
        setSelectedPresetId(saved.id);
        setIsQuickSaveOpen(false);
        setQuickSaveNotice(
          mode === 'overwrite'
            ? `プリセット「${saved.name}」を上書き更新しました`
            : `プリセット「${saved.name}」を保存しました`
        );
      }
    } finally {
      setIsSavingQuickPreset(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannelId || !job.outputFile || isSubmitting) return;
    const ch = sortedChannels.find((c) => c.id === selectedChannelId);
    if (!ch) return;

    let publishAtIso: string | null = null;
    if (useScheduledPublish && publishAtInput) {
      const d = new Date(publishAtInput);
      if (!Number.isNaN(d.getTime())) {
        publishAtIso = d.toISOString();
      }
    }

    const parsedEdStart =
      isAllMode && edStartSecInput.trim() !== '' && Number.isFinite(Number(edStartSecInput))
        ? Math.max(0, Number(edStartSecInput))
        : null;

    setIsSubmitting(true);
    try {
      const ok = await onSubmit({
        recordJobId: job.id,
        documentId: job.documentId,
        youtubeChannelId: ch.id,
        channelName: ch.name,
        videoFilename: job.outputFile,
        videoFormat: job.format,
        videoMode: job.mode,
        title: title.trim().slice(0, 100) || job.title.slice(0, 100),
        description,
        tags,
        categoryId,
        visibility: publishAtIso ? 'private' : visibility,
        publishAt: publishAtIso,
        madeForKids,
        useEyecatchThumbnail: Boolean(eyecatch && useEyecatchThumbnail),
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
        aria-labelledby="yt-upload-modal-title"
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <Youtube className="w-5 h-5 text-red-600 shrink-0" />
            <h2
              id="yt-upload-modal-title"
              className="text-base font-bold text-slate-900 truncate"
            >
              YouTube へ動画をアップロード
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="閉じる"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Recording summary */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold bg-white border border-slate-200 rounded text-slate-700">
                {isVertical ? (
                  <Smartphone className="w-3 h-3" />
                ) : (
                  <Monitor className="w-3 h-3" />
                )}
                <span>{isVertical ? 'スマホ縦 (Shorts)' : 'PC横 (16:9)'}</span>
              </span>
              <span className="px-2 py-0.5 font-semibold bg-white border border-slate-200 rounded text-slate-700">
                {job.resolution === '4k' ? '4K' : '1080p'} / {job.fps}fps
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-600 truncate" title={job.outputFile || ''}>
              ファイル: {job.outputFile}
            </p>
          </div>

          {!isYoutubeTableAvailable ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
              <p className="font-bold">YouTube 連携テーブルが未作成です</p>
              <p>
                PostgreSQL に <code className="font-mono bg-amber-100 px-1 rounded">youtube_publishing.sql</code>{' '}
                を適用すると録画キューからの自動アップロードが利用できます。
              </p>
            </div>
          ) : sortedChannels.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5">
              <p className="font-bold">まだ YouTube チャンネルが登録されていません</p>
              <p>
                「ヘッダ・ブログ &gt; YouTube連携」タブで OAuth 認証情報を暗号化登録してからアップロードしてください。
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenYoutubeSettings();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>YouTube連携を設定する</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="yt-channel" className="text-xs font-semibold text-slate-700">
                    投稿先チャンネル
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenYoutubeSettings();
                    }}
                    className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    チャンネル管理
                  </button>
                </div>
                <select
                  id="yt-channel"
                  required
                  value={selectedChannelId}
                  onChange={(e) => handleSelectChannel(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                >
                  {sortedChannels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* YouTube Upload Preset Selector + Quick Save */}
              <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="yt-preset-select"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-950"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-teal-700" />
                    <span>投稿プリセット（説明文・タグ・BGM を一括適用）</span>
                  </label>
                  <div className="flex items-center gap-2.5">
                    {isPresetTableAvailable && (
                      <button
                        type="button"
                        onClick={handleOpenQuickSave}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-900 bg-white border border-teal-300 hover:bg-teal-100 rounded-md transition-colors cursor-pointer"
                      >
                        <Save className="w-3 h-3" />
                        <span>今の入力をプリセット保存</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenYoutubeSettings();
                      }}
                      className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                    >
                      管理
                    </button>
                  </div>
                </div>

                {!isPresetTableAvailable ? (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    PostgreSQL に <code className="font-mono">youtube_presets.sql</code>{' '}
                    を適用すると投稿プリセット機能が利用できます。
                  </p>
                ) : (
                  <>
                    <select
                      id="yt-preset-select"
                      value={selectedPresetId}
                      onChange={(e) => handleSelectPreset(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm font-medium bg-white border border-teal-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="">
                        {sortedPresets.length > 0
                          ? 'プリセットを選択して流し込む...'
                          : '登録済みプリセットなし（「今の入力をプリセット保存」で作成できます）'}
                      </option>
                      {sortedPresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                          {preset.bgmFilename ? ' ♪BGM付' : ''}
                        </option>
                      ))}
                    </select>

                    {appliedPresetSummary && (
                      <p className="text-[11px] font-medium text-teal-900 inline-flex items-center gap-1">
                        <Check className="w-3 h-3 text-teal-700 shrink-0" />
                        <span>{appliedPresetSummary}</span>
                      </p>
                    )}

                    {quickSaveNotice && (
                      <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1 inline-flex items-center gap-1">
                        <Check className="w-3 h-3 text-emerald-700 shrink-0" />
                        <span>{quickSaveNotice}</span>
                      </p>
                    )}

                    {isQuickSaveOpen && (
                      <div className="p-3 rounded-lg bg-white border border-teal-300 space-y-2.5 shadow-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            現在の入力をプリセットとして保存
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsQuickSaveOpen(false)}
                            aria-label="プリセット保存パネルを閉じる"
                            className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="yt-quick-preset-name"
                            className="block text-[11px] font-semibold text-slate-700"
                          >
                            プリセット名
                          </label>
                          <input
                            id="yt-quick-preset-name"
                            type="text"
                            value={quickPresetName}
                            onChange={(e) => setQuickPresetName(e.target.value)}
                            placeholder="例: 日常ガチャ（ショート）"
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:border-teal-700"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
                          <span className="text-slate-500">含める項目: 説明文・タグ</span>
                          <label className="inline-flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={quickIncludeCatVis}
                              onChange={(e) => setQuickIncludeCatVis(e.target.checked)}
                              className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                            />
                            <span>カテゴリ・公開設定</span>
                          </label>
                          {(selectedBgmFilename || selectedEdBgmFilename) && (
                            <label className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={quickIncludeBgm}
                                onChange={(e) => setQuickIncludeBgm(e.target.checked)}
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                              />
                              <span>選択中のBGM・音量</span>
                            </label>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                          {selectedPreset && (
                            <button
                              type="button"
                              disabled={!quickPresetName.trim() || isSavingQuickPreset}
                              onClick={() => void handleQuickSavePreset('overwrite')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-teal-900 bg-teal-50 border border-teal-300 hover:bg-teal-100 disabled:opacity-50 rounded-md cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              <span>「{selectedPreset.name}」を上書き</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!quickPresetName.trim() || isSavingQuickPreset}
                            onClick={() => void handleQuickSavePreset('new')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer"
                          >
                            {isSavingQuickPreset ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            <span>新規プリセットとして保存</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="yt-title" className="text-xs font-semibold text-slate-700">
                    動画タイトル
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {title.length} / 100
                  </span>
                </div>
                <input
                  id="yt-title"
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="yt-desc" className="block text-xs font-semibold text-slate-700">
                  説明文
                </label>
                <textarea
                  id="yt-desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="動画の説明文・関連リンク・#Shorts など"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="yt-tags" className="block text-xs font-semibold text-slate-700">
                    タグ（カンマ区切り / <code className="font-mono text-[11px]">#タグ</code> スペース区切り対応）
                  </label>
                  <input
                    id="yt-tags"
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="例: #Shorts #日常ガチャ #ビジュノベ"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                  {parsedTagPreview.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[10px] text-slate-400">
                        送信タグ ({parsedTagPreview.length}):
                      </span>
                      {parsedTagPreview.map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label htmlFor="yt-category" className="block text-xs font-semibold text-slate-700">
                    カテゴリ
                  </label>
                  <select
                    id="yt-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                  >
                    {YOUTUBE_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="yt-visibility" className="block text-xs font-semibold text-slate-700">
                    公開設定
                  </label>
                  <select
                    id="yt-visibility"
                    disabled={useScheduledPublish}
                    value={useScheduledPublish ? 'private' : visibility}
                    onChange={(e) => setVisibility(e.target.value as YoutubeVisibility)}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-teal-700 cursor-pointer"
                  >
                    <option value="private">非公開（安全）</option>
                    <option value="unlisted">限定公開</option>
                    <option value="public">公開</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useScheduledPublish}
                      onChange={(e) => setUseScheduledPublish(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                    />
                    <CalendarClock className="w-3.5 h-3.5 text-teal-700" />
                    <span>YouTube 予約公開を指定</span>
                  </label>
                  {useScheduledPublish ? (
                    <input
                      type="datetime-local"
                      required
                      value={publishAtInput}
                      onChange={(e) => setPublishAtInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  ) : (
                    <p className="text-[11px] text-slate-400 pt-1">
                      即時アップロードして選択中の公開設定にします
                    </p>
                  )}
                </div>
              </div>

              {/* BGM Selection (Main loop + ED one-shot, 2s fade-out each) */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Music className="w-3.5 h-3.5 text-teal-700" />
                    <span>
                      BGM（NAS `adv-bgm` から無劣化合成 · 各曲終わり2秒フェードアウト）
                    </span>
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

                {!isBgmTableAvailable ? (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    PostgreSQL に <code className="font-mono">youtube_bgm.sql</code> を適用すると BGM 合成が利用できます。
                  </p>
                ) : bgmTracks.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    曲が見つかりません。NAS の <code className="font-mono bg-slate-200/70 px-1 rounded">adv-bgm</code> フォルダに MP3 / WAV / M4A を置くと自動でここに並びます（最大1分ほどで反映）。
                  </p>
                ) : (
                  <div className="space-y-3">
                    {/* 本編 BGM（ループ再生）: cinema / all で表示 */}
                    {!isEndingOnly && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="yt-bgm-select"
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          {isAllMode
                            ? '本編 BGM（ループ再生 · ED開始に合わせて2秒フェードアウト）'
                            : '本編 BGM（ループ再生 · 終了2秒フェードアウト）'}
                        </label>
                        <select
                          id="yt-bgm-select"
                          value={selectedBgmFilename}
                          onChange={(e) => setSelectedBgmFilename(e.target.value)}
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

                        {selectedBgmFilename && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Volume2 className="w-3.5 h-3.5 text-teal-700" />
                                <span>本編 BGM 音量</span>
                              </span>
                              <span className="font-mono font-bold text-slate-800 tabular-nums">
                                {bgmVolume}%
                              </span>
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

                    {/* ED BGM（一発再生）: ending / all で表示 */}
                    {(isEndingOnly || isAllMode) && (
                      <div
                        className={`space-y-1.5 ${
                          isAllMode ? 'pt-2.5 border-t border-slate-200' : ''
                        }`}
                      >
                        <label
                          htmlFor="yt-ed-bgm-select"
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          ED BGM（一発再生・ループなし · 曲の終わり2秒フェードアウト）
                        </label>
                        <select
                          id="yt-ed-bgm-select"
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
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Volume2 className="w-3.5 h-3.5 text-indigo-700" />
                                <span>ED BGM 音量</span>
                              </span>
                              <span className="font-mono font-bold text-slate-800 tabular-nums">
                                {edBgmVolume}%
                              </span>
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
                            <label htmlFor="yt-ed-start" className="font-semibold whitespace-nowrap">
                              ED 開始時刻（秒）:
                            </label>
                            <input
                              id="yt-ed-start"
                              type="number"
                              min={0}
                              step={0.1}
                              value={edStartSecInput}
                              onChange={(e) => setEdStartSecInput(e.target.value)}
                              className="w-24 px-2 py-1 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-md text-slate-900 tabular-nums"
                            />
                            <span className="text-[10px] text-slate-500">
                              {autoEdStartSec !== null
                                ? `自動計算: ${autoEdStartSec}秒（ED ${job.duration}秒分を逆算・Endカード2秒間で本編FO）`
                                : `空欄時は動画末尾から ${job.duration}秒前を自動使用`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Thumbnail (Scenario Eyecatch) */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <ImageIcon className="w-3.5 h-3.5 text-teal-700" />
                  <span>カスタムサムネイル（シナリオのアイキャッチ画像）</span>
                </div>
                {isLoadingEyecatch ? (
                  <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>確認中...</span>
                  </p>
                ) : eyecatch ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={eyecatch.imageData}
                      alt={job.title}
                      className="w-24 h-14 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                    />
                    <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useEyecatchThumbnail}
                        onChange={(e) => setUseEyecatchThumbnail(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                      <span>
                        この画像をサムネイルに設定する
                        <span className="block text-[10px] text-slate-500">
                          ※チャンネル側で電話番号認証が未完了の場合は動画のみアップロードされます
                        </span>
                      </span>
                    </label>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    このシナリオにはアイキャッチ画像が未登録です（シナリオ一覧の詳細モーダルから登録すると自動適用されます）。
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={madeForKids}
                  onChange={(e) => setMadeForKids(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>子ども向け動画として設定する（通常はオフ）</span>
              </label>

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
                  disabled={isSubmitting || !selectedChannelId}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'キュー投入中...'
                      : useScheduledPublish
                        ? '予約公開でアップロード'
                        : 'YouTube へアップロード'}
                  </span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
