/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BlogTarget,
  BlogVisibility,
  DocumentEyecatch,
  EditorDraft,
  PlaybackScope,
  PlayerPlaybackMode,
  PublishJob,
  RecordFormat,
  RecordFps,
  RecordQueueOptions,
  RecordResolution,
  ScriptTemplate,
} from '../types';
import {
  RecordQueueButtons,
  RecordStatusBadge,
  RecordStatusDetail,
} from './RecordStatusControls';
import {
  extractHatenaFooterCategories,
  mergeCategories,
  resolvePublishJobLink,
} from '../utils/blogLinks';
import { prepareEyecatchImage } from '../utils/imageResize';
import { draftRepository, EYECATCH_MARKER } from '../services/draftRepository';
import type { PlayerTargetConfig } from '../services/githubScenarioSync';
import EmbedLinkGeneratorFrame, {
  EmbedLinkGeneratorPayload,
} from './EmbedLinkGeneratorFrame';
import {
  findPlaybackLinkPlaceholders,
  getStoredDraftNoteUrl,
  PLAY_URL_PLACEHOLDER,
  setStoredDraftNoteUrl,
  substitutePlaybackLinkPlaceholders,
} from '../utils/templatePlaceholders';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

type ListScope = 'active' | 'archived';
type SortKey = 'assetId' | 'title' | 'createdAt' | 'updatedAt';
type SortDirection = 'asc' | 'desc';

interface ScenarioListViewProps {
  drafts: EditorDraft[];
  activeDraftId: string | null;
  isLoadingDrafts: boolean;
  draftsError: string | null;
  queueingRecordFormats: Record<string, RecordFormat>;
  allowMultipleRecordQueue?: boolean;
  templates: ScriptTemplate[];
  blogTargets: BlogTarget[];
  publishJobs: PublishJob[];
  playerTarget: PlayerTargetConfig;
  onOpenShareLinkModal?: (initialUrl?: string) => void;
  onManageTemplates: (initialTab?: 'header' | 'footer' | 'blogs' | 'publish-jobs') => void;
  onPublishToBlog: (input: {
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
  }) => Promise<boolean>;
  onPlayDraft: (
    draftId: string,
    mode?: PlayerPlaybackMode,
    options?: { endingDurationSec?: number; endingTempo?: number; avantDurationSec?: number }
  ) => void;
  onOpenDraft: (draftId: string) => void;
  onQueueRecording: (
    draftId: string,
    format: RecordFormat,
    options?: RecordQueueOptions
  ) => void;
  onToggleArchive: (draftId: string, archived: boolean) => Promise<boolean | void> | boolean | void;
  onDeleteDraft: (draftId: string) => void;
  onRefreshDrafts: () => void;
  onCreateNew: () => void;
}

