/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AssetSyncState,
  BgmTrack,
  BlogTarget,
  BlogVisibility,
  EditorDraft,
  EnqueueTiktokUploadInput,
  EnqueueYoutubeUploadInput,
  PlayerPlaybackMode,
  PublishJob,
  RecordFormat,
  RecordJob,
  RecordQueueOptions,
  SaveBlogTargetInput,
  SaveTiktokAccountInput,
  SaveYoutubeChannelInput,
  SaveYoutubePresetInput,
  SaveStatus,
  ScenarioConfig,
  ScriptTemplate,
  ScriptTemplateKind,
  TiktokAccount,
  TiktokUploadJob,
  YoutubeChannel,
  YoutubePreset,
  YoutubeUploadJob,
} from './types';
import {
  getPlayerTargetConfig,
  getStoredPlayerTargetId,
  PlayerTargetId,
  setStoredPlayerTargetId,
  syncScenariosFromGitHub,
} from './services/githubScenarioSync';
import { resolvePublishJobLink } from './utils/blogLinks';
import {
  buildStarterScript,
  clearStoredAccessKey,
  detectAssetIdFromContent,
  draftRepository,
  getStoredAccessKey,
  setStoredAccessKey,
  UnauthorizedError,
} from './services/draftRepository';
import AccessKeyScreen from './components/AccessKeyScreen';
import AssetPicker from './components/AssetPicker';
import ScenarioListView from './components/ScenarioListView';
import ScriptEditorWorkspace, { PreviewOverride } from './components/ScriptEditorWorkspace';
import RecordQueueView, { formatDurationJapanese } from './components/RecordQueueView';
import TemplateManagerView, { TemplateManagerTab } from './components/TemplateManagerView';
import ProductionPreviewModal from './components/ProductionPreviewModal';
import ShareLinkModal from './components/ShareLinkModal';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  FileText,
  Film,
  KeyRound,
  Layers,
  Link2,
  ListVideo,
  Loader2,
  PenLine,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';

type AppView = 'picker' | 'list' | 'editor' | 'queue' | 'templates';

interface PendingSavePayload {
  id: string;
  title: string;
  content: string;
  assetId: string;
}

interface PreviewSession {
  draftId: string;
  playbackMode: PlayerPlaybackMode;
  endingDurationSec?: number;
  endingTempo?: number;
  avantDurationSec?: number;
  contentOverride?: string;
  previewLabel?: string;
}

interface RecordNotice {
  id: string;
  draftId: string;
  title: string;
  status: 'done' | 'failed';
  recordFile: string | null;
  recordError: string | null;
  qualitySummary?: string;
  kind?: 'record' | 'publish' | 'youtube' | 'tiktok';
  publishedUrl?: string | null;
  publishedLinkLabel?: string;
}

const AUTO_SAVE_DELAY_MS = 1000;
const RECORD_STATUS_POLL_INTERVAL_MS = 10000;
const DEFAULT_DOCUMENT_TITLE = 'ADV シナリオエディター';

