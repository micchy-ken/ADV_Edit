/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AssetSyncState,
  EditorDraft,
  PlayerPlaybackMode,
  RecordFormat,
  RecordQueueOptions,
  SaveStatus,
  ScenarioConfig,
} from './types';
import {
  getPlayerTargetConfig,
  getStoredPlayerTargetId,
  PlayerTargetId,
  setStoredPlayerTargetId,
  syncScenariosFromGitHub,
} from './services/githubScenarioSync';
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
import ProductionPreviewModal from './components/ProductionPreviewModal';
import {
  AlertCircle,
  Check,
  ChevronDown,
  FileText,
  Film,
  KeyRound,
  Layers,
  PenLine,
  Play,
  RefreshCw,
} from 'lucide-react';

type AppView = 'picker' | 'list' | 'editor';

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
  contentOverride?: string;
  previewLabel?: string;
}

const AUTO_SAVE_DELAY_MS = 1000;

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
  const [isNavMenuOpen, setIsNavMenuOpen] = useState<boolean>(false);

  // Auto-save state
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const syncRequestIdRef = useRef<number>(0);
  const syncNoticeTimerRef = useRef<number | null>(null);

  const debounceTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PendingSavePayload | null>(null);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) ?? null,
    [drafts, activeDraftId]
  );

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
    }
  }, [hasAccessKey, loadDocuments]);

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
    if (target.recordStatus === 'queued' || target.recordStatus === 'recording') return;
    if (queueingRecordFormats[draftId]) return;

    setDraftsError(null);
    setRecordQueueError(null);
    setQueueingRecordFormats((prev) => ({ ...prev, [draftId]: format }));

    try {
      // Ensure any pending unsaved text edits for this document are saved first
      if (pendingSaveRef.current?.id === draftId) {
        await flushPendingSave();
      }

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
    options?: { endingDurationSec?: number; endingTempo?: number }
  ) => {
    setPreviewSession({
      draftId,
      playbackMode,
      endingDurationSec: options?.endingDurationSec,
      endingTempo: options?.endingTempo,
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
            onClick={() => handleSyncGitHub({ showFeedback: true, forceFresh: true })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>再同期</span>
          </button>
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