function formatFullDateTime(iso: string | null | undefined): string {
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

export default function ScenarioListView({
  drafts,
  activeDraftId,
  isLoadingDrafts,
  draftsError,
  queueingRecordFormats,
  allowMultipleRecordQueue = false,
  templates,
  blogTargets,
  publishJobs,
  playerTarget,
  onOpenShareLinkModal,
  onManageTemplates,
  onPublishToBlog,
  onPlayDraft,
  onOpenDraft,
  onQueueRecording,
  onToggleArchive,
  onDeleteDraft,
  onRefreshDrafts,
  onCreateNew,
}: ScenarioListViewProps) {
  const [scope, setScope] = useState<ListScope>('active');
  const [query, setQuery] = useState('');
  const [assetFilter, setAssetFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [infoDraftId, setInfoDraftId] = useState<string | null>(null);
  const [confirmDeleteInPopup, setConfirmDeleteInPopup] = useState(false);
  const [popupPlaybackScope, setPopupPlaybackScope] = useState<PlaybackScope>('scenario');
  const [popupDurationInput, setPopupDurationInput] = useState<string>('30');
  const [popupTempoInput, setPopupTempoInput] = useState<string>('');
  const [popupResolution, setPopupResolution] = useState<RecordResolution>('1080p');
  const [popupFps, setPopupFps] = useState<RecordFps>(30);
  const [popupAvantSec, setPopupAvantSec] = useState<0 | 5 | 8 | 15>(0);
  const [selectedHeaderId, setSelectedHeaderId] = useState<string>('');
  const [selectedFooterId, setSelectedFooterId] = useState<string>('');
  const [copiedFullText, setCopiedFullText] = useState<boolean>(false);
  const [selectedBlogId, setSelectedBlogId] = useState<string>('');
  const [publishVisibility, setPublishVisibility] = useState<BlogVisibility>('draft');
  const [publishCategories, setPublishCategories] = useState<string>('');
  const [useScheduledPublish, setUseScheduledPublish] = useState<boolean>(false);
  const [scheduledDateTimeInput, setScheduledDateTimeInput] = useState<string>('');
  const [isSubmittingPublish, setIsSubmittingPublish] = useState<boolean>(false);
  const [noteInitialUrl, setNoteInitialUrl] = useState<string>('');
  const [noteLinks, setNoteLinks] = useState<EmbedLinkGeneratorPayload | null>(null);

  // Per-scenario eyecatch image state (loaded on demand when detail modal opens)
  const [eyecatch, setEyecatch] = useState<DocumentEyecatch | null>(null);
  const [eyecatchTableAvailable, setEyecatchTableAvailable] = useState<boolean>(true);
  const [isLoadingEyecatch, setIsLoadingEyecatch] = useState<boolean>(false);
  const [isSavingEyecatch, setIsSavingEyecatch] = useState<boolean>(false);
  const [eyecatchError, setEyecatchError] = useState<string | null>(null);
  const [includeEyecatchInPost, setIncludeEyecatchInPost] = useState<boolean>(true);
  const [isDragOverEyecatch, setIsDragOverEyecatch] = useState<boolean>(false);
  const eyecatchFileInputRef = useRef<HTMLInputElement | null>(null);
  const eyecatchLoadSeqRef = useRef(0);
  const [lastArchivedInfo, setLastArchivedInfo] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const infoDraft = useMemo(
    () => (infoDraftId ? drafts.find((d) => d.id === infoDraftId) ?? null : null),
    [drafts, infoDraftId]
  );

  const parsedPopupDuration = useMemo(() => {
    const n = Number(popupDurationInput);
    if (!Number.isFinite(n)) return 30;
    return Math.max(5, Math.min(600, Math.round(n)));
  }, [popupDurationInput]);

  const parsedPopupTempo = useMemo(() => {
    const trimmed = popupTempoInput.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return Math.max(1, Math.min(999, Math.round(n)));
  }, [popupTempoInput]);

  const tmpQuerySuffix = parsedPopupTempo !== undefined ? `&tmp=${parsedPopupTempo}` : '';
  const effectiveAvantSec = popupPlaybackScope === 'ending' ? 0 : popupAvantSec;
  const avantQuerySuffix = effectiveAvantSec > 0 ? `&avant=${effectiveAvantSec}` : '';

  const headerTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.kind === 'header')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [templates]
  );

  const footerTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.kind === 'footer')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [templates]
  );

  const sortedBlogTargets = useMemo(
    () => [...blogTargets].sort((a, b) => a.sortOrder - b.sortOrder),
    [blogTargets]
  );

  const selectedBlogTarget = useMemo(
    () => sortedBlogTargets.find((b) => b.id === selectedBlogId) ?? null,
    [sortedBlogTargets, selectedBlogId]
  );
  const isPublishableBlogSelected = Boolean(
    selectedBlogTarget && selectedBlogTarget.provider !== 'note'
  );

  const infoDraftPublishJobs = useMemo(
    () =>
      infoDraft
        ? publishJobs.filter((j) => j.documentId === infoDraft.id).slice(0, 3)
        : [],
    [infoDraft, publishJobs]
  );

  const selectedHeaderTemplate = useMemo(
    () => headerTemplates.find((t) => t.id === selectedHeaderId) ?? null,
    [headerTemplates, selectedHeaderId]
  );

  const selectedFooterTemplate = useMemo(
    () => footerTemplates.find((t) => t.id === selectedFooterId) ?? null,
    [footerTemplates, selectedFooterId]
  );

  const hatenaFooterExtraction = useMemo(() => {
    if (selectedBlogTarget?.provider !== 'hatena' || !selectedFooterTemplate?.content) {
      return { bodyContent: '', categories: [] as string[], rawCategoryLine: null as string | null };
    }
    return extractHatenaFooterCategories(selectedFooterTemplate.content);
  }, [selectedBlogTarget, selectedFooterTemplate]);

  const detectedLinkPlaceholders = useMemo(
    () =>
      findPlaybackLinkPlaceholders(
        selectedHeaderTemplate?.content,
        selectedFooterTemplate?.content
      ),
    [selectedHeaderTemplate, selectedFooterTemplate]
  );

  const placeholderSubStatus = useMemo(() => {
    const headerSub = substitutePlaybackLinkPlaceholders(
      selectedHeaderTemplate?.content || '',
      noteLinks
    );
    const footerSub = substitutePlaybackLinkPlaceholders(
      selectedFooterTemplate?.content || '',
      noteLinks
    );
    const replacedTokens = Array.from(
      new Set([...headerSub.replacedTokens, ...footerSub.replacedTokens])
    );
    const unresolvedTokens = Array.from(
      new Set([...headerSub.unresolvedTokens, ...footerSub.unresolvedTokens])
    );
    return { replacedTokens, unresolvedTokens };
  }, [selectedHeaderTemplate, selectedFooterTemplate, noteLinks]);

  const handleNoteLinksChange = useCallback(
    (payload: EmbedLinkGeneratorPayload) => {
      setNoteLinks(payload);
      setCopiedFullText(false);
      if (infoDraftId) {
        setStoredDraftNoteUrl(infoDraftId, payload.articleUrl);
      }
    },
    [infoDraftId]
  );

  const buildCombinedFullText = (options?: {
    includeEyecatchMarker?: boolean;
    stripHatenaFooterCategoryLine?: boolean;
  }) => {
    if (!infoDraft) return '';
    const headerTpl = selectedHeaderTemplate;
    const footerTpl = selectedFooterTemplate;

    const parts: string[] = [];
    if (headerTpl && headerTpl.content.trim().length > 0) {
      const resolvedHeader = substitutePlaybackLinkPlaceholders(
        headerTpl.content,
        noteLinks
      ).text;
      parts.push(resolvedHeader.replace(/\s+$/, ''));
    }
    if (options?.includeEyecatchMarker) {
      parts.push(EYECATCH_MARKER);
    }
    if (infoDraft.content.trim().length > 0) {
      parts.push(infoDraft.content.trim());
    }
    if (footerTpl && footerTpl.content.trim().length > 0) {
      const baseFooterContent = options?.stripHatenaFooterCategoryLine
        ? extractHatenaFooterCategories(footerTpl.content).bodyContent
        : footerTpl.content;
      const resolvedFooter = substitutePlaybackLinkPlaceholders(
        baseFooterContent,
        noteLinks
      ).text;
      if (resolvedFooter.trim().length > 0) {
        parts.push(resolvedFooter.replace(/^\s+/, ''));
      }
    }
    return parts.join('\n\n');
  };

  const handleSelectEyecatchFile = useCallback(
    async (file: Blob, filename?: string) => {
      if (!infoDraftId || isSavingEyecatch) return;
      setEyecatchError(null);
      setIsSavingEyecatch(true);
      try {
        const prepared = await prepareEyecatchImage(file, filename);
        const saved = await draftRepository.saveDocumentEyecatch({
          documentId: infoDraftId,
          imageData: prepared.imageData,
          mimeType: prepared.mimeType,
          filename: prepared.filename,
          width: prepared.width,
          height: prepared.height,
          sizeBytes: prepared.sizeBytes,
        });
        setEyecatchTableAvailable(true);
        setEyecatch(saved);
        setIncludeEyecatchInPost(true);
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'アイキャッチ画像の保存に失敗しました。';
        setEyecatchError(msg);
      } finally {
        setIsSavingEyecatch(false);
        if (eyecatchFileInputRef.current) {
          eyecatchFileInputRef.current.value = '';
        }
      }
    },
    [infoDraftId, isSavingEyecatch]
  );

  const handleDeleteEyecatch = async () => {
    if (!infoDraftId || isSavingEyecatch) return;
    setEyecatchError(null);
    setIsSavingEyecatch(true);
    try {
      await draftRepository.deleteDocumentEyecatch(infoDraftId);
      setEyecatch(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'アイキャッチ画像の削除に失敗しました。';
      setEyecatchError(msg);
    } finally {
      setIsSavingEyecatch(false);
    }
  };

  const handleSelectBlogTarget = (nextBlogId: string) => {
    setSelectedBlogId(nextBlogId);
    setCopiedFullText(false);
    if (!nextBlogId) return;
    const target = sortedBlogTargets.find((b) => b.id === nextBlogId);
    if (!target) return;
    const nextFooterId = target.defaultFooterId || '';
    setSelectedHeaderId(target.defaultHeaderId || '');
    setSelectedFooterId(nextFooterId);
    setPublishVisibility(target.defaultVisibility);
    if (target.provider === 'hatena') {
      const nextFooter = footerTemplates.find((t) => t.id === nextFooterId);
      const footerCats = nextFooter
        ? extractHatenaFooterCategories(nextFooter.content).categories
        : [];
      setPublishCategories(mergeCategories(target.defaultCategories, footerCats));
    } else {
      setPublishCategories(target.defaultCategories);
    }
  };

  const handleSelectFooterTemplate = (nextFooterId: string) => {
    setSelectedFooterId(nextFooterId);
    setCopiedFullText(false);
    if (selectedBlogTarget?.provider === 'hatena') {
      const nextFooter = footerTemplates.find((t) => t.id === nextFooterId);
      const footerCats = nextFooter
        ? extractHatenaFooterCategories(nextFooter.content).categories
        : [];
      setPublishCategories(
        mergeCategories(selectedBlogTarget.defaultCategories, footerCats)
      );
    }
  };

  const handleCopyFullText = async () => {
    if (!infoDraft) return;
    const fullText = buildCombinedFullText();

    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      const el = document.createElement('textarea');
      el.value = fullText;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(el);
      }
    }
    setCopiedFullText(true);
    window.setTimeout(() => setCopiedFullText(false), 2000);
  };

  const handlePublishSubmit = async () => {
    if (!infoDraft || !selectedBlogId || isSubmittingPublish) return;
    const target = sortedBlogTargets.find((b) => b.id === selectedBlogId);
    if (!target || target.provider === 'note') return;

    let scheduledAtIso: string | null = null;
    if (useScheduledPublish && scheduledDateTimeInput) {
      const d = new Date(scheduledDateTimeInput);
      if (!Number.isNaN(d.getTime())) {
        scheduledAtIso = d.toISOString();
      }
    }

    setIsSubmittingPublish(true);
    try {
      const attachEyecatch = Boolean(eyecatch && includeEyecatchInPost);
      await onPublishToBlog({
        documentId: infoDraft.id,
        blogTargetId: target.id,
        blogName: target.name,
        title: infoDraft.title,
        bodyContent: buildCombinedFullText({
          includeEyecatchMarker: attachEyecatch,
          stripHatenaFooterCategoryLine: target.provider === 'hatena',
        }),
        visibility: publishVisibility,
        categories: publishCategories,
        scheduledAt: scheduledAtIso,
        eyecatchImageData: attachEyecatch && eyecatch ? eyecatch.imageData : null,
        eyecatchMimeType: attachEyecatch && eyecatch ? eyecatch.mimeType : null,
      });
    } finally {
      setIsSubmittingPublish(false);
    }
  };

  const closeInfoPopup = () => {
    eyecatchLoadSeqRef.current += 1;
    setInfoDraftId(null);
    setConfirmDeleteInPopup(false);
    setCopiedFullText(false);
    setNoteInitialUrl('');
    setNoteLinks(null);
    setEyecatch(null);
    setEyecatchError(null);
    setIsLoadingEyecatch(false);
    setIsDragOverEyecatch(false);
  };

  const openInfoPopup = (draftId: string) => {
    const target = drafts.find((d) => d.id === draftId);
    const initialScope: PlaybackScope =
      target?.recordMode === 'ending'
        ? 'ending'
        : target?.recordMode === 'all'
          ? 'all'
          : 'scenario';
    const initialDuration =
      typeof target?.recordDuration === 'number' && Number.isFinite(target.recordDuration)
        ? Math.max(5, Math.min(600, Math.round(target.recordDuration)))
        : 30;
    setInfoDraftId(draftId);
    setConfirmDeleteInPopup(false);
    setPopupPlaybackScope(initialScope);
    setPopupDurationInput(String(initialDuration));
    setPopupTempoInput('');
    setPopupResolution(target?.recordResolution === '4k' ? '4k' : '1080p');
    setPopupFps(30);
    setPopupAvantSec(0);
    setSelectedHeaderId('');
    setSelectedFooterId('');
    setCopiedFullText(false);
    setSelectedBlogId('');
    setPublishVisibility('draft');
    setPublishCategories('');
    setUseScheduledPublish(false);
    setScheduledDateTimeInput('');
    setNoteInitialUrl(getStoredDraftNoteUrl(draftId));
    setNoteLinks(null);

    // Load scenario's saved eyecatch image on demand
    const seq = ++eyecatchLoadSeqRef.current;
    setEyecatch(null);
    setEyecatchError(null);
    setIncludeEyecatchInPost(true);
    setIsLoadingEyecatch(true);
    void draftRepository
      .getDocumentEyecatch(draftId)
      .then((res) => {
        if (eyecatchLoadSeqRef.current !== seq) return;
        setEyecatchTableAvailable(res.available);
        setEyecatch(res.eyecatch);
      })
      .catch((err: unknown) => {
        if (eyecatchLoadSeqRef.current !== seq) return;
        setEyecatchError(
          err instanceof Error ? err.message : 'アイキャッチ画像の取得に失敗しました。'
        );
      })
      .finally(() => {
        if (eyecatchLoadSeqRef.current !== seq) return;
        setIsLoadingEyecatch(false);
      });
  };

  useEffect(() => {
    if (!infoDraft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeInfoPopup();
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!eyecatchTableAvailable) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleSelectEyecatchFile(blob, blob.name || 'pasted-eyecatch.jpg');
            return;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [infoDraft, eyecatchTableAvailable, handleSelectEyecatchFile]);

  const activeCount = useMemo(
    () => drafts.filter((d) => !d.archived).length,
    [drafts]
  );
  const archivedCount = useMemo(
    () => drafts.filter((d) => d.archived).length,
    [drafts]
  );

  const availableAssets = useMemo(() => {
    const set = new Set<string>();
    for (const d of drafts) {
      if (d.assetId) set.add(d.assetId);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [drafts]);

  const visibleDrafts = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const filtered = drafts.filter((d) => {
      const matchesScope = scope === 'archived' ? d.archived : !d.archived;
      if (!matchesScope) return false;
      if (assetFilter !== 'ALL' && d.assetId !== assetFilter) return false;
      if (!trimmed) return true;
      return (
        d.title.toLowerCase().includes(trimmed) ||
        d.assetId.toLowerCase().includes(trimmed)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'assetId') {
        cmp = a.assetId.localeCompare(b.assetId, 'ja');
      } else if (sortKey === 'title') {
        cmp = a.title.localeCompare(b.title, 'ja');
      } else if (sortKey === 'createdAt') {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else {
        cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [drafts, scope, assetFilter, query, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'assetId' || key === 'title' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-teal-700" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-teal-700" />
    );
  };

  const handleArchiveClick = async (draft: EditorDraft) => {
    const ok = await onToggleArchive(draft.id, true);
    if (ok !== false) {
      setLastArchivedInfo({ id: draft.id, title: draft.title });
    }
  };

  const handleRestoreClick = async (draftId: string) => {
    const ok = await onToggleArchive(draftId, false);
    if (ok !== false && lastArchivedInfo?.id === draftId) {
      setLastArchivedInfo(null);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            シナリオ一覧
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            一覧 {activeCount} 件 · アーカイブ {archivedCount} 件
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefreshDrafts}
            disabled={isLoadingDrafts}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingDrafts ? 'animate-spin' : ''}`} />
            <span>一覧を更新</span>
          </button>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>新規作成</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs (一覧 / アーカイブ) + Search & Asset Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start"
          role="tablist"
          aria-label="表示切替"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'active'}
            onClick={() => {
              setScope('active');
              closeInfoPopup();
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'active'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>一覧</span>
            <span className="text-slate-400 font-normal">({activeCount})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={scope === 'archived'}
            onClick={() => {
              setScope('archived');
              closeInfoPopup();
              setLastArchivedInfo(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'archived'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Archive className="w-4 h-4" />
            <span>アーカイブ</span>
            <span className="text-slate-400 font-normal">({archivedCount})</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="タイトル・アセット名で検索"
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
            />
          </div>

          <select
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            aria-label="アセットで絞り込み"
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:border-teal-700"
          >
            <option value="ALL">すべてのアセット</option>
            {availableAssets.map((assetId) => (
              <option key={assetId} value={assetId}>
                {assetId}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Inline Undo Banner after Archiving */}
      {lastArchivedInfo && scope === 'active' && (
        <div className="px-4 py-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3">
          <span className="truncate">
            「{lastArchivedInfo.title}」をアーカイブしました。
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleRestoreClick(lastArchivedInfo.id)}
              className="font-semibold text-teal-300 hover:text-teal-200 underline cursor-pointer"
            >
              元に戻す
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('archived');
                setLastArchivedInfo(null);
              }}
              className="text-slate-300 hover:text-white underline cursor-pointer"
            >
              アーカイブを見る
            </button>
            <button
              type="button"
              onClick={() => setLastArchivedInfo(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="通知を閉じる"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {draftsError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{draftsError}</span>
          <button
            type="button"
            onClick={onRefreshDrafts}
            className="px-2.5 py-1 font-semibold bg-white border border-red-300 rounded-md hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            再試行
          </button>
        </div>
      )}

      {/* Table / Empty / Loading State */}
      {isLoadingDrafts && drafts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="h-4 w-28 bg-slate-200 rounded" />
              <div className="h-4 flex-1 max-w-sm bg-slate-200 rounded" />
              <div className="h-4 w-32 bg-slate-100 rounded hidden md:block" />
              <div className="h-4 w-32 bg-slate-100 rounded hidden md:block" />
            </div>
          ))}
        </div>
      ) : visibleDrafts.length === 0 ? (
        <div className="py-16 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2">
          {scope === 'archived' ? (
            <>
              <Archive className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                {query || assetFilter !== 'ALL'
                  ? '条件に一致するアーカイブ済みシナリオはありません。'
                  : 'アーカイブされたシナリオはありません。'}
              </p>
              <p className="text-xs text-slate-500">
                一覧からシナリオをアーカイブすると、ここに移動して後から確認・復元できます。
              </p>
            </>
          ) : (
            <>
              <FileText className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                {query || assetFilter !== 'ALL'
                  ? '条件に一致するシナリオが見つかりませんでした。'
                  : '表示するシナリオがありません。'}
              </p>
              {query || assetFilter !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setAssetFilter('ALL');
                  }}
                  className="mt-2 text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                >
                  絞り込みを解除
                </button>
              ) : (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onCreateNew}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>アセットを選んで新規作成</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Desktop / Tablet Structured Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('assetId')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      <span>アセット名</span>
                      {renderSortIcon('assetId')}
                    </button>
                  </th>
                  <th className="py-3 px-2.5 min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => handleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      <span>タイトル</span>
                      {renderSortIcon('title')}
                    </button>
                  </th>
                  <th className="py-3 px-2 text-center whitespace-nowrap">
                    録画
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('createdAt')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      <span>作成日時</span>
                      {renderSortIcon('createdAt')}
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('updatedAt')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      <span>更新日時</span>
                      {renderSortIcon('updatedAt')}
                    </button>
                  </th>
                  <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {visibleDrafts.map((draft) => {
                  const isCurrent = draft.id === activeDraftId;

                  return (
                    <tr
                      key={draft.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-3 text-sm font-medium text-slate-700 whitespace-nowrap">
                        {draft.assetId}
                      </td>
                      <td className="py-3.5 px-2.5 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => onOpenDraft(draft.id)}
                          className="group flex items-center gap-2 text-left max-w-full cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 group-hover:text-teal-800 truncate">
                            {draft.title}
                          </span>
                          {isCurrent && (
                            <span className="text-xs font-medium text-teal-700 shrink-0">
                              編集中
                            </span>
                          )}
                        </button>
                        {draft.recordStatus === 'failed' && draft.recordError && (
                          <p
                            title={draft.recordError}
                            className="mt-0.5 text-[11px] text-red-700 truncate"
                          >
                            録画失敗: {draft.recordError}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-2 text-center whitespace-nowrap">
                        <RecordStatusBadge
                          status={draft.recordStatus}
                          format={draft.recordFormat}
                          iconOnly
                          recordFile={draft.recordFile}
                          recordError={draft.recordError}
                        />
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatFullDateTime(draft.createdAt)}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatFullDateTime(draft.updatedAt)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPlayDraft(draft.id, 'standard')}
                            title="本番環境で再生"
                            aria-label={`${draft.title} を再生`}
                            className="inline-flex items-center justify-center p-1.5 text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlayDraft(draft.id, 'cinema')}
                            title="シネマモードで再生 (?mode=cinema)"
                            aria-label={`${draft.title} をシネマモードで再生`}
                            className="inline-flex items-center justify-center p-1.5 text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Film className="w-3.5 h-3.5" />
                          </button>
                          <RecordQueueButtons
                            status={draft.recordStatus}
                            currentFormat={draft.recordFormat}
                            queueingFormat={queueingRecordFormats[draft.id] ?? null}
                            onQueue={(format) =>
                              onQueueRecording(draft.id, format, {
                                recordMode: 'cinema',
                                durationSec: draft.recordDuration,
                                resolution: draft.recordResolution,
                                fps: 30,
                              })
                            }
                            size="sm"
                            iconOnly
                            allowMultiple={allowMultipleRecordQueue}
                          />

                          {scope === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleArchiveClick(draft)}
                              title="アーカイブへ移動"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              <span>アーカイブ</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRestoreClick(draft.id)}
                              title="一覧へ戻す"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors cursor-pointer"
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" />
                              <span>復元</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openInfoPopup(draft.id)}
                            title="詳細・開く・削除"
                            aria-label={`${draft.title} の詳細と操作を開く`}
                            className="inline-flex items-center justify-center p-1.5 text-slate-600 bg-white border border-slate-200 hover:text-teal-800 hover:bg-teal-50 hover:border-teal-300 rounded-lg transition-colors cursor-pointer"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Card List */}
          <div className="md:hidden divide-y divide-slate-200">
            {visibleDrafts.map((draft) => {
              const isCurrent = draft.id === activeDraftId;

              return (
                <div key={draft.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenDraft(draft.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-600 truncate">
                        {draft.assetId}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-base font-bold text-slate-900 truncate">
                          {draft.title}
                        </span>
                        {isCurrent && (
                          <span className="text-xs font-medium text-teal-700 shrink-0">
                            編集中
                          </span>
                        )}
                      </div>
                    </button>
                    <RecordStatusBadge
                      status={draft.recordStatus}
                      format={draft.recordFormat}
                      iconOnly
                      recordFile={draft.recordFile}
                      recordError={draft.recordError}
                    />
                  </div>

                  {draft.recordStatus === 'failed' && draft.recordError && (
                    <p
                      title={draft.recordError}
                      className="text-xs text-red-700 break-words line-clamp-2"
                    >
                      録画失敗: {draft.recordError}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 tabular-nums">
                    <div>
                      <span className="text-slate-400">作成: </span>
                      <span>{formatFullDateTime(draft.createdAt)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">更新: </span>
                      <span className="text-slate-700">{formatFullDateTime(draft.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onPlayDraft(draft.id, 'standard')}
                      title="本番環境で再生"
                      aria-label={`${draft.title} を再生`}
                      className="inline-flex items-center justify-center p-2 text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayDraft(draft.id, 'cinema')}
                      title="シネマモードで再生 (?mode=cinema)"
                      aria-label={`${draft.title} をシネマモードで再生`}
                      className="inline-flex items-center justify-center p-2 text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      <Film className="w-4 h-4" />
                    </button>
                    <RecordQueueButtons
                      status={draft.recordStatus}
                      currentFormat={draft.recordFormat}
                      queueingFormat={queueingRecordFormats[draft.id] ?? null}
                      onQueue={(format) =>
                        onQueueRecording(draft.id, format, {
                          recordMode: 'cinema',
                          durationSec: draft.recordDuration,
                          resolution: draft.recordResolution,
                          fps: 30,
                        })
                      }
                      size="md"
                      iconOnly
                      allowMultiple={allowMultipleRecordQueue}
                    />
                    {scope === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleArchiveClick(draft)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>アーカイブ</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRestoreClick(draft.id)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg cursor-pointer"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>一覧へ戻す</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInfoPopup(draft.id)}
                      title="詳細・開く・削除"
                      aria-label={`${draft.title} の詳細と操作を開く`}
                      className="inline-flex items-center justify-center p-2 text-slate-600 bg-white border border-slate-200 hover:text-teal-800 hover:bg-teal-50 hover:border-teal-300 rounded-lg transition-colors cursor-pointer"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scenario Info & Actions Popup Modal */}
      {infoDraft && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={closeInfoPopup}
          role="dialog"
          aria-modal="true"
          aria-label={`${infoDraft.title} の詳細と操作`}
        >
          <div
            className="w-full sm:max-w-md max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header & Info */}
            <div className="px-5 pt-5 pb-4 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-teal-900 bg-teal-50 border border-teal-200 px-3 py-1 rounded-lg">
                      {infoDraft.assetId}
                    </span>
                    {infoDraft.id === activeDraftId && (
                      <span className="text-xs font-semibold text-teal-700">編集中</span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug break-words">
                    {infoDraft.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeInfoPopup}
                  aria-label="閉じる"
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <dl className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500 font-medium">作成日時</dt>
                  <dd className="text-slate-900 font-semibold tabular-nums">
                    {formatFullDateTime(infoDraft.createdAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500 font-medium">更新日時</dt>
                  <dd className="text-slate-900 font-semibold tabular-nums">
                    {formatFullDateTime(infoDraft.updatedAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500 font-medium">録画状態</dt>
                  <dd>
                    <RecordStatusBadge
                      status={infoDraft.recordStatus}
                      format={infoDraft.recordFormat}
                      recordFile={infoDraft.recordFile}
                      recordError={infoDraft.recordError}
                    />
                  </dd>
                </div>
                {(infoDraft.recordStatus === 'done' || infoDraft.recordStatus === 'failed') && (
                  <div className="pt-1 border-t border-slate-200">
                    <RecordStatusDetail
                      status={infoDraft.recordStatus}
                      recordFile={infoDraft.recordFile}
                      recordError={infoDraft.recordError}
                    />
                  </div>
                )}
              </dl>

              {/* Playback & Recording Range Options */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="info-popup-playback-scope"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      再生・録画モード
                    </label>
                    <select
                      id="info-popup-playback-scope"
                      value={popupPlaybackScope}
                      onChange={(e) => setPopupPlaybackScope(e.target.value as PlaybackScope)}
                      className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="scenario">シナリオのみ</option>
                      <option value="ending">エンディングのみ</option>
                      <option value="all">両方</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="info-popup-duration"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        エンディング秒数
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="info-popup-duration"
                          type="number"
                          min={5}
                          max={600}
                          step={1}
                          value={popupDurationInput}
                          onChange={(e) => setPopupDurationInput(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                        />
                        <span className="text-xs font-medium text-slate-600 shrink-0">秒</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="info-popup-tempo"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        テンポ
                      </label>
                      <input
                        id="info-popup-tempo"
                        type="number"
                        min={1}
                        max={999}
                        step={1}
                        value={popupTempoInput}
                        onChange={(e) => setPopupTempoInput(e.target.value)}
                        placeholder="空白で未指定"
                        className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:border-teal-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="info-popup-resolution"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        録画解像度
                      </label>
                      <select
                        id="info-popup-resolution"
                        value={popupResolution}
                        onChange={(e) => setPopupResolution(e.target.value as RecordResolution)}
                        className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <option value="1080p">1080p（フルHD）</option>
                        <option value="4k">4K（高精細）</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="info-popup-fps"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        フレームレート
                      </label>
                      <select
                        id="info-popup-fps"
                        value={String(popupFps)}
                        onChange={(e) => setPopupFps(Number(e.target.value) === 60 ? 60 : 30)}
                        className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <option value="30">30fps（標準・高速）</option>
                        <option value="60">60fps（滑らか）</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="info-popup-avant"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      冒頭アバン（フラッシュ導入・黒タイトル省略）
                    </label>
                    <select
                      id="info-popup-avant"
                      disabled={popupPlaybackScope === 'ending'}
                      value={String(effectiveAvantSec)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setPopupAvantSec(v === 5 || v === 8 || v === 15 ? v : 0);
                      }}
                      className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="0">なし（通常開始）</option>
                      <option value="5">5秒アバン（ショート動画おすすめ）</option>
                      <option value="8">8秒アバン（クレジットなし）</option>
                      <option value="15">15秒ティザー導入</option>
                    </select>
                  </div>
                </div>

                {/* Parameter Preview */}
                <div className="text-[11px] font-mono text-slate-500 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 space-y-0.5">
                  <div className="truncate">
                    再生:{' '}
                    {popupPlaybackScope === 'scenario'
                      ? effectiveAvantSec > 0
                        ? `?mode=cinema&avant=${effectiveAvantSec}`
                        : '通常再生（パラメータなし）'
                      : popupPlaybackScope === 'ending'
                        ? `?mode=ending&duration=${parsedPopupDuration}${tmpQuerySuffix}`
                        : `?mode=all&duration=${parsedPopupDuration}${tmpQuerySuffix}${avantQuerySuffix}`}
                  </div>
                  <div className="truncate">
                    録画:{' '}
                    {popupPlaybackScope === 'scenario'
                      ? `?mode=cinema${avantQuerySuffix}`
                      : popupPlaybackScope === 'ending'
                        ? `?mode=ending&duration=${parsedPopupDuration}${tmpQuerySuffix}`
                        : `?mode=all&duration=${parsedPopupDuration}${tmpQuerySuffix}${avantQuerySuffix}`}
                    {' · '}
                    {popupResolution === '4k' ? '4K' : '1080p'} / {popupFps}fps
                  </div>
                </div>

                {/* Play & Cinema Recording Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = infoDraft.id;
                      const mode: PlayerPlaybackMode =
                        popupPlaybackScope === 'scenario'
                          ? effectiveAvantSec > 0
                            ? 'cinema'
                            : 'standard'
                          : popupPlaybackScope;
                      const durationSec = parsedPopupDuration;
                      const tempo = parsedPopupTempo;
                      const avantSec = effectiveAvantSec > 0 ? effectiveAvantSec : undefined;
                      closeInfoPopup();
                      onPlayDraft(targetId, mode, {
                        endingDurationSec: durationSec,
                        endingTempo: tempo,
                        avantDurationSec: avantSec,
                      });
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>再生</span>
                  </button>

                  <RecordQueueButtons
                    status={infoDraft.recordStatus}
                    currentFormat={infoDraft.recordFormat}
                    queueingFormat={queueingRecordFormats[infoDraft.id] ?? null}
                    onQueue={(format) => {
                      const recordMode =
                        popupPlaybackScope === 'ending'
                          ? 'ending'
                          : popupPlaybackScope === 'all'
                            ? 'all'
                            : 'cinema';
                      const queryParams =
                        recordMode === 'ending'
                          ? `mode=ending&duration=${parsedPopupDuration}${tmpQuerySuffix}`
                          : recordMode === 'all'
                            ? `mode=all&duration=${parsedPopupDuration}${tmpQuerySuffix}${avantQuerySuffix}`
                            : `mode=cinema${avantQuerySuffix}`;
                      onQueueRecording(infoDraft.id, format, {
                        recordMode,
                        playbackScope: popupPlaybackScope,
                        durationSec: parsedPopupDuration,
                        resolution: popupResolution,
                        fps: popupFps,
                        tempo: parsedPopupTempo,
                        cinemaMode: recordMode === 'cinema',
                        queryParams,
                      });
                    }}
                    size="md"
                    allowMultiple={allowMultipleRecordQueue}
                  />
                </div>
              </div>

              {/* Full Text Copy & One-Click / Scheduled Blog Publish */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    全文コピー・ブログ投稿
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      closeInfoPopup();
                      onManageTemplates('blogs');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-900 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <FileCode2 className="w-3 h-3" />
                    <span>ヘッダ・ブログ管理</span>
                  </button>
                </div>

                {/* Blog Target Selector (auto-sets Header / Footer / Visibility / Categories) */}
                <div className="space-y-1">
                  <label
                    htmlFor="info-popup-blog-target"
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-600"
                  >
                    <Globe className="w-3 h-3 text-teal-700" />
                    <span>ブログ選択（選択でヘッダ・フッタ自動セット）</span>
                  </label>
                  <select
                    id="info-popup-blog-target"
                    value={selectedBlogId}
                    onChange={(e) => handleSelectBlogTarget(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                  >
                    <option value="">選択しない（コピーのみ）</option>
                    {sortedBlogTargets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.provider === 'note'
                          ? `${b.name}（note · コピー専用）`
                          : `${b.name}（${b.blogId}）`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="info-popup-header-template"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      ヘッダ
                    </label>
                    <select
                      id="info-popup-header-template"
                      value={selectedHeaderId}
                      onChange={(e) => {
                        setSelectedHeaderId(e.target.value);
                        setCopiedFullText(false);
                      }}
                      className="w-full px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="">なし</option>
                      {headerTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="info-popup-footer-template"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      フッタ
                    </label>
                    <select
                      id="info-popup-footer-template"
                      value={selectedFooterId}
                      onChange={(e) => handleSelectFooterTemplate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="">なし</option>
                      {footerTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Scenario Eyecatch Image (persisted per scenario, inserted right after header) */}
                <div className="pt-1 space-y-2 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <ImageIcon className="w-3.5 h-3.5 text-teal-700" />
                      <span>アイキャッチ画像（シナリオ保存・ヘッダ直後に挿入）</span>
                    </span>
                    {eyecatch && (
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        {eyecatch.width && eyecatch.height
                          ? `${eyecatch.width}×${eyecatch.height}`
                          : ''}
                        {eyecatch.sizeBytes
                          ? ` · ${Math.max(1, Math.round(eyecatch.sizeBytes / 1024))} KB`
                          : ''}
                      </span>
                    )}
                  </div>

                  <input
                    ref={eyecatchFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleSelectEyecatchFile(file, file.name);
                      }
                    }}
                  />

                  {!eyecatchTableAvailable ? (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                      PostgreSQL に <code className="font-mono">blog_eyecatch.sql</code> を適用するとシナリオ別のアイキャッチ画像保存が利用できます。
                    </p>
                  ) : isLoadingEyecatch ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                      <span>アイキャッチ画像を読み込み中...</span>
                    </div>
                  ) : eyecatch ? (
                    <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                      <div className="flex items-start gap-3">
                        <img
                          src={eyecatch.imageData}
                          alt={infoDraft.title}
                          className="w-28 h-20 object-cover rounded-md border border-slate-200 bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-700 truncate">
                            {eyecatch.filename}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isSavingEyecatch}
                              onClick={() => eyecatchFileInputRef.current?.click()}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                            >
                              {isSavingEyecatch ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              <span>変更</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSavingEyecatch}
                              onClick={() => void handleDeleteEyecatch()}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>削除</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {isPublishableBlogSelected && (
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer pt-1 border-t border-slate-100">
                          <input
                            type="checkbox"
                            checked={includeEyecatchInPost}
                            onChange={(e) => setIncludeEyecatchInPost(e.target.checked)}
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                          <span>この投稿にアイキャッチ画像を添付する（ヘッダ直後）</span>
                        </label>
                      )}
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (!isSavingEyecatch) eyecatchFileInputRef.current?.click();
                      }}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !isSavingEyecatch) {
                          e.preventDefault();
                          eyecatchFileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragOverEyecatch(true);
                      }}
                      onDragLeave={() => setIsDragOverEyecatch(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragOverEyecatch(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file && file.type.startsWith('image/')) {
                          void handleSelectEyecatchFile(file, file.name);
                        }
                      }}
                      className={`px-3 py-3 rounded-lg border-2 border-dashed text-center transition-colors cursor-pointer ${
                        isDragOverEyecatch
                          ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                          : 'border-slate-300 bg-white hover:border-teal-500 hover:bg-teal-50/30 text-slate-600'
                      }`}
                    >
                      {isSavingEyecatch ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>リサイズ・保存中...</span>
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                            <Upload className="w-3.5 h-3.5 text-teal-700" />
                            <span>クリックで選択 / ドロップ / Ctrl+V で貼り付け</span>
                          </p>
                          <p className="text-[10px] text-slate-500">
                            最大 1280px の JPEG に自動軽量化してシナリオへ保存されます
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {eyecatchError && (
                    <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                      {eyecatchError}
                    </p>
                  )}
                </div>

                {/* Note Embedded Link Generator & Placeholder Auto-Substitution */}
                {selectedBlogTarget?.provider === 'note' && (
                  <div className="pt-2 space-y-2.5 border-t border-slate-200">
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-950">
                          <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>note 再生リンク生成（{playerTarget.label} 連動）</span>
                        </span>
                        <span className="text-[10px] font-mono text-emerald-800 bg-white/80 border border-emerald-200 px-1.5 py-0.5 rounded">
                          予約文字: {PLAY_URL_PLACEHOLDER}
                        </span>
                      </div>

                      <EmbedLinkGeneratorFrame
                        playerTarget={playerTarget}
                        compact={true}
                        initialArticleUrl={noteInitialUrl}
                        onLinksChange={handleNoteLinksChange}
                      />

                      {/* Live Placeholder Substitution Feedback */}
                      {detectedLinkPlaceholders.length > 0 ? (
                        placeholderSubStatus.replacedTokens.length > 0 &&
                        placeholderSubStatus.unresolvedTokens.length === 0 ? (
                          <div className="bg-white border border-emerald-300 rounded-lg px-2.5 py-2 space-y-1">
                            <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>
                                ヘッダ・フッタの{' '}
                                <code className="font-mono bg-emerald-50 px-1 rounded">
                                  {placeholderSubStatus.replacedTokens.join(' / ')}
                                </code>{' '}
                                に自動代入済み（「全文コピー」に反映されます）
                              </span>
                            </p>
                            {noteLinks?.richCardUrl && (
                              <p className="text-[10px] font-mono text-slate-500 break-all line-clamp-2">
                                代入URL: {noteLinks.richCardUrl}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                            ヘッダ・フッタの{' '}
                            <code className="font-mono font-bold">
                              {placeholderSubStatus.unresolvedTokens.join(' / ')}
                            </code>{' '}
                            が未代入です。上の欄に note の下書きURL を貼り付けると自動で代入されます。
                          </p>
                        )
                      ) : (
                        <p className="text-[10.5px] text-slate-600 bg-white/80 border border-slate-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                          ヒント：ヘッダやフッタに{' '}
                          <code className="font-mono font-bold text-teal-800">
                            {PLAY_URL_PLACEHOLDER}
                          </code>{' '}
                          を入れておくと、ここで生成したリッチカード用URLが「全文コピー」時に自動代入されます。
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Publish options when a publishable blog is selected */}
                {isPublishableBlogSelected && (
                  <div className="pt-1 space-y-2.5 border-t border-slate-200">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="info-popup-visibility"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          公開設定
                        </label>
                        <select
                          id="info-popup-visibility"
                          value={publishVisibility}
                          onChange={(e) => setPublishVisibility(e.target.value as BlogVisibility)}
                          className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                        >
                          <option value="draft">下書き保存</option>
                          <option value="publish">公開投稿</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="info-popup-categories"
                          className="block text-[11px] font-semibold text-slate-600"
                        >
                          カテゴリ（カンマ区切り）
                        </label>
                        <input
                          id="info-popup-categories"
                          type="text"
                          value={publishCategories}
                          onChange={(e) => setPublishCategories(e.target.value)}
                          placeholder="任意"
                          className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                        />
                      </div>
                    </div>

                    {selectedBlogTarget?.provider === 'hatena' &&
                      hatenaFooterExtraction.categories.length > 0 && (
                        <p className="text-[11px] text-teal-900 bg-teal-50/80 border border-teal-200 rounded-lg px-2.5 py-1.5">
                          フッタ最終行からカテゴリ（{hatenaFooterExtraction.categories.length}件）を取り込みました。はてなブログ投稿時の本文からは最終行を自動で除外します。
                        </p>
                      )}

                    <div className="space-y-1.5">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={useScheduledPublish}
                          onChange={(e) => setUseScheduledPublish(e.target.checked)}
                          className="w-3.5 h-3.5 accent-teal-700 cursor-pointer"
                        />
                        <CalendarClock className="w-3.5 h-3.5 text-teal-700" />
                        <span>日時を指定して予約投稿する</span>
                      </label>

                      {useScheduledPublish && (
                        <input
                          type="datetime-local"
                          value={scheduledDateTimeInput}
                          onChange={(e) => setScheduledDateTimeInput(e.target.value)}
                          aria-label="予約投稿日時"
                          className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Copy & Publish CTA Row */}
                <div className={isPublishableBlogSelected ? 'grid grid-cols-2 gap-2' : ''}>
                  <button
                    type="button"
                    onClick={() => void handleCopyFullText()}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      copiedFullText
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {copiedFullText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>コピー完了</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>全文コピー</span>
                      </>
                    )}
                  </button>

                  {isPublishableBlogSelected && (
                    <button
                      type="button"
                      disabled={
                        isSubmittingPublish ||
                        (useScheduledPublish && !scheduledDateTimeInput)
                      }
                      onClick={() => void handlePublishSubmit()}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:bg-slate-300 disabled:text-slate-500 ${
                        publishVisibility === 'publish'
                          ? 'bg-teal-700 hover:bg-teal-800'
                          : 'bg-slate-800 hover:bg-slate-900'
                      }`}
                    >
                      {isSubmittingPublish ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : useScheduledPublish ? (
                        <CalendarClock className="w-3.5 h-3.5" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isSubmittingPublish
                          ? '送信中...'
                          : useScheduledPublish
                            ? '予約投稿する'
                            : publishVisibility === 'publish'
                              ? '公開投稿'
                              : '下書き投稿'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Recent Publish Jobs for this Scenario */}
                {infoDraftPublishJobs.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>最近の投稿履歴</span>
                      <button
                        type="button"
                        onClick={() => {
                          closeInfoPopup();
                          onManageTemplates('publish-jobs');
                        }}
                        className="text-teal-700 hover:underline font-medium cursor-pointer"
                      >
                        すべて見る
                      </button>
                    </div>
                    {infoDraftPublishJobs.map((job) => {
                      const target = blogTargets.find((b) => b.id === job.blogTargetId) ?? null;
                      const resolvedLink =
                        job.status === 'done' ? resolvePublishJobLink(job, target) : null;
                      return (
                      <div
                        key={job.id}
                        className="text-[11px] flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2 py-1"
                      >
                        <span className="truncate text-slate-700">
                          <strong>{job.blogName}</strong> ·{' '}
                          {job.status === 'done'
                            ? job.visibility === 'publish'
                              ? '公開済み'
                              : '下書き済み'
                            : job.status === 'queued'
                              ? job.scheduledAt
                                ? `予約 ${formatFullDateTime(job.scheduledAt)}`
                                : '投稿待ち'
                              : job.status === 'publishing'
                                ? '投稿中'
                                : job.status === 'failed'
                                  ? '失敗'
                                  : '取消'}
                        </span>
                        {resolvedLink && (
                          <div className="flex items-center gap-2 shrink-0">
                            {!resolvedLink.isEditUrl && onOpenShareLinkModal && (
                              <button
                                type="button"
                                onClick={() => onOpenShareLinkModal(resolvedLink.url)}
                                title="この公開URLからビジュノベ再生リンクを生成"
                                className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline font-semibold cursor-pointer"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>再生リンク</span>
                              </button>
                            )}
                            <a
                              href={resolvedLink.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-teal-700 hover:underline font-semibold shrink-0"
                            >
                              <span>{resolvedLink.label}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Single-Row Simple Actions: Open & Delete */}
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 shrink-0">
              {confirmDeleteInPopup ? (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-red-800 text-center">
                    完全に削除しますか？（取り消せません）
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteInPopup(false)}
                      className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = infoDraft.id;
                        if (lastArchivedInfo?.id === targetId) {
                          setLastArchivedInfo(null);
                        }
                        closeInfoPopup();
                        onDeleteDraft(targetId);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>削除確定</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = infoDraft.id;
                      closeInfoPopup();
                      onOpenDraft(targetId);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>開く</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteInPopup(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>削除</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