export default function App() {
  const [playerTargetId, setPlayerTargetId] = useState<PlayerTargetId>(() =>
    getStoredPlayerTargetId()
  );
  const playerTargetIdRef = useRef<PlayerTargetId>(playerTargetId);
  playerTargetIdRef.current = playerTargetId;

  const playerTarget = useMemo(
    () => getPlayerTargetConfig(playerTargetId),
    [playerTargetId]
  );

  const [scenarios, setScenarios] = useState<Record<string, ScenarioConfig>>({});
  const scenariosRef = useRef(scenarios);
  scenariosRef.current = scenarios;

  const [syncState, setSyncState] = useState<AssetSyncState>(() => ({
    status: 'syncing',
    source: 'none',
    syncedAt: null,
    errorMessage: null,
    scenarioCount: 0,
  }));

  // Authentication state (never hardcoded; stored in localStorage under `editor_access_key`)
  const [hasAccessKey, setHasAccessKey] = useState<boolean>(() => Boolean(getStoredAccessKey()));
  const [showKeyModal, setShowKeyModal] = useState<boolean>(false);
  const [canDismissKeyModal, setCanDismissKeyModal] = useState<boolean>(false);
  const [authReasonMessage, setAuthReasonMessage] = useState<string | null>(null);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [isVerifyingKey, setIsVerifyingKey] = useState<boolean>(false);

  // Documents & editor state
  const [drafts, setDrafts] = useState<EditorDraft[]>([]);
  const [isLoadingDrafts, setIsLoadingDrafts] = useState<boolean>(false);
  const [isCreatingDraft, setIsCreatingDraft] = useState<boolean>(false);
  const [draftsError, setDraftsError] = useState<string | null>(null);
  const [queueingRecordFormats, setQueueingRecordFormats] = useState<
    Record<string, RecordFormat>
  >({});
  const [recordQueueError, setRecordQueueError] = useState<string | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [view, setView] = useState<AppView>('list');
  const [previewSession, setPreviewSession] = useState<PreviewSession | null>(null);
  const [shareLinkModal, setShareLinkModal] = useState<{
    isOpen: boolean;
    initialUrl?: string;
  }>({ isOpen: false });
  const [isNavMenuOpen, setIsNavMenuOpen] = useState<boolean>(false);

  // Auto-save state
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [recordNotices, setRecordNotices] = useState<RecordNotice[]>([]);
  const [recordJobs, setRecordJobs] = useState<RecordJob[]>([]);
  const [recordJobsAvailable, setRecordJobsAvailable] = useState<boolean>(false);
  const [isLoadingRecordJobs, setIsLoadingRecordJobs] = useState<boolean>(false);
  const [recordJobsError, setRecordJobsError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<ScriptTemplate[]>([]);
  const [templatesAvailable, setTemplatesAvailable] = useState<boolean>(false);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState<boolean>(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templateInitialTab, setTemplateInitialTab] = useState<TemplateManagerTab>('header');
  const [blogTargets, setBlogTargets] = useState<BlogTarget[]>([]);
  const [blogTargetsAvailable, setBlogTargetsAvailable] = useState<boolean>(false);
  const [publishJobs, setPublishJobs] = useState<PublishJob[]>([]);
  const [publishJobsAvailable, setPublishJobsAvailable] = useState<boolean>(false);
  const [youtubeChannels, setYoutubeChannels] = useState<YoutubeChannel[]>([]);
  const [youtubeChannelsAvailable, setYoutubeChannelsAvailable] = useState<boolean>(false);
  const [youtubePresets, setYoutubePresets] = useState<YoutubePreset[]>([]);
  const [youtubePresetsAvailable, setYoutubePresetsAvailable] = useState<boolean>(false);
  const [youtubeUploadJobs, setYoutubeUploadJobs] = useState<YoutubeUploadJob[]>([]);
  const [youtubeJobsAvailable, setYoutubeJobsAvailable] = useState<boolean>(false);
  const [tiktokAccounts, setTiktokAccounts] = useState<TiktokAccount[]>([]);
  const [tiktokAccountsAvailable, setTiktokAccountsAvailable] = useState<boolean>(false);
  const [tiktokUploadJobs, setTiktokUploadJobs] = useState<TiktokUploadJob[]>([]);
  const [tiktokJobsAvailable, setTiktokJobsAvailable] = useState<boolean>(false);
  const [bgmTracks, setBgmTracks] = useState<BgmTrack[]>([]);
  const [bgmTracksAvailable, setBgmTracksAvailable] = useState<boolean>(false);
  const [blogError, setBlogError] = useState<string | null>(null);
  const [isPollingRecordStatus, setIsPollingRecordStatus] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const syncRequestIdRef = useRef<number>(0);
  const syncNoticeTimerRef = useRef<number | null>(null);

  const debounceTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PendingSavePayload | null>(null);
  const draftsRef = useRef<EditorDraft[]>(drafts);
  draftsRef.current = drafts;
  const recordJobsRef = useRef<RecordJob[]>(recordJobs);
  recordJobsRef.current = recordJobs;
  const publishJobsRef = useRef<PublishJob[]>(publishJobs);
  publishJobsRef.current = publishJobs;
  const youtubeUploadJobsRef = useRef<YoutubeUploadJob[]>(youtubeUploadJobs);
  youtubeUploadJobsRef.current = youtubeUploadJobs;
  const tiktokUploadJobsRef = useRef<TiktokUploadJob[]>(tiktokUploadJobs);
  tiktokUploadJobsRef.current = tiktokUploadJobs;

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) ?? null,
    [drafts, activeDraftId]
  );

  const activeRecordJobs = useMemo(
    () => recordJobs.filter((j) => j.status === 'queued' || j.status === 'recording'),
    [recordJobs]
  );

  const activeImmediatePublishJobs = useMemo(
    () =>
      publishJobs.filter((j) => {
        if (j.status === 'publishing') return true;
        if (j.status !== 'queued') return false;
        if (!j.scheduledAt) return true;
        const schedMs = new Date(j.scheduledAt).getTime();
        return Number.isFinite(schedMs) && schedMs <= Date.now() + 2 * 60 * 1000;
      }),
    [publishJobs]
  );

  const activeYoutubeUploadJobs = useMemo(
    () => youtubeUploadJobs.filter((j) => j.status === 'queued' || j.status === 'uploading'),
    [youtubeUploadJobs]
  );

  const activeTiktokUploadJobs = useMemo(
    () => tiktokUploadJobs.filter((j) => j.status === 'queued' || j.status === 'uploading'),
    [tiktokUploadJobs]
  );

  const activeRecordingDrafts = useMemo(
    () => drafts.filter((d) => d.recordStatus === 'queued' || d.recordStatus === 'recording'),
    [drafts]
  );

  const activeRecordingIdsKey = useMemo(
    () =>
      activeRecordingDrafts
        .map((d) => d.id)
        .sort()
        .join(','),
    [activeRecordingDrafts]
  );

  const recordingCount = useMemo(() => {
    if (recordJobsAvailable && activeRecordJobs.length > 0) {
      return activeRecordJobs.filter((j) => j.status === 'recording').length;
    }
    return activeRecordingDrafts.filter((d) => d.recordStatus === 'recording').length;
  }, [recordJobsAvailable, activeRecordJobs, activeRecordingDrafts]);

  const queuedCount = useMemo(() => {
    if (recordJobsAvailable && activeRecordJobs.length > 0) {
      return activeRecordJobs.filter((j) => j.status === 'queued').length;
    }
    return activeRecordingDrafts.filter((d) => d.recordStatus === 'queued').length;
  }, [recordJobsAvailable, activeRecordJobs, activeRecordingDrafts]);

  const activeMonitorItems = useMemo(() => {
    if (recordJobsAvailable && activeRecordJobs.length > 0) {
      return activeRecordJobs.map((j) => ({ id: j.id, title: j.title }));
    }
    return activeRecordingDrafts.map((d) => ({ id: d.id, title: d.title }));
  }, [recordJobsAvailable, activeRecordJobs, activeRecordingDrafts]);

  const hasActiveRecordings = activeRecordJobs.length > 0 || activeRecordingDrafts.length > 0;

  const previewDraft = useMemo(
    () => (previewSession ? drafts.find((d) => d.id === previewSession.draftId) ?? null : null),
    [drafts, previewSession]
  );

  const triggerUnauthorizedPrompt = useCallback((message: string) => {
    clearStoredAccessKey();
    setAuthReasonMessage(message);
    setAuthErrorMessage(null);
    setCanDismissKeyModal(false);
    setShowKeyModal(true);
  }, []);

  const handleRequestDesktopNotification = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
    } catch {
      // Ignore permission prompt errors
    }
  }, []);

  const loadTemplates = useCallback(
    async (accessKeyOverride?: string) => {
      setIsLoadingTemplates(true);
      setTemplatesError(null);
      try {
        const result = await draftRepository.listTemplates(accessKeyOverride);
        setTemplatesAvailable(result.available);
        setTemplates(result.available ? result.templates : []);
        return result;
      } catch (err: unknown) {
        if (err instanceof UnauthorizedError) {
          if (accessKeyOverride) throw err;
          triggerUnauthorizedPrompt(err.message);
          return null;
        }
        const msg =
          err instanceof Error ? err.message : 'ヘッダ・フッタの取得に失敗しました。';
        setTemplatesError(msg);
        return null;
      } finally {
        setIsLoadingTemplates(false);
      }
    },
    [triggerUnauthorizedPrompt]
  );

  const loadBlogData = useCallback(
    async (options?: { accessKeyOverride?: string; detectCompletions?: boolean }) => {
      setBlogError(null);
      try {
        const [
          targetsRes,
          jobsRes,
          ytChRes,
          ytPresetsRes,
          ytJobsRes,
          ttAccRes,
          ttJobsRes,
          bgmRes,
        ] = await Promise.all([
          draftRepository.listBlogTargets(options?.accessKeyOverride),
          draftRepository.listPublishJobs(100, options?.accessKeyOverride),
          draftRepository.listYoutubeChannels(options?.accessKeyOverride),
          draftRepository.listYoutubePresets(options?.accessKeyOverride),
          draftRepository.listYoutubeUploadJobs(100, options?.accessKeyOverride),
          draftRepository.listTiktokAccounts(options?.accessKeyOverride),
          draftRepository.listTiktokUploadJobs(100, options?.accessKeyOverride),
          draftRepository.listBgmTracks(options?.accessKeyOverride),
        ]);
        setBlogTargetsAvailable(targetsRes.available);
        setBlogTargets(targetsRes.available ? targetsRes.targets : []);
        setPublishJobsAvailable(jobsRes.available);
        setYoutubeChannelsAvailable(ytChRes.available);
        setYoutubeChannels(ytChRes.available ? ytChRes.channels : []);
        setYoutubePresetsAvailable(ytPresetsRes.available);
        setYoutubePresets(ytPresetsRes.available ? ytPresetsRes.presets : []);
        setYoutubeJobsAvailable(ytJobsRes.available);
        setTiktokAccountsAvailable(ttAccRes.available);
        setTiktokAccounts(ttAccRes.available ? ttAccRes.accounts : []);
        setTiktokJobsAvailable(ttJobsRes.available);
        setBgmTracksAvailable(bgmRes.available);
        setBgmTracks(bgmRes.available ? bgmRes.tracks : []);

        const newlyFinished: RecordNotice[] = [];

        if (jobsRes.available && options?.detectCompletions && publishJobsRef.current.length > 0) {
          const targetById = new Map<string, BlogTarget>(
            (targetsRes.available ? targetsRes.targets : []).map((t) => [t.id, t] as const)
          );
          const prevById = new Map<string, PublishJob>(
            publishJobsRef.current.map((j) => [j.id, j] as const)
          );
          for (const nextJob of jobsRes.jobs) {
            const prevJob = prevById.get(nextJob.id);
            if (!prevJob) continue;
            const wasActive = prevJob.status === 'queued' || prevJob.status === 'publishing';
            if (wasActive && (nextJob.status === 'done' || nextJob.status === 'failed')) {
              const visLabel = nextJob.visibility === 'publish' ? '公開' : '下書き';
              const resolvedLink = resolvePublishJobLink(
                nextJob,
                targetById.get(nextJob.blogTargetId)
              );
              newlyFinished.push({
                id: `pub-${nextJob.id}-${nextJob.finishedAt || Date.now()}`,
                draftId: nextJob.documentId,
                title: nextJob.title,
                status: nextJob.status,
                recordFile: null,
                recordError: nextJob.errorMessage,
                qualitySummary: `${nextJob.blogName}（${visLabel}）`,
                kind: 'publish',
                publishedUrl: resolvedLink?.url ?? nextJob.publishedUrl,
                publishedLinkLabel: resolvedLink?.label ?? '記事を開く',
              });
            }
          }
        }

        if (
          ytJobsRes.available &&
          options?.detectCompletions &&
          youtubeUploadJobsRef.current.length > 0
        ) {
          const prevYtById = new Map<string, YoutubeUploadJob>(
            youtubeUploadJobsRef.current.map((j) => [j.id, j] as const)
          );
          for (const nextJob of ytJobsRes.jobs) {
            const prevJob = prevYtById.get(nextJob.id);
            if (!prevJob) continue;
            const wasActive = prevJob.status === 'queued' || prevJob.status === 'uploading';
            if (wasActive && (nextJob.status === 'done' || nextJob.status === 'failed')) {
              const visLabel = nextJob.publishAt
                ? '予約公開'
                : nextJob.visibility === 'public'
                  ? '公開'
                  : nextJob.visibility === 'unlisted'
                    ? '限定公開'
                    : '非公開';
              newlyFinished.push({
                id: `yt-${nextJob.id}-${nextJob.finishedAt || Date.now()}`,
                draftId: nextJob.documentId,
                title: nextJob.title,
                status: nextJob.status,
                recordFile: null,
                recordError: nextJob.errorMessage,
                qualitySummary: `${nextJob.channelName}（${visLabel}${nextJob.thumbnailApplied ? '・サムネ済' : ''}）`,
                kind: 'youtube',
                publishedUrl: nextJob.youtubeUrl,
                publishedLinkLabel: 'YouTubeで開く',
              });
            }
          }
        }

        if (
          ttJobsRes.available &&
          options?.detectCompletions &&
          tiktokUploadJobsRef.current.length > 0
        ) {
          const prevTtById = new Map<string, TiktokUploadJob>(
            tiktokUploadJobsRef.current.map((j) => [j.id, j] as const)
          );
          for (const nextJob of ttJobsRes.jobs) {
            const prevJob = prevTtById.get(nextJob.id);
            if (!prevJob) continue;
            const wasActive = prevJob.status === 'queued' || prevJob.status === 'uploading';
            if (wasActive && (nextJob.status === 'done' || nextJob.status === 'failed')) {
              newlyFinished.push({
                id: `tt-${nextJob.id}-${nextJob.finishedAt || Date.now()}`,
                draftId: nextJob.documentId,
                title: nextJob.title,
                status: nextJob.status,
                recordFile: null,
                recordError: nextJob.errorMessage,
                qualitySummary: `${nextJob.accountName}（アプリ受信トレイを確認）`,
                kind: 'tiktok',
                publishedUrl: null,
              });
            }
          }
        }

        if (newlyFinished.length > 0) {
          setRecordNotices((prev) => [...newlyFinished, ...prev].slice(0, 6));
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            for (const notice of newlyFinished) {
              try {
                const prefix =
                  notice.kind === 'tiktok'
                    ? 'TikTok 下書き送信'
                    : notice.kind === 'youtube'
                      ? 'YouTubeアップロード'
                      : 'ブログ投稿';
                const titleText =
                  notice.status === 'done'
                    ? `${prefix}完了: ${notice.title}`
                    : `${prefix}失敗: ${notice.title}`;
                const bodyText =
                  notice.status === 'done'
                    ? [notice.qualitySummary, notice.publishedUrl]
                        .filter(Boolean)
                        .join('\n') || '送信が完了しました。'
                    : notice.recordError || '送信中にエラーが発生しました。';
                new Notification(titleText, { body: bodyText });
              } catch {
                // Ignore notification errors
              }
            }
          }
        }

        setPublishJobs(jobsRes.available ? jobsRes.jobs : []);
        setYoutubeUploadJobs(ytJobsRes.available ? ytJobsRes.jobs : []);
        setTiktokUploadJobs(ttJobsRes.available ? ttJobsRes.jobs : []);
      } catch (err: unknown) {
        if (err instanceof UnauthorizedError) {
          if (options?.accessKeyOverride) throw err;
          triggerUnauthorizedPrompt(err.message);
          return;
        }
        setBlogError(
          err instanceof Error ? err.message : 'ブログ連携データの取得に失敗しました。'
        );
      }
    },
    [triggerUnauthorizedPrompt]
  );

  const loadRecordJobs = useCallback(
    async (options?: { accessKeyOverride?: string; detectCompletions?: boolean }) => {
      setIsLoadingRecordJobs(true);
      setRecordJobsError(null);
      try {
        const result = await draftRepository.listRecordJobs(100, options?.accessKeyOverride);
        setRecordJobsAvailable(result.available);
        if (!result.available) {
          setRecordJobs([]);
          return result;
        }

        if (options?.detectCompletions && recordJobsRef.current.length > 0) {
          const prevById = new Map<string, RecordJob>(
            recordJobsRef.current.map((j) => [j.id, j] as const)
          );
          const newlyFinished: RecordNotice[] = [];
          for (const nextJob of result.jobs) {
            const prevJob = prevById.get(nextJob.id);
            if (!prevJob) continue;
            const wasActive = prevJob.status === 'queued' || prevJob.status === 'recording';
            if (wasActive && (nextJob.status === 'done' || nextJob.status === 'failed')) {
              const resLabel = nextJob.resolution === '4k' ? '4K' : '1080p';
              const elapsedLabel =
                nextJob.elapsedSec !== null
                  ? ` · 実時間 ${formatDurationJapanese(nextJob.elapsedSec)}`
                  : '';
              newlyFinished.push({
                id: `job-${nextJob.id}-${nextJob.finishedAt || Date.now()}`,
                draftId: nextJob.documentId,
                title: nextJob.title,
                status: nextJob.status,
                recordFile: nextJob.outputFile,
                recordError: nextJob.errorMessage,
                qualitySummary: `${resLabel} / ${nextJob.fps}fps${elapsedLabel}`,
              });
            }
          }

          if (newlyFinished.length > 0) {
            setRecordNotices((prev) => [...newlyFinished, ...prev].slice(0, 6));
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              for (const notice of newlyFinished) {
                try {
                  const titleText =
                    notice.status === 'done'
                      ? `録画完了: ${notice.title}`
                      : `録画失敗: ${notice.title}`;
                  const bodyText =
                    notice.status === 'done'
                      ? [notice.qualitySummary, notice.recordFile]
                          .filter(Boolean)
                          .join('\n') || 'MP4 の書き出しが完了しました。'
                      : notice.recordError || '録画中にエラーが発生しました。';
                  new Notification(titleText, { body: bodyText });
                } catch {
                  // Ignore notification errors
                }
              }
            }
          }
        }

        setRecordJobs(result.jobs);
        return result;
      } catch (err: unknown) {
        if (err instanceof UnauthorizedError) {
          if (options?.accessKeyOverride) throw err;
          triggerUnauthorizedPrompt(err.message);
          return null;
        }
        const msg =
          err instanceof Error ? err.message : '録画キューの取得に失敗しました。';
        setRecordJobsError(msg);
        return null;
      } finally {
        setIsLoadingRecordJobs(false);
      }
    },
    [triggerUnauthorizedPrompt]
  );

  const pollActiveRecordingStatuses = useCallback(async () => {
    const ids = activeRecordingIdsKey ? activeRecordingIdsKey.split(',') : [];
    const shouldPollJobs = recordJobsAvailable || view === 'queue';
    if (!shouldPollJobs && ids.length === 0) return;

    setIsPollingRecordStatus(true);
    try {
      let handledByJobs = false;
      if (shouldPollJobs) {
        const res = await loadRecordJobs({ detectCompletions: true });
        if (res?.available) {
          handledByJobs = true;
        }
      }

      if (ids.length === 0) return;

      const snapshots = await draftRepository.fetchRecordStatuses(ids);
      if (snapshots.length === 0) return;

      const snapshotMap = new Map(snapshots.map((s) => [s.id, s]));
      const newlyFinished: RecordNotice[] = [];

      if (!handledByJobs) {
        for (const prevDraft of draftsRef.current) {
          const snap = snapshotMap.get(prevDraft.id);
          if (!snap) continue;
          const wasActive =
            prevDraft.recordStatus === 'queued' || prevDraft.recordStatus === 'recording';
          if (wasActive && (snap.recordStatus === 'done' || snap.recordStatus === 'failed')) {
            newlyFinished.push({
              id: `${prevDraft.id}-${snap.recordedAt || Date.now()}`,
              draftId: prevDraft.id,
              title: prevDraft.title,
              status: snap.recordStatus,
              recordFile: snap.recordFile,
              recordError: snap.recordError,
            });
          }
        }
      }

      setDrafts((prev) => {
        let changed = false;
        const next = prev.map((d) => {
          const snap = snapshotMap.get(d.id);
          if (!snap) return d;
          if (
            d.recordStatus === snap.recordStatus &&
            d.recordFormat === snap.recordFormat &&
            d.recordMode === snap.recordMode &&
            d.recordDuration === snap.recordDuration &&
            d.recordResolution === snap.recordResolution &&
            d.recordFps === snap.recordFps &&
            d.recordFile === snap.recordFile &&
            d.recordError === snap.recordError &&
            d.recordedAt === snap.recordedAt
          ) {
            return d;
          }
          changed = true;
          return {
            ...d,
            recordStatus: snap.recordStatus,
            recordFormat: snap.recordFormat,
            recordMode: snap.recordMode,
            recordDuration: snap.recordDuration,
            recordResolution: snap.recordResolution,
            recordFps: snap.recordFps,
            recordFile: snap.recordFile,
            recordError: snap.recordError,
            recordedAt: snap.recordedAt,
          };
        });
        return changed ? next : prev;
      });

      if (newlyFinished.length > 0) {
        setRecordNotices((prev) => [...newlyFinished, ...prev].slice(0, 6));

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          for (const notice of newlyFinished) {
            try {
              const titleText =
                notice.status === 'done'
                  ? `録画完了: ${notice.title}`
                  : `録画失敗: ${notice.title}`;
              const bodyText =
                notice.status === 'done'
                  ? notice.recordFile || 'MP4 の書き出しが完了しました。'
                  : notice.recordError || '録画中にエラーが発生しました。';
              new Notification(titleText, { body: bodyText });
            } catch {
              // Ignore notification creation errors
            }
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      }
      // Transient polling failures are ignored; next interval retries cleanly
    } finally {
      setIsPollingRecordStatus(false);
    }
  }, [activeRecordingIdsKey, loadRecordJobs, recordJobsAvailable, triggerUnauthorizedPrompt, view]);

  const showSyncNotice = useCallback((type: 'success' | 'error', message: string) => {
    if (syncNoticeTimerRef.current !== null) {
      window.clearTimeout(syncNoticeTimerRef.current);
      syncNoticeTimerRef.current = null;
    }
    setSyncNotice({ type, message });
    syncNoticeTimerRef.current = window.setTimeout(() => {
      setSyncNotice(null);
      syncNoticeTimerRef.current = null;
    }, 3500);
  }, []);

  const handleSyncGitHub = useCallback(
    async (options?: {
      targetId?: PlayerTargetId;
      showFeedback?: boolean;
      forceFresh?: boolean;
    }) => {
      const targetId = options?.targetId ?? playerTargetIdRef.current;
      const showFeedback = Boolean(options?.showFeedback);
      const forceFresh = Boolean(options?.forceFresh);
      const reqId = ++syncRequestIdRef.current;

      setSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        errorMessage: null,
      }));

      try {
        const result = await syncScenariosFromGitHub(targetId, { forceFresh });
        // Ignore stale response if a newer sync started or user switched targets
        if (syncRequestIdRef.current !== reqId || playerTargetIdRef.current !== targetId) {
          return;
        }

        const count = Object.keys(result.scenarios).length;
        setScenarios(result.scenarios);
        setSyncState({
          status: result.error ? 'error' : 'ready',
          source: result.source,
          branch: result.branch,
          commitSha: result.commitSha,
          syncedAt: result.syncedAt,
          errorMessage: result.error ?? null,
          scenarioCount: count,
        });

        if (showFeedback) {
          const targetConfig = getPlayerTargetConfig(targetId);
          if (result.error) {
            showSyncNotice('error', result.error);
          } else {
            showSyncNotice(
              'success',
              `アセットを同期しました（${targetConfig.label}・${count}件）`
            );
          }
        }
      } catch (err: unknown) {
        if (syncRequestIdRef.current !== reqId || playerTargetIdRef.current !== targetId) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'アセットの同期中にエラーが発生しました。';
        setScenarios({});
        setSyncState({
          status: 'error',
          source: 'none',
          syncedAt: null,
          errorMessage: message,
          scenarioCount: 0,
        });
        if (showFeedback) {
          showSyncNotice('error', message);
        }
      }
    },
    [showSyncNotice]
  );

  const loadDocuments = useCallback(
    async (accessKeyOverride?: string) => {
      setIsLoadingDrafts(true);
      setDraftsError(null);
      try {
        const list = await draftRepository.list(scenariosRef.current, accessKeyOverride);
        setDrafts(list);
        return list;
      } catch (err: unknown) {
        if (err instanceof UnauthorizedError) {
          if (accessKeyOverride) {
            throw err;
          }
          triggerUnauthorizedPrompt(err.message);
          return null;
        }
        const msg =
          err instanceof Error ? err.message : 'ドキュメント一覧の取得に失敗しました。';
        setDraftsError(msg);
        if (accessKeyOverride) {
          throw err;
        }
        return null;
      } finally {
        setIsLoadingDrafts(false);
      }
    },
    [triggerUnauthorizedPrompt]
  );

  const executePatchSave = useCallback(
    async (payload: PendingSavePayload) => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const { updatedAt } = await draftRepository.update(
          payload.id,
          { title: payload.title, content: payload.content },
          scenariosRef.current,
          payload.assetId
        );

        // Only clear pendingSaveRef if no newer keystrokes happened while saving
        if (
          pendingSaveRef.current &&
          pendingSaveRef.current.id === payload.id &&
          pendingSaveRef.current.title === payload.title &&
          pendingSaveRef.current.content === payload.content
        ) {
          pendingSaveRef.current = null;
          setSaveStatus('saved');
          setLastSavedAt(updatedAt);
        }

        setDrafts((prev) =>
          prev
            .map((d) => (d.id === payload.id ? { ...d, updatedAt } : d))
            .sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            )
        );
      } catch (err: unknown) {
        if (err instanceof UnauthorizedError) {
          setSaveStatus('unsaved');
          triggerUnauthorizedPrompt(err.message);
          return;
        }
        const msg = err instanceof Error ? err.message : '自動保存に失敗しました。';
        setSaveStatus('error');
        setSaveError(msg);
      }
    },
    [triggerUnauthorizedPrompt]
  );

  const flushPendingSave = useCallback(async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    await executePatchSave(pending);
  }, [executePatchSave]);

  // Initial sync of GitHub assets + initial PostgREST load if key exists
  useEffect(() => {
    handleSyncGitHub();
  }, [handleSyncGitHub]);

  useEffect(() => {
    if (hasAccessKey) {
      loadDocuments();
      loadRecordJobs();
      loadTemplates();
      loadBlogData();
    }
  }, [hasAccessKey, loadDocuments, loadRecordJobs, loadTemplates, loadBlogData]);

  // Auto-poll blog & YouTube jobs when any immediate/due job is pending or viewing templates/queue
  useEffect(() => {
    if (!hasAccessKey) return;
    if (
      activeImmediatePublishJobs.length === 0 &&
      activeYoutubeUploadJobs.length === 0 &&
      activeTiktokUploadJobs.length === 0 &&
      view !== 'templates' &&
      view !== 'queue'
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void loadBlogData({ detectCompletions: true });
    }, RECORD_STATUS_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadBlogData({ detectCompletions: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    hasAccessKey,
    activeImmediatePublishJobs.length,
    activeYoutubeUploadJobs.length,
    activeTiktokUploadJobs.length,
    view,
    loadBlogData,
  ]);

  // Automatically poll PostgREST while any recording is queued/running or when viewing the queue
  useEffect(() => {
    if (!hasAccessKey) return;
    if (!hasActiveRecordings && view !== 'queue') return;

    const intervalId = window.setInterval(() => {
      void pollActiveRecordingStatuses();
    }, RECORD_STATUS_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pollActiveRecordingStatuses();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasAccessKey, hasActiveRecordings, view, pollActiveRecordingStatuses]);

  // Reflect live recording / completion state in browser tab title
  useEffect(() => {
    if (recordingCount > 0) {
      document.title = `🔴 録画中 (${recordingCount}件) | ${DEFAULT_DOCUMENT_TITLE}`;
    } else if (queuedCount > 0) {
      document.title = `⏳ 録画待ち (${queuedCount}件) | ${DEFAULT_DOCUMENT_TITLE}`;
    } else if (recordNotices.some((n) => n.status === 'done')) {
      document.title = `✅ 録画完了 | ${DEFAULT_DOCUMENT_TITLE}`;
    } else if (recordNotices.some((n) => n.status === 'failed')) {
      document.title = `⚠️ 録画失敗 | ${DEFAULT_DOCUMENT_TITLE}`;
    } else {
      document.title = DEFAULT_DOCUMENT_TITLE;
    }
  }, [recordingCount, queuedCount, recordNotices]);

  // Re-detect every draft's assetId whenever scenarios update (after initial GitHub sync, manual sync, or target switch)
  useEffect(() => {
    setDrafts((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((d) => {
        const detected = detectAssetIdFromContent(d.content, scenarios);
        if (detected !== d.assetId) {
          changed = true;
          return { ...d, assetId: detected };
        }
        return d;
      });
      return changed ? next : prev;
    });
  }, [scenarios]);

  // Warn user before closing tab if a debounced save hasn't completed yet
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingSaveRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (syncNoticeTimerRef.current !== null) {
        window.clearTimeout(syncNoticeTimerRef.current);
      }
    };
  }, []);

  const handleChangePlayerTarget = useCallback(
    (selectedTargetId: PlayerTargetId) => {
      const targetChanged = selectedTargetId !== playerTargetIdRef.current;
      setStoredPlayerTargetId(selectedTargetId);
      setPlayerTargetId(selectedTargetId);
      playerTargetIdRef.current = selectedTargetId;
      if (targetChanged) {
        setScenarios({});
        setSyncState({
          status: 'syncing',
          source: 'none',
          syncedAt: null,
          errorMessage: null,
          scenarioCount: 0,
        });
        void handleSyncGitHub({
          targetId: selectedTargetId,
          showFeedback: true,
          forceFresh: true,
        });
      }
    },
    [handleSyncGitHub]
  );

  const handleSubmitAccessKey = async (
    enteredKey: string,
    selectedTargetId: PlayerTargetId
  ) => {
    const trimmedKey = enteredKey.trim();

    // In voluntary settings modal mode, allow switching player target without re-entering access key
    if (!trimmedKey) {
      if (hasAccessKey && canDismissKeyModal) {
        handleChangePlayerTarget(selectedTargetId);
        setShowKeyModal(false);
        setAuthReasonMessage(null);
        setAuthErrorMessage(null);
      }
      return;
    }

    setIsVerifyingKey(true);
    setAuthErrorMessage(null);
    try {
      // Verify key against PostgREST before saving to localStorage
      const loaded = await draftRepository.list(scenariosRef.current, trimmedKey);
      setStoredAccessKey(trimmedKey);
      handleChangePlayerTarget(selectedTargetId);
      setHasAccessKey(true);
      setShowKeyModal(false);
      setAuthReasonMessage(null);
      setAuthErrorMessage(null);

      // If the user was editing an unsaved draft when 401 occurred, keep their local edits and flush save
      if (pendingSaveRef.current) {
        const pending = pendingSaveRef.current;
        setDrafts((prev) => {
          const existsInPrev = prev.find((d) => d.id === pending.id);
          if (!existsInPrev) return loaded;
          return loaded.map((doc) =>
            doc.id === pending.id
              ? { ...doc, title: pending.title, content: pending.content, assetId: pending.assetId }
              : doc
          );
        });
        await executePatchSave(pending);
      } else {
        setDrafts(loaded);
      }
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        setAuthErrorMessage(err.message);
      } else {
        setAuthErrorMessage(
          err instanceof Error ? err.message : '接続の確認に失敗しました。'
        );
      }
    } finally {
      setIsVerifyingKey(false);
    }
  };

  // Step 1 -> Step 2: Create a new document on PostgREST and open the 2-column editor
  const handleSelectAssetForNewDraft = async (assetId: string) => {
    const asset = scenarios[assetId];
    if (!asset || isCreatingDraft) return;

    await flushPendingSave();
    setIsCreatingDraft(true);
    setDraftsError(null);

    try {
      const title = `${asset.id} の新規シナリオ`;
      const content = buildStarterScript(asset, title);
      const created = await draftRepository.create(
        { title, assetId, content },
        scenariosRef.current
      );

      setDrafts((prev) => [created, ...prev]);
      setActiveDraftId(created.id);
      setSaveStatus('saved');
      setLastSavedAt(created.updatedAt);
      setSaveError(null);
      setView('editor');
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setDraftsError(
          err instanceof Error ? err.message : '新規ドキュメントの作成に失敗しました。'
        );
      }
    } finally {
      setIsCreatingDraft(false);
    }
  };

  const handleOpenDraft = async (draftId: string) => {
    if (draftId !== activeDraftId) {
      await flushPendingSave();
    }
    setActiveDraftId(draftId);
    setSaveStatus('idle');
    setSaveError(null);
    setRecordQueueError(null);
    setView('editor');
  };

  const handleDeleteDraft = async (draftId: string) => {
    if (pendingSaveRef.current?.id === draftId) {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingSaveRef.current = null;
    }

    setDraftsError(null);
    try {
      await draftRepository.remove(draftId);
      setDrafts((prev) => prev.filter((d) => d.id !== draftId));
      if (activeDraftId === draftId) {
        setActiveDraftId(null);
        setView((prev) => (prev === 'editor' ? 'list' : prev));
      }
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setDraftsError(
          err instanceof Error ? err.message : 'ドキュメントの削除に失敗しました。'
        );
      }
    }
  };

  const handleToggleArchiveDraft = async (
    draftId: string,
    archived: boolean
  ): Promise<boolean> => {
    setDraftsError(null);
    // Optimistic update
    setDrafts((prev) =>
      prev.map((d) => (d.id === draftId ? { ...d, archived } : d))
    );
    try {
      const confirmedArchived = await draftRepository.setArchived(draftId, archived);
      setDrafts((prev) =>
        prev.map((d) => (d.id === draftId ? { ...d, archived: confirmedArchived } : d))
      );
      return true;
    } catch (err: unknown) {
      // Roll back on failure
      setDrafts((prev) =>
        prev.map((d) => (d.id === draftId ? { ...d, archived: !archived } : d))
      );
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setDraftsError(
          err instanceof Error ? err.message : 'アーカイブ状態の更新に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleQueueRecording = async (
    draftId: string,
    format: RecordFormat,
    options?: RecordQueueOptions
  ) => {
    const target = drafts.find((d) => d.id === draftId);
    if (!target) return;
    if (
      !recordJobsAvailable &&
      (target.recordStatus === 'queued' || target.recordStatus === 'recording')
    ) {
      return;
    }
    if (queueingRecordFormats[draftId]) return;

    setDraftsError(null);
    setRecordQueueError(null);
    setQueueingRecordFormats((prev) => ({ ...prev, [draftId]: format }));

    try {
      // Ensure any pending unsaved text edits for this document are saved first
      if (pendingSaveRef.current?.id === draftId) {
        await flushPendingSave();
      }

      if (recordJobsAvailable) {
        const createdJob = await draftRepository.enqueueRecordJob(
          draftId,
          target.title,
          format,
          options
        );
        setRecordJobs((prev) => [createdJob, ...prev]);
        setDrafts((prev) =>
          prev.map((d) =>
            d.id === draftId
              ? {
                  ...d,
                  recordStatus: d.recordStatus === 'recording' ? 'recording' : 'queued',
                  recordFormat: createdJob.format,
                  recordMode: createdJob.mode,
                  recordDuration: createdJob.duration,
                  recordResolution: createdJob.resolution,
                  recordFps: createdJob.fps,
                }
              : d
          )
        );
        const fmtLabel = format === 'horizontal' ? 'PC用' : 'スマホ用';
        const resLabel = createdJob.resolution === '4k' ? '4K' : '1080p';
        showSyncNotice(
          'success',
          `「${target.title}」を録画予約しました（${fmtLabel} / ${resLabel} / ${createdJob.fps}fps）`
        );
      } else {
        const result = await draftRepository.queueRecording(draftId, format, options);
        setDrafts((prev) =>
          prev
            .map((d) =>
              d.id === draftId
                ? {
                    ...d,
                    recordStatus: result.recordStatus,
                    recordFormat: result.recordFormat,
                    recordMode: result.recordMode,
                    recordDuration: result.recordDuration,
                    recordResolution: result.recordResolution,
                    recordFps: result.recordFps,
                    recordError: result.recordError,
                    updatedAt: result.updatedAt,
                  }
                : d
            )
            .sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            )
        );
      }
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        const msg = err instanceof Error ? err.message : '録画予約に失敗しました。';
        setDraftsError(msg);
        setRecordQueueError(msg);
      }
    } finally {
      setQueueingRecordFormats((prev) => {
        const next = { ...prev };
        delete next[draftId];
        return next;
      });
    }
  };

  const handleCancelRecordJob = async (jobId: string) => {
    try {
      await draftRepository.cancelRecordJob(jobId);
      setRecordJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? { ...j, status: 'canceled', finishedAt: new Date().toISOString() }
            : j
        )
      );
      showSyncNotice('success', '録画予約をキャンセルしました');
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setRecordJobsError(
          err instanceof Error ? err.message : '予約キャンセルに失敗しました。'
        );
      }
    }
  };

  const handleDeleteRecordJob = async (jobId: string) => {
    try {
      await draftRepository.deleteRecordJob(jobId);
      setRecordJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setRecordJobsError(
          err instanceof Error ? err.message : '履歴の削除に失敗しました。'
        );
      }
    }
  };

  const handleRetryRecordJob = async (job: RecordJob) => {
    await handleQueueRecording(job.documentId, job.format, {
      recordMode: job.mode,
      durationSec: job.duration,
      resolution: job.resolution,
      fps: job.fps,
      tempo: job.tempo ?? undefined,
      queryParams: job.params ?? undefined,
    });
  };

  const handleCreateTemplate = async (input: {
    kind: ScriptTemplateKind;
    name: string;
    content: string;
    sortOrder: number;
  }): Promise<boolean> => {
    setTemplatesError(null);
    try {
      const created = await draftRepository.createTemplate(input);
      setTemplates((prev) => [...prev, created]);
      showSyncNotice(
        'success',
        `${input.kind === 'header' ? 'ヘッダ' : 'フッタ'}「${created.name}」を保存しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setTemplatesError(
          err instanceof Error ? err.message : 'テンプレートの作成に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleUpdateTemplate = async (
    id: string,
    patch: { name: string; content: string; sortOrder: number }
  ): Promise<boolean> => {
    setTemplatesError(null);
    try {
      const updated = await draftRepository.updateTemplate(id, patch);
      setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
      showSyncNotice('success', `「${updated.name}」を更新しました`);
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setTemplatesError(
          err instanceof Error ? err.message : 'テンプレートの更新に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteTemplate = async (id: string): Promise<boolean> => {
    setTemplatesError(null);
    try {
      await draftRepository.deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      showSyncNotice('success', 'テンプレートを削除しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setTemplatesError(
          err instanceof Error ? err.message : 'テンプレートの削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleSaveBlogTarget = async (input: SaveBlogTargetInput): Promise<boolean> => {
    setBlogError(null);
    try {
      const saved = await draftRepository.saveBlogTarget(input);
      setBlogTargets((prev) => {
        const exists = prev.some((b) => b.id === saved.id);
        return exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [...prev, saved];
      });
      showSyncNotice(
        'success',
        saved.provider === 'note'
          ? `ブログ「${saved.name}」（note・コピー専用）を保存しました`
          : `ブログ連携「${saved.name}」を暗号化保存しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'ブログ連携先の保存に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteBlogTarget = async (id: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteBlogTarget(id);
      setBlogTargets((prev) => prev.filter((b) => b.id !== id));
      showSyncNotice('success', 'ブログ連携先を削除しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'ブログ連携先の削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handlePublishToBlog = async (input: {
    documentId: string;
    blogTargetId: string;
    blogName: string;
    title: string;
    bodyContent: string;
    visibility: BlogVisibility;
    categories: string;
    scheduledAt: string | null;
    eyecatchImageData?: string | null;
    eyecatchMimeType?: string | null;
  }): Promise<boolean> => {
    setBlogError(null);
    try {
      const created = await draftRepository.enqueuePublishJob(input);
      setPublishJobs((prev) => [created, ...prev]);
      const visLabel = created.visibility === 'publish' ? '公開' : '下書き';
      showSyncNotice(
        'success',
        created.scheduledAt
          ? `「${created.title}」の予約投稿を登録しました（${created.blogName} / ${visLabel}）`
          : `「${created.title}」を${created.blogName}へ${visLabel}投稿キューに投入しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'ブログ投稿の登録に失敗しました。';
        setBlogError(msg);
        showSyncNotice('error', msg);
      }
      return false;
    }
  };

  const handleCancelPublishJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.cancelPublishJob(jobId);
      setPublishJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? { ...j, status: 'canceled', finishedAt: new Date().toISOString() }
            : j
        )
      );
      showSyncNotice('success', '予約投稿をキャンセルしました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : '予約投稿のキャンセルに失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeletePublishJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deletePublishJob(jobId);
      setPublishJobs((prev) => prev.filter((j) => j.id !== jobId));
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : '投稿履歴の削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleSaveYoutubeChannel = async (input: SaveYoutubeChannelInput): Promise<boolean> => {
    setBlogError(null);
    try {
      const saved = await draftRepository.saveYoutubeChannel(input);
      setYoutubeChannels((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
      });
      showSyncNotice(
        'success',
        input.id
          ? `YouTubeチャンネル「${saved.name}」を更新しました`
          : `YouTubeチャンネル「${saved.name}」を暗号化保存しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'YouTubeチャンネルの保存に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteYoutubeChannel = async (id: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteYoutubeChannel(id);
      setYoutubeChannels((prev) => prev.filter((c) => c.id !== id));
      showSyncNotice('success', 'YouTubeチャンネルを削除しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'YouTubeチャンネルの削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleSaveYoutubePreset = async (
    input: SaveYoutubePresetInput
  ): Promise<YoutubePreset | null> => {
    setBlogError(null);
    try {
      const saved = await draftRepository.saveYoutubePreset(input);
      setYoutubePresets((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
      });
      showSyncNotice(
        'success',
        input.id
          ? `YouTubeプリセット「${saved.name}」を更新しました`
          : `YouTubeプリセット「${saved.name}」を保存しました`
      );
      return saved;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        const msg =
          err instanceof Error ? err.message : 'YouTubeプリセットの保存に失敗しました。';
        setBlogError(msg);
        showSyncNotice('error', msg);
      }
      return null;
    }
  };

  const handleDeleteYoutubePreset = async (id: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteYoutubePreset(id);
      setYoutubePresets((prev) => prev.filter((p) => p.id !== id));
      showSyncNotice('success', 'YouTubeプリセットを削除しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'YouTubeプリセットの削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleUploadToYoutube = async (input: EnqueueYoutubeUploadInput): Promise<boolean> => {
    setBlogError(null);
    try {
      const created = await draftRepository.enqueueYoutubeUploadJob(input);
      setYoutubeUploadJobs((prev) => [created, ...prev]);
      showSyncNotice(
        'success',
        `「${created.title}」を ${created.channelName} へのアップロードキューに投入しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        const msg =
          err instanceof Error ? err.message : 'YouTubeアップロードの登録に失敗しました。';
        setBlogError(msg);
        showSyncNotice('error', msg);
      }
      return false;
    }
  };

  const handleCancelYoutubeJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.cancelYoutubeUploadJob(jobId);
      setYoutubeUploadJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? { ...j, status: 'canceled', finishedAt: new Date().toISOString() }
            : j
        )
      );
      showSyncNotice('success', 'YouTubeアップロード予約を取り消しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'YouTube予約の取消に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteYoutubeJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteYoutubeUploadJob(jobId);
      setYoutubeUploadJobs((prev) => prev.filter((j) => j.id !== jobId));
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'YouTube履歴の削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleSaveTiktokAccount = async (input: SaveTiktokAccountInput): Promise<boolean> => {
    setBlogError(null);
    try {
      const saved = await draftRepository.saveTiktokAccount(input);
      setTiktokAccounts((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists ? prev.map((a) => (a.id === saved.id ? saved : a)) : [...prev, saved];
      });
      showSyncNotice(
        'success',
        input.id
          ? `TikTokアカウント「${saved.name}」を更新しました`
          : `TikTokアカウント「${saved.name}」を暗号化保存しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'TikTokアカウントの保存に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteTiktokAccount = async (id: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteTiktokAccount(id);
      setTiktokAccounts((prev) => prev.filter((a) => a.id !== id));
      showSyncNotice('success', 'TikTokアカウントを削除しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'TikTokアカウントの削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleUploadToTiktok = async (input: EnqueueTiktokUploadInput): Promise<boolean> => {
    setBlogError(null);
    try {
      const created = await draftRepository.enqueueTiktokUploadJob(input);
      setTiktokUploadJobs((prev) => [created, ...prev]);
      showSyncNotice(
        'success',
        `「${created.title}」を ${created.accountName} の TikTok 下書き送信キューに投入しました`
      );
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        const msg =
          err instanceof Error ? err.message : 'TikTok送信の登録に失敗しました。';
        setBlogError(msg);
        showSyncNotice('error', msg);
      }
      return false;
    }
  };

  const handleCancelTiktokJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.cancelTiktokUploadJob(jobId);
      setTiktokUploadJobs((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? { ...j, status: 'canceled', finishedAt: new Date().toISOString() }
            : j
        )
      );
      showSyncNotice('success', 'TikTok下書き送信を取り消しました');
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'TikTok予約の取消に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleDeleteTiktokJob = async (jobId: string): Promise<boolean> => {
    setBlogError(null);
    try {
      await draftRepository.deleteTiktokUploadJob(jobId);
      setTiktokUploadJobs((prev) => prev.filter((j) => j.id !== jobId));
      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedError) {
        triggerUnauthorizedPrompt(err.message);
      } else {
        setBlogError(
          err instanceof Error ? err.message : 'TikTok履歴の削除に失敗しました。'
        );
      }
      return false;
    }
  };

  const handleUpdateActiveDraft = (
    patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>
  ) => {
    if (!activeDraftId || !activeDraft) return;

    const nextTitle = patch.title !== undefined ? patch.title : activeDraft.title;
    const nextContent = patch.content !== undefined ? patch.content : activeDraft.content;
    const nextAssetId =
      patch.assetId !== undefined
        ? patch.assetId
        : patch.content !== undefined
          ? detectAssetIdFromContent(nextContent, scenariosRef.current, activeDraft.assetId)
          : activeDraft.assetId;

    // Immediate optimistic local update
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === activeDraftId
          ? { ...d, title: nextTitle, content: nextContent, assetId: nextAssetId }
          : d
      )
    );

    // Only trigger debounced PATCH when persisted columns (`title` or `content`) change
    if (patch.title !== undefined || patch.content !== undefined) {
      pendingSaveRef.current = {
        id: activeDraftId,
        title: nextTitle,
        content: nextContent,
        assetId: nextAssetId,
      };
      setSaveStatus('unsaved');
      setSaveError(null);

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        if (pendingSaveRef.current) {
          executePatchSave(pendingSaveRef.current);
        }
      }, AUTO_SAVE_DELAY_MS);
    }
  };

  const handleSwitchToPicker = async () => {
    await flushPendingSave();
    setView('picker');
  };

  const handleSwitchToList = async () => {
    await flushPendingSave();
    setView('list');
  };

  const handleSwitchToQueue = async () => {
    await flushPendingSave();
    setView('queue');
    void loadRecordJobs();
  };

  const handleSwitchToTemplates = async (tab: TemplateManagerTab = 'header') => {
    await flushPendingSave();
    setTemplateInitialTab(tab);
    setView('templates');
    void loadTemplates();
    void loadBlogData();
  };

  const handleOpenPreview = (
    override?: PreviewOverride,
    playbackMode: PlayerPlaybackMode = 'standard'
  ) => {
    if (!activeDraft) return;
    setPreviewSession({
      draftId: activeDraft.id,
      playbackMode,
      contentOverride: override?.content,
      previewLabel: override?.label,
    });
  };

  const handlePlayDraft = (
    draftId: string,
    playbackMode: PlayerPlaybackMode = 'standard',
    options?: { endingDurationSec?: number; endingTempo?: number; avantDurationSec?: number }
  ) => {
    setPreviewSession({
      draftId,
      playbackMode,
      endingDurationSec: options?.endingDurationSec,
      endingTempo: options?.endingTempo,
      avantDurationSec: options?.avantDurationSec,
    });
  };

  const handleOpenKeySettings = () => {
    setAuthReasonMessage(null);
    setAuthErrorMessage(null);
    setCanDismissKeyModal(true);
    setShowKeyModal(true);
  };

  useEffect(() => {
    if (!isNavMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsNavMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isNavMenuOpen]);

  const currentViewLabel =
    view === 'picker'
      ? 'アセット選択'
      : view === 'queue'
        ? '録画キュー'
        : view === 'templates'
          ? 'ヘッダ・フッタ'
          : view === 'editor' && activeDraft
            ? 'エディター'
            : 'シナリオ一覧';

  // Initial fullscreen Access Key entry when no key is stored in localStorage yet
  if (!hasAccessKey) {
    return (
      <AccessKeyScreen
        mode="fullscreen"
        playerTargetId={playerTargetId}
        reasonMessage={authReasonMessage}
        isSubmitting={isVerifyingKey}
        errorMessage={authErrorMessage}
        onSubmitKey={handleSubmitAccessKey}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar: Single row, dropdown menu on mobile/tablet (< lg), 3-zone bar on desktop (lg+) */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-5 h-14 flex items-center justify-between gap-2 lg:gap-4 shrink-0">
        {/* Zone 1: Brand wordmark (sm+) & Mobile/Tablet Dropdown Trigger (< lg) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSwitchToList}
              className="text-sm xl:text-base font-bold tracking-tight text-slate-900 hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              ADV シナリオエディター
            </button>
            <span
              title={`v${__APP_VERSION__} (${__APP_COMMIT__}) / ビルド: ${__APP_BUILD_TIME__}`}
              className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded whitespace-nowrap select-all"
            >
              v{__APP_VERSION__}
            </span>
          </div>

          {/* Mobile & Tablet Navigation Dropdown (< lg) */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => setIsNavMenuOpen((prev) => !prev)}
              aria-expanded={isNavMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 text-sm font-bold text-slate-900 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{currentViewLabel}</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-600 transition-transform duration-150 ${
                  isNavMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isNavMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setIsNavMenuOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  aria-label="メインメニュー"
                  className="absolute left-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleSwitchToList();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      view === 'list' || (view === 'editor' && !activeDraft)
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>シナリオ一覧</span>
                    </span>
                    {(view === 'list' || (view === 'editor' && !activeDraft)) && (
                      <Check className="w-4 h-4 text-teal-700 shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleSwitchToPicker();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      view === 'picker'
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Layers className="w-4 h-4 shrink-0" />
                      <span>アセット選択</span>
                    </span>
                    {view === 'picker' && (
                      <Check className="w-4 h-4 text-teal-700 shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleSwitchToQueue();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      view === 'queue'
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ListVideo className="w-4 h-4 shrink-0" />
                      <span>録画キュー</span>
                      {recordingCount + queuedCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-sky-600 text-white rounded-full tabular-nums">
                          {recordingCount + queuedCount}
                        </span>
                      )}
                    </span>
                    {view === 'queue' && (
                      <Check className="w-4 h-4 text-teal-700 shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleSwitchToTemplates();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      view === 'templates'
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <FileCode2 className="w-4 h-4 shrink-0" />
                      <span>ヘッダ・ブログ</span>
                    </span>
                    {view === 'templates' && (
                      <Check className="w-4 h-4 text-teal-700 shrink-0" />
                    )}
                  </button>

                  {activeDraft && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsNavMenuOpen(false);
                        setView('editor');
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        view === 'editor'
                          ? 'bg-teal-50 text-teal-900 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <PenLine className="w-4 h-4 shrink-0" />
                        <span className="truncate">エディター</span>
                      </span>
                      {view === 'editor' && (
                        <Check className="w-4 h-4 text-teal-700 shrink-0" />
                      )}
                    </button>
                  )}

                  <div className="my-1.5 border-t border-slate-100" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      setShareLinkModal({ isOpen: true });
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
                  >
                    <Link2 className="w-4 h-4 shrink-0 text-emerald-700" />
                    <span>再生リンク生成</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={syncState.status === 'syncing'}
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleSyncGitHub({ showFeedback: true, forceFresh: true });
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-4 h-4 shrink-0 ${
                        syncState.status === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {syncState.status === 'syncing' ? 'アセット同期中...' : 'アセット同期'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsNavMenuOpen(false);
                      handleOpenKeySettings();
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>接続・キー設定</span>
                  </button>

                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 px-3.5 py-1 text-[11px] font-mono text-slate-400">
                    v{__APP_VERSION__} ({__APP_COMMIT__}) · {__APP_BUILD_TIME__}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Zone 2: Clean single-line text navigation links (Desktop lg+) */}
        <nav className="hidden lg:flex items-center gap-3.5 xl:gap-6 text-xs xl:text-sm font-medium text-slate-600 min-w-0">
          <button
            type="button"
            onClick={handleSwitchToList}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'list'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-teal-700'
                : 'hover:text-slate-900'
            }`}
          >
            シナリオ一覧
          </button>

          <button
            type="button"
            onClick={handleSwitchToPicker}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'picker'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-teal-700'
                : 'hover:text-slate-900'
            }`}
          >
            アセット選択
          </button>

          <button
            type="button"
            onClick={handleSwitchToQueue}
            className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'queue'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-teal-700'
                : 'hover:text-slate-900'
            }`}
          >
            <span>録画キュー</span>
            {recordingCount + queuedCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold leading-none bg-sky-600 text-white rounded-full tabular-nums">
                {recordingCount + queuedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleSwitchToTemplates('header')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'templates'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-teal-700'
                : 'hover:text-slate-900'
            }`}
          >
            ヘッダ・ブログ
          </button>

          {activeDraft && (
            <button
              type="button"
              onClick={() => setView('editor')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'editor'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-teal-700'
                  : 'hover:text-slate-900'
              }`}
            >
              エディター
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareLinkModal({ isOpen: true })}
            className="inline-flex items-center gap-1.5 py-1 text-emerald-800 hover:text-emerald-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>再生リンク</span>
          </button>

          <button
            type="button"
            onClick={() => handleSyncGitHub({ showFeedback: true, forceFresh: true })}
            disabled={syncState.status === 'syncing'}
            className="inline-flex items-center gap-1.5 py-1 hover:text-slate-900 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${
                syncState.status === 'syncing' ? 'animate-spin' : ''
              }`}
            />
            <span>{syncState.status === 'syncing' ? '同期中...' : 'アセット同期'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenKeySettings}
            className="py-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            接続・キー設定
          </button>
        </nav>

        {/* Zone 3: Preview CTA buttons (Standard + Cinema Mode) */}
        <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => handleOpenPreview(undefined, 'standard')}
            disabled={!activeDraft}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="sm:hidden">プレビュー</span>
            <span className="hidden sm:inline">本番プレビュー</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenPreview(undefined, 'cinema')}
            disabled={!activeDraft}
            title="シネマモードで本番プレビュー (?mode=cinema)"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5" />
            <span className="sm:hidden">シネマ</span>
            <span className="hidden sm:inline">シネマ再生</span>
          </button>
        </div>
      </header>

      {/* Global Asset Sync Error Banner (no silent fallback) */}
      {syncState.status === 'error' && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 px-3 sm:px-5 py-2.5 text-xs text-red-900 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            <span className="break-words">
              <strong>アセット同期失敗（{playerTarget.label}）:</strong>{' '}
              {syncState.errorMessage || 'GitHubからアセットを取得できませんでした。'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShareLinkModal({ isOpen: true })}
            className="inline-flex items-center gap-1.5 py-1 text-emerald-800 hover:text-emerald-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>再生リンク</span>
          </button>

          <button
            type="button"
            onClick={() => handleSyncGitHub({ showFeedback: true, forceFresh: true })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>再同期</span>
          </button>
        </div>
      )}

      {/* Active Recording Auto-Monitor Bar (visible only while queued / recording) */}
      {hasActiveRecordings && (
        <div
          role="status"
          aria-live="polite"
          className="bg-sky-50 border-b border-sky-200 px-3 sm:px-5 py-2 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={handleSwitchToQueue}
            className="flex flex-wrap items-center gap-2 min-w-0 text-left hover:underline cursor-pointer"
          >
            <Loader2 className="w-3.5 h-3.5 text-sky-700 animate-spin shrink-0" />
            <span className="font-semibold whitespace-nowrap">
              {recordingCount > 0 ? `録画中 ${recordingCount}件` : ''}
              {recordingCount > 0 && queuedCount > 0 ? ' · ' : ''}
              {queuedCount > 0 ? `録画待ち ${queuedCount}件` : ''}
            </span>
            <span className="text-sky-800 truncate max-w-md">
              （{activeMonitorItems.slice(0, 3).map((d) => `「${d.title}」`).join('、')}
              {activeMonitorItems.length > 3 ? ` ほか${activeMonitorItems.length - 3}件` : ''} —
              クリックでキューを開く）
            </span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={handleRequestDesktopNotification}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-900 bg-white border border-sky-300 rounded-md hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>完了をデスクトップ通知</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void pollActiveRecordingStatuses()}
              disabled={isPollingRecordStatus}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-sky-900 bg-white border border-sky-300 rounded-md hover:bg-sky-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isPollingRecordStatus ? 'animate-spin' : ''}`}
              />
              <span>今すぐ確認</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0">
        {view === 'picker' ? (
          <AssetPicker
            scenarios={scenarios}
            playerTarget={playerTarget}
            syncState={syncState}
            isCreatingDraft={isCreatingDraft}
            draftsError={draftsError}
            onSelectAssetForNewDraft={handleSelectAssetForNewDraft}
            onChangePlayerTarget={handleChangePlayerTarget}
            onSyncNow={() => handleSyncGitHub({ showFeedback: true, forceFresh: true })}
          />
        ) : view === 'queue' ? (
          <RecordQueueView
            jobs={recordJobs}
            isTableAvailable={recordJobsAvailable}
            isLoading={isLoadingRecordJobs}
            errorMessage={recordJobsError}
            youtubeChannels={youtubeChannels}
            youtubeUploadJobs={youtubeUploadJobs}
            isYoutubeTableAvailable={youtubeChannelsAvailable && youtubeJobsAvailable}
            youtubePresets={youtubePresets}
            isYoutubePresetTableAvailable={youtubePresetsAvailable}
            tiktokAccounts={tiktokAccounts}
            tiktokUploadJobs={tiktokUploadJobs}
            isTiktokTableAvailable={tiktokAccountsAvailable && tiktokJobsAvailable}
            bgmTracks={bgmTracks}
            isBgmTableAvailable={bgmTracksAvailable}
            notificationPermission={notificationPermission}
            onRequestNotification={handleRequestDesktopNotification}
            onRefresh={() => {
              void loadRecordJobs();
              void loadBlogData({ detectCompletions: true });
            }}
            onCancelJob={handleCancelRecordJob}
            onDeleteJob={handleDeleteRecordJob}
            onRetryJob={handleRetryRecordJob}
            onUploadToYoutube={handleUploadToYoutube}
            onSaveYoutubePreset={handleSaveYoutubePreset}
            onCancelYoutubeJob={handleCancelYoutubeJob}
            onDeleteYoutubeJob={handleDeleteYoutubeJob}
            onOpenYoutubeSettings={() => void handleSwitchToTemplates('youtube')}
            onUploadToTiktok={handleUploadToTiktok}
            onCancelTiktokJob={handleCancelTiktokJob}
            onDeleteTiktokJob={handleDeleteTiktokJob}
            onOpenTiktokSettings={() => void handleSwitchToTemplates('tiktok')}
            onOpenDocument={handleOpenDraft}
          />
        ) : view === 'templates' ? (
          <TemplateManagerView
            templates={templates}
            isTableAvailable={templatesAvailable}
            isLoading={isLoadingTemplates}
            errorMessage={templatesError}
            blogTargets={blogTargets}
            isBlogTableAvailable={blogTargetsAvailable}
            publishJobs={publishJobs}
            isPublishTableAvailable={publishJobsAvailable}
            youtubeChannels={youtubeChannels}
            isYoutubeTableAvailable={youtubeChannelsAvailable}
            youtubePresets={youtubePresets}
            isYoutubePresetTableAvailable={youtubePresetsAvailable}
            bgmTracks={bgmTracks}
            tiktokAccounts={tiktokAccounts}
            isTiktokTableAvailable={tiktokAccountsAvailable}
            blogErrorMessage={blogError}
            playerTarget={playerTarget}
            initialTab={templateInitialTab}
            onRefresh={() => {
              void loadTemplates();
              void loadBlogData();
            }}
            onCreateTemplate={handleCreateTemplate}
            onUpdateTemplate={handleUpdateTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onSaveBlogTarget={handleSaveBlogTarget}
            onDeleteBlogTarget={handleDeleteBlogTarget}
            onSaveYoutubeChannel={handleSaveYoutubeChannel}
            onDeleteYoutubeChannel={handleDeleteYoutubeChannel}
            onSaveYoutubePreset={handleSaveYoutubePreset}
            onDeleteYoutubePreset={handleDeleteYoutubePreset}
            onSaveTiktokAccount={handleSaveTiktokAccount}
            onDeleteTiktokAccount={handleDeleteTiktokAccount}
            onCancelPublishJob={handleCancelPublishJob}
            onDeletePublishJob={handleDeletePublishJob}
            onOpenDocument={handleOpenDraft}
          />
        ) : view === 'editor' && activeDraft ? (
          <ScriptEditorWorkspace
            draft={activeDraft}
            scenarios={scenarios}
            playerTarget={playerTarget}
            saveStatus={saveStatus}
            lastSavedAt={lastSavedAt}
            saveError={saveError}
            queueingRecordFormat={queueingRecordFormats[activeDraft.id] ?? null}
            recordQueueError={recordQueueError}
            allowMultipleRecordQueue={recordJobsAvailable}
            onUpdateDraft={handleUpdateActiveDraft}
            onManualSave={flushPendingSave}
            onOpenPreview={handleOpenPreview}
            onQueueRecording={(format, options) =>
              handleQueueRecording(activeDraft.id, format, options)
            }
          />
        ) : (
          <ScenarioListView
            drafts={drafts}
            activeDraftId={activeDraftId}
            isLoadingDrafts={isLoadingDrafts}
            draftsError={draftsError}
            queueingRecordFormats={queueingRecordFormats}
            allowMultipleRecordQueue={recordJobsAvailable}
            templates={templates}
            blogTargets={blogTargets}
            publishJobs={publishJobs}
            playerTarget={playerTarget}
            onOpenShareLinkModal={(initialUrl) =>
              setShareLinkModal({ isOpen: true, initialUrl })
            }
            onManageTemplates={(tab) => void handleSwitchToTemplates(tab || 'header')}
            onPublishToBlog={handlePublishToBlog}
            onPlayDraft={handlePlayDraft}
            onOpenDraft={handleOpenDraft}
            onQueueRecording={handleQueueRecording}
            onToggleArchive={handleToggleArchiveDraft}
            onDeleteDraft={handleDeleteDraft}
            onRefreshDrafts={() => loadDocuments()}
            onCreateNew={handleSwitchToPicker}
          />
        )}
      </div>

      {/* Production Environment Preview Modal */}
      {previewDraft && previewSession && (
        <ProductionPreviewModal
          isOpen={Boolean(previewDraft)}
          title={previewDraft.title}
          content={previewSession.contentOverride ?? previewDraft.content}
          playerTarget={playerTarget}
          playbackMode={previewSession.playbackMode}
          endingDurationSec={previewSession.endingDurationSec}
          endingTempo={previewSession.endingTempo}
          avantDurationSec={previewSession.avantDurationSec}
          onChangePlaybackMode={(nextMode) =>
            setPreviewSession((prev) => (prev ? { ...prev, playbackMode: nextMode } : prev))
          }
          previewLabel={previewSession.previewLabel}
          onPlayFromBeginning={
            previewSession.contentOverride
              ? () =>
                  setPreviewSession({
                    draftId: previewDraft.id,
                    playbackMode: previewSession.playbackMode,
                    endingDurationSec: previewSession.endingDurationSec,
                    endingTempo: previewSession.endingTempo,
                  })
              : undefined
          }
          onClose={() => setPreviewSession(null)}
        />
      )}

      {/* Embedded Adv_Player Share Link Generator Modal */}
      <ShareLinkModal
        isOpen={shareLinkModal.isOpen}
        playerTarget={playerTarget}
        initialArticleUrl={shareLinkModal.initialUrl}
        onClose={() => setShareLinkModal({ isOpen: false })}
      />

      {/* Re-entry / Change Access Key & Player Target Modal (triggers automatically on HTTP 401) */}
      {showKeyModal && (
        <AccessKeyScreen
          mode="modal"
          playerTargetId={playerTargetId}
          reasonMessage={authReasonMessage}
          isSubmitting={isVerifyingKey}
          errorMessage={authErrorMessage}
          onSubmitKey={handleSubmitAccessKey}
          onCancel={canDismissKeyModal ? () => setShowKeyModal(false) : undefined}
        />
      )}
      {/* Recording Completion / Failure Notification Toasts */}
      {recordNotices.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
        >
          {recordNotices.map((notice) => (
            <div
              key={notice.id}
              role="status"
              className={`rounded-xl border shadow-xl px-4 py-3 flex items-start gap-3 ${
                notice.status === 'done'
                  ? 'bg-emerald-950 text-white border-emerald-700'
                  : 'bg-red-50 text-red-950 border-red-300'
              }`}
            >
              {notice.status === 'done' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-bold">
                  {notice.kind === 'tiktok'
                    ? notice.status === 'done'
                      ? 'TikTok 下書き送信が完了しました'
                      : 'TikTok 下書き送信に失敗しました'
                    : notice.kind === 'youtube'
                      ? notice.status === 'done'
                        ? 'YouTube アップロードが完了しました'
                        : 'YouTube アップロードに失敗しました'
                      : notice.kind === 'publish'
                        ? notice.status === 'done'
                          ? 'ブログ投稿が完了しました'
                          : 'ブログ投稿に失敗しました'
                        : notice.status === 'done'
                          ? '録画が完了しました'
                          : '録画に失敗しました'}
                </p>
                <p className="text-xs font-medium truncate opacity-95">{notice.title}</p>
                {notice.status === 'done' && notice.qualitySummary && (
                  <p className="text-[11px] font-semibold text-emerald-300 truncate">
                    {notice.qualitySummary}
                  </p>
                )}
                {notice.status === 'done' && notice.publishedUrl && (
                  <a
                    href={notice.publishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-[11px] font-semibold text-teal-200 underline hover:text-white truncate max-w-full"
                  >
                    {notice.publishedLinkLabel || '記事を開く'} ↗
                  </a>
                )}
                {notice.status === 'done' && notice.recordFile && (
                  <p className="text-[11px] font-mono text-emerald-200 truncate">
                    {notice.recordFile}
                  </p>
                )}
                {notice.status === 'failed' && notice.recordError && (
                  <p className="text-[11px] text-red-800 break-words line-clamp-2">
                    {notice.recordError}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setRecordNotices((prev) => prev.filter((item) => item.id !== notice.id))
                }
                aria-label="通知を閉じる"
                className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                  notice.status === 'done'
                    ? 'text-emerald-300 hover:text-white hover:bg-emerald-900'
                    : 'text-red-500 hover:text-red-900 hover:bg-red-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Manual Asset Sync Feedback Toast */}
      {syncNotice && (
        <button
          type="button"
          onClick={() => setSyncNotice(null)}
          role="status"
          aria-live="polite"
          className={`fixed top-16 right-4 z-40 max-w-sm px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2 text-left cursor-pointer transition-opacity ${
            syncNotice.type === 'success'
              ? 'bg-teal-900 text-white border-teal-800'
              : 'bg-amber-50 text-amber-900 border-amber-300'
          }`}
        >
          {syncNotice.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 text-teal-300" />
          ) : (
            <RefreshCw className="w-4 h-4 shrink-0 text-amber-700" />
          )}
          <span>{syncNotice.message}</span>
        </button>
      )}
    </div>
  );
}
