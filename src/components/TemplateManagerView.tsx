/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BgmTrack,
  BlogContentMode,
  BlogProvider,
  BlogTarget,
  BlogVisibility,
  PublishJob,
  SaveBlogTargetInput,
  SaveTiktokAccountInput,
  SaveYoutubeChannelInput,
  SaveYoutubePresetInput,
  ScriptTemplate,
  ScriptTemplateKind,
  TiktokAccount,
  YoutubeChannel,
  YoutubePreset,
  YoutubeVisibility,
} from '../types';
import {
  buildPlayerLaunchLinkTag,
  PlayerTargetConfig,
} from '../services/githubScenarioSync';
import { resolvePublishJobLink } from '../utils/blogLinks';
import {
  PLAY_URL_PLACEHOLDER,
  PLAYBACK_LINK_PLACEHOLDERS,
} from '../utils/templatePlaceholders';
import { formatBgmTrackDisplayName } from '../utils/bgmGroups';
import { parseYoutubeTags } from '../utils/youtubeTags';
import BgmSelectOptions from './BgmSelectOptions';
import { YOUTUBE_CATEGORY_OPTIONS } from './YoutubeUploadModal';
import {
  AlertCircle,
  Bookmark,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  Link as LinkIcon,
  Loader2,
  Lock,
  Music,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Volume2,
  X,
  XCircle,
  Youtube,
} from 'lucide-react';

export type TemplateManagerTab = 'header' | 'footer' | 'blogs' | 'youtube' | 'tiktok' | 'publish-jobs';

interface TemplateManagerViewProps {
  templates: ScriptTemplate[];
  isTableAvailable: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  blogTargets: BlogTarget[];
  isBlogTableAvailable: boolean;
  publishJobs: PublishJob[];
  isPublishTableAvailable: boolean;
  youtubeChannels: YoutubeChannel[];
  isYoutubeTableAvailable: boolean;
  youtubePresets: YoutubePreset[];
  isYoutubePresetTableAvailable: boolean;
  bgmTracks: BgmTrack[];
  tiktokAccounts: TiktokAccount[];
  isTiktokTableAvailable: boolean;
  blogErrorMessage: string | null;
  playerTarget: PlayerTargetConfig;
  initialTab?: TemplateManagerTab;
  onRefresh: () => void;
  onCreateTemplate: (input: {
    kind: ScriptTemplateKind;
    name: string;
    content: string;
    sortOrder: number;
  }) => Promise<boolean>;
  onUpdateTemplate: (
    id: string,
    patch: { name: string; content: string; sortOrder: number }
  ) => Promise<boolean>;
  onDeleteTemplate: (id: string) => Promise<boolean>;
  onSaveBlogTarget: (input: SaveBlogTargetInput) => Promise<boolean>;
  onDeleteBlogTarget: (id: string) => Promise<boolean>;
  onSaveYoutubeChannel: (input: SaveYoutubeChannelInput) => Promise<boolean>;
  onDeleteYoutubeChannel: (id: string) => Promise<boolean>;
  onSaveYoutubePreset: (input: SaveYoutubePresetInput) => Promise<YoutubePreset | null>;
  onDeleteYoutubePreset: (id: string) => Promise<boolean>;
  onSaveTiktokAccount: (input: SaveTiktokAccountInput) => Promise<boolean>;
  onDeleteTiktokAccount: (id: string) => Promise<boolean>;
  onCancelPublishJob: (jobId: string) => Promise<boolean>;
  onDeletePublishJob: (jobId: string) => Promise<boolean>;
  onOpenDocument: (documentId: string) => void;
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

function normalizeHatenaId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // e.g. "id:towaz" or "@towaz"
  const withoutPrefix = trimmed.replace(/^(?:id:|@)/i, '').trim();
  // e.g. "https://blog.hatena.ne.jp/towaz/..." or "https://profile.hatena.ne.jp/towaz/"
  const hatenaUrlMatch = withoutPrefix.match(
    /^https?:\/\/(?:blog|profile)\.hatena\.ne\.jp\/([^/?#]+)/i
  );
  if (hatenaUrlMatch) return hatenaUrlMatch[1];
  return withoutPrefix.replace(/^\/+|\/+$/g, '');
}

function normalizeHatenaBlogId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // e.g. "https://blog.hatena.ne.jp/towaz/towaz.hatenablog.com/atom"
  const atomMatch = trimmed.match(/^https?:\/\/blog\.hatena\.ne\.jp\/[^/?#]+\/([^/?#]+)/i);
  if (atomMatch) return atomMatch[1];
  // e.g. "https://towaz.hatenablog.com/" or "towaz.hatenablog.com/entry/..."
  const withoutScheme = trimmed.replace(/^https?:\/\//i, '');
  const hostOnly = withoutScheme.split(/[/?#]/)[0] || '';
  return hostOnly.trim();
}

function normalizeHatenaEndpointUrl(raw: string, hatenaId: string, blogId: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Guard against broken double-scheme URLs like "https://blog.hatena.ne.jp/id/https://..."
  if (/https?:\/\/.+https?:\/\//i.test(trimmed)) {
    return hatenaId && blogId
      ? `https://blog.hatena.ne.jp/${hatenaId}/${blogId}/atom/entry`
      : '';
  }
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  // Hatena Blog settings page displays Root Endpoint ending with "/atom"
  if (/\/atom$/i.test(withoutTrailingSlash)) {
    return `${withoutTrailingSlash}/entry`;
  }
  return withoutTrailingSlash;
}

const CONTENT_MODE_LABELS: Record<BlogContentMode, string> = {
  'html-wysiwyg': '見たままモード（改行をHTML整形）',
  plain: 'はてな記法 / Markdown（プレーン）',
  'html-raw': 'HTMLそのまま送信',
};

export default function TemplateManagerView({
  templates,
  isTableAvailable,
  isLoading,
  errorMessage,
  blogTargets,
  isBlogTableAvailable,
  publishJobs,
  isPublishTableAvailable,
  youtubeChannels,
  isYoutubeTableAvailable,
  youtubePresets,
  isYoutubePresetTableAvailable,
  bgmTracks,
  tiktokAccounts,
  isTiktokTableAvailable,
  blogErrorMessage,
  playerTarget,
  initialTab = 'header',
  onRefresh,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onSaveBlogTarget,
  onDeleteBlogTarget,
  onSaveYoutubeChannel,
  onDeleteYoutubeChannel,
  onSaveYoutubePreset,
  onDeleteYoutubePreset,
  onSaveTiktokAccount,
  onDeleteTiktokAccount,
  onCancelPublishJob,
  onDeletePublishJob,
  onOpenDocument,
}: TemplateManagerViewProps) {
  const [activeTab, setActiveTab] = useState<TemplateManagerTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Header/Footer editor state
  const [editingTplId, setEditingTplId] = useState<string | 'new' | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplContent, setTplContent] = useState('');
  const [tplSortOrder, setTplSortOrder] = useState('0');
  const [isSavingTpl, setIsSavingTpl] = useState(false);
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);

  // Blog Target editor state
  const [editingBlogId, setEditingBlogId] = useState<string | 'new' | null>(null);
  const [blogProvider, setBlogProvider] = useState<BlogProvider>('hatena');
  const [blogName, setBlogName] = useState('');
  const [blogHatenaId, setBlogHatenaId] = useState('');
  const [blogDomainId, setBlogDomainId] = useState('');
  const [blogEndpointUrl, setBlogEndpointUrl] = useState('');
  const [blogContentMode, setBlogContentMode] = useState<BlogContentMode>('html-wysiwyg');
  const [blogHeaderId, setBlogHeaderId] = useState('');
  const [blogFooterId, setBlogFooterId] = useState('');
  const [blogVisibility, setBlogVisibility] = useState<BlogVisibility>('draft');
  const [blogCategories, setBlogCategories] = useState('');
  const [blogApiKey, setBlogApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [blogSortOrder, setBlogSortOrder] = useState('0');
  const [isSavingBlog, setIsSavingBlog] = useState(false);
  const [confirmDeleteBlogId, setConfirmDeleteBlogId] = useState<string | null>(null);

  // YouTube Channel editor state
  const [editingYtId, setEditingYtId] = useState<string | 'new' | null>(null);
  const [ytName, setYtName] = useState('');
  const [ytClientId, setYtClientId] = useState('');
  const [ytClientSecret, setYtClientSecret] = useState('');
  const [ytRefreshToken, setYtRefreshToken] = useState('');
  const [showYtSecrets, setShowYtSecrets] = useState(false);
  const [ytDescription, setYtDescription] = useState('');
  const [ytTags, setYtTags] = useState('');
  const [ytCategoryId, setYtCategoryId] = useState('24');
  const [ytVisibility, setYtVisibility] = useState<YoutubeVisibility>('private');
  const [ytMadeForKids, setYtMadeForKids] = useState(false);
  const [ytSortOrder, setYtSortOrder] = useState('0');
  const [isSavingYt, setIsSavingYt] = useState(false);
  const [confirmDeleteYtId, setConfirmDeleteYtId] = useState<string | null>(null);

  // YouTube Preset editor state
  const [editingYtPresetId, setEditingYtPresetId] = useState<string | 'new' | null>(null);
  const [ytPresetName, setYtPresetName] = useState('');
  const [ytPresetDesc, setYtPresetDesc] = useState('');
  const [ytPresetTags, setYtPresetTags] = useState('');
  const [ytPresetCategoryId, setYtPresetCategoryId] = useState('');
  const [ytPresetVisibility, setYtPresetVisibility] = useState<'' | YoutubeVisibility>('');
  const [ytPresetBgmFilename, setYtPresetBgmFilename] = useState('');
  const [ytPresetBgmVolume, setYtPresetBgmVolume] = useState<number>(50);
  const [ytPresetEdBgmFilename, setYtPresetEdBgmFilename] = useState('');
  const [ytPresetEdBgmVolume, setYtPresetEdBgmVolume] = useState<number>(60);
  const [ytPresetSortOrder, setYtPresetSortOrder] = useState('0');
  const [isSavingYtPreset, setIsSavingYtPreset] = useState(false);
  const [confirmDeleteYtPresetId, setConfirmDeleteYtPresetId] = useState<string | null>(null);

  // TikTok Account editor state
  const [editingTtId, setEditingTtId] = useState<string | 'new' | null>(null);
  const [ttName, setTtName] = useState('');
  const [ttClientKey, setTtClientKey] = useState('');
  const [ttClientSecret, setTtClientSecret] = useState('');
  const [ttRefreshToken, setTtRefreshToken] = useState('');
  const [showTtSecrets, setShowTtSecrets] = useState(false);
  const [ttSortOrder, setTtSortOrder] = useState('0');
  const [isSavingTt, setIsSavingTt] = useState(false);
  const [confirmDeleteTtId, setConfirmDeleteTtId] = useState<string | null>(null);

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

  const templateNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of templates) map.set(t.id, t.name);
    return map;
  }, [templates]);

  const activeKind: ScriptTemplateKind = activeTab === 'footer' ? 'footer' : 'header';
  const visibleTemplates = activeKind === 'header' ? headerTemplates : footerTemplates;

  const sortedBlogTargets = useMemo(
    () =>
      [...blogTargets].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [blogTargets]
  );

  const blogTargetById = useMemo(() => {
    const map = new Map<string, BlogTarget>();
    for (const target of blogTargets) map.set(target.id, target);
    return map;
  }, [blogTargets]);

  const activePublishCount = useMemo(
    () => publishJobs.filter((j) => j.status === 'queued' || j.status === 'publishing').length,
    [publishJobs]
  );

  // --- Template Handlers ---
  const openCreateTpl = () => {
    setEditingTplId('new');
    setTplName('');
    setTplContent('');
    setTplSortOrder(String(visibleTemplates.length * 10));
    setConfirmDeleteTplId(null);
  };

  const openEditTpl = (tpl: ScriptTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplContent(tpl.content);
    setTplSortOrder(String(tpl.sortOrder));
    setConfirmDeleteTplId(null);
  };

  const closeTplForm = () => {
    setEditingTplId(null);
    setTplName('');
    setTplContent('');
    setTplSortOrder('0');
  };

  const handleSubmitTpl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || isSavingTpl) return;
    setIsSavingTpl(true);
    const parsedOrder = Number(tplSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;
    try {
      const ok =
        editingTplId === 'new'
          ? await onCreateTemplate({
              kind: activeKind,
              name: tplName.trim(),
              content: tplContent,
              sortOrder,
            })
          : editingTplId
            ? await onUpdateTemplate(editingTplId, {
                name: tplName.trim(),
                content: tplContent,
                sortOrder,
              })
            : false;
      if (ok) closeTplForm();
    } finally {
      setIsSavingTpl(false);
    }
  };

  // --- Blog Target Handlers ---
  const openCreateBlog = () => {
    setEditingBlogId('new');
    setBlogProvider('hatena');
    setBlogName('');
    setBlogHatenaId('');
    setBlogDomainId('');
    setBlogEndpointUrl('');
    setBlogContentMode('html-wysiwyg');
    setBlogHeaderId('');
    setBlogFooterId('');
    setBlogVisibility('draft');
    setBlogCategories('');
    setBlogApiKey('');
    setShowApiKey(false);
    setBlogSortOrder(String(sortedBlogTargets.length * 10));
    setConfirmDeleteBlogId(null);
  };

  const openEditBlog = (target: BlogTarget) => {
    const cleanHatenaId = normalizeHatenaId(target.hatenaId);
    const cleanBlogId = normalizeHatenaBlogId(target.blogId);
    const defaultEndpoint =
      cleanHatenaId && cleanBlogId
        ? `https://blog.hatena.ne.jp/${cleanHatenaId}/${cleanBlogId}/atom/entry`
        : '';
    const cleanEndpoint = normalizeHatenaEndpointUrl(target.endpointUrl, cleanHatenaId, cleanBlogId);
    setEditingBlogId(target.id);
    setBlogProvider(target.provider);
    setBlogName(target.name);
    setBlogHatenaId(cleanHatenaId);
    setBlogDomainId(cleanBlogId);
    setBlogEndpointUrl(cleanEndpoint === defaultEndpoint ? '' : cleanEndpoint);
    setBlogContentMode(target.contentMode);
    setBlogHeaderId(target.defaultHeaderId || '');
    setBlogFooterId(target.defaultFooterId || '');
    setBlogVisibility(target.defaultVisibility);
    setBlogCategories(target.defaultCategories);
    setBlogApiKey('');
    setShowApiKey(false);
    setBlogSortOrder(String(target.sortOrder));
    setConfirmDeleteBlogId(null);
  };

  const closeBlogForm = () => {
    setEditingBlogId(null);
    setBlogApiKey('');
    setShowApiKey(false);
  };

  const normalizedHatenaIdPreview = normalizeHatenaId(blogHatenaId);
  const normalizedBlogIdPreview = normalizeHatenaBlogId(blogDomainId);
  const normalizedEndpointPreview =
    normalizeHatenaEndpointUrl(
      blogEndpointUrl,
      normalizedHatenaIdPreview,
      normalizedBlogIdPreview
    ) ||
    (normalizedHatenaIdPreview && normalizedBlogIdPreview
      ? `https://blog.hatena.ne.jp/${normalizedHatenaIdPreview}/${normalizedBlogIdPreview}/atom/entry`
      : '');

  const editingBlogTarget =
    editingBlogId && editingBlogId !== 'new' ? blogTargetById.get(editingBlogId) || null : null;
  const isNoteBlogForm = blogProvider === 'note';
  const needsHatenaApiKey =
    blogProvider === 'hatena' &&
    (editingBlogId === 'new' || !editingBlogTarget?.hasCredentials);

  const handleSubmitBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blogName.trim() || isSavingBlog) return;

    const parsedOrder = Number(blogSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;

    if (blogProvider === 'note') {
      setIsSavingBlog(true);
      try {
        const ok = await onSaveBlogTarget({
          id: editingBlogId === 'new' ? null : editingBlogId,
          name: blogName.trim(),
          provider: 'note',
          hatenaId: '',
          blogId: '',
          endpointUrl: '',
          contentMode: 'plain',
          defaultHeaderId: blogHeaderId || null,
          defaultFooterId: blogFooterId || null,
          defaultVisibility: 'draft',
          defaultCategories: '',
          sortOrder,
        });
        if (ok) closeBlogForm();
      } finally {
        setIsSavingBlog(false);
      }
      return;
    }

    const cleanHatenaId = normalizeHatenaId(blogHatenaId);
    const cleanBlogId = normalizeHatenaBlogId(blogDomainId);
    const cleanEndpointUrl = normalizeHatenaEndpointUrl(
      blogEndpointUrl,
      cleanHatenaId,
      cleanBlogId
    );
    if (!cleanHatenaId || !cleanBlogId) return;
    if (needsHatenaApiKey && !blogApiKey.trim()) return;

    setBlogHatenaId(cleanHatenaId);
    setBlogDomainId(cleanBlogId);
    setBlogEndpointUrl(cleanEndpointUrl);

    setIsSavingBlog(true);
    try {
      const ok = await onSaveBlogTarget({
        id: editingBlogId === 'new' ? null : editingBlogId,
        name: blogName.trim(),
        provider: 'hatena',
        hatenaId: cleanHatenaId,
        blogId: cleanBlogId,
        endpointUrl: cleanEndpointUrl,
        contentMode: blogContentMode,
        defaultHeaderId: blogHeaderId || null,
        defaultFooterId: blogFooterId || null,
        defaultVisibility: blogVisibility,
        defaultCategories: blogCategories.trim(),
        apiKey: blogApiKey.trim() || undefined,
        sortOrder,
      });
      if (ok) closeBlogForm();
    } finally {
      setIsSavingBlog(false);
    }
  };

  const sortedYoutubeChannels = useMemo(
    () =>
      [...youtubeChannels].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [youtubeChannels]
  );

  const openCreateYt = () => {
    setEditingYtId('new');
    setYtName('');
    setYtClientId('');
    setYtClientSecret('');
    setYtRefreshToken('');
    setShowYtSecrets(false);
    setYtDescription('');
    setYtTags('');
    setYtCategoryId('24');
    setYtVisibility('private');
    setYtMadeForKids(false);
    setYtSortOrder(String(sortedYoutubeChannels.length * 10));
    setConfirmDeleteYtId(null);
  };

  const openEditYt = (ch: YoutubeChannel) => {
    setEditingYtId(ch.id);
    setYtName(ch.name);
    setYtClientId('');
    setYtClientSecret('');
    setYtRefreshToken('');
    setShowYtSecrets(false);
    setYtDescription(ch.defaultDescription);
    setYtTags(ch.defaultTags);
    setYtCategoryId(ch.defaultCategoryId || '24');
    setYtVisibility(ch.defaultVisibility);
    setYtMadeForKids(ch.defaultMadeForKids);
    setYtSortOrder(String(ch.sortOrder));
    setConfirmDeleteYtId(null);
  };

  const closeYtForm = () => {
    setEditingYtId(null);
    setYtClientId('');
    setYtClientSecret('');
    setYtRefreshToken('');
    setShowYtSecrets(false);
  };

  const handleSubmitYt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytName.trim() || isSavingYt) return;
    if (
      editingYtId === 'new' &&
      (!ytClientId.trim() || !ytClientSecret.trim() || !ytRefreshToken.trim())
    ) {
      return;
    }

    setIsSavingYt(true);
    const parsedOrder = Number(ytSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;
    try {
      const ok = await onSaveYoutubeChannel({
        id: editingYtId === 'new' ? null : editingYtId,
        name: ytName.trim(),
        defaultDescription: ytDescription,
        defaultTags: ytTags.trim(),
        defaultCategoryId: ytCategoryId,
        defaultVisibility: ytVisibility,
        defaultMadeForKids: ytMadeForKids,
        clientId: ytClientId.trim() || undefined,
        clientSecret: ytClientSecret.trim() || undefined,
        refreshToken: ytRefreshToken.trim() || undefined,
        sortOrder,
      });
      if (ok) closeYtForm();
    } finally {
      setIsSavingYt(false);
    }
  };

  const sortedYoutubePresets = useMemo(
    () =>
      [...youtubePresets].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [youtubePresets]
  );

  const bgmTrackByFilename = useMemo(() => {
    const map = new Map<string, BgmTrack>();
    for (const track of bgmTracks) map.set(track.filename, track);
    return map;
  }, [bgmTracks]);

  const ytPresetParsedTags = useMemo(() => parseYoutubeTags(ytPresetTags), [ytPresetTags]);

  const openCreateYtPreset = () => {
    setEditingYtPresetId('new');
    setYtPresetName('');
    setYtPresetDesc('');
    setYtPresetTags('');
    setYtPresetCategoryId('');
    setYtPresetVisibility('');
    setYtPresetBgmFilename('');
    setYtPresetBgmVolume(50);
    setYtPresetEdBgmFilename('');
    setYtPresetEdBgmVolume(60);
    setYtPresetSortOrder(String(sortedYoutubePresets.length * 10));
    setConfirmDeleteYtPresetId(null);
  };

  const openEditYtPreset = (preset: YoutubePreset) => {
    setEditingYtPresetId(preset.id);
    setYtPresetName(preset.name);
    setYtPresetDesc(preset.description);
    setYtPresetTags(preset.tags);
    setYtPresetCategoryId(preset.categoryId || '');
    setYtPresetVisibility(preset.visibility || '');
    setYtPresetBgmFilename(preset.bgmFilename || '');
    setYtPresetBgmVolume(preset.bgmVolume ?? 50);
    setYtPresetEdBgmFilename(preset.edBgmFilename || '');
    setYtPresetEdBgmVolume(preset.edBgmVolume ?? 60);
    setYtPresetSortOrder(String(preset.sortOrder));
    setConfirmDeleteYtPresetId(null);
  };

  const closeYtPresetForm = () => {
    setEditingYtPresetId(null);
  };

  const handleSubmitYtPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytPresetName.trim() || isSavingYtPreset) return;
    setIsSavingYtPreset(true);
    const parsedOrder = Number(ytPresetSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;
    try {
      const saved = await onSaveYoutubePreset({
        id: editingYtPresetId === 'new' ? null : editingYtPresetId,
        name: ytPresetName.trim(),
        description: ytPresetDesc,
        tags: ytPresetTags.trim(),
        categoryId: ytPresetCategoryId || null,
        visibility: ytPresetVisibility || null,
        bgmFilename: ytPresetBgmFilename || null,
        bgmVolume: ytPresetBgmFilename ? ytPresetBgmVolume : null,
        edBgmFilename: ytPresetEdBgmFilename || null,
        edBgmVolume: ytPresetEdBgmFilename ? ytPresetEdBgmVolume : null,
        sortOrder,
      });
      if (saved) closeYtPresetForm();
    } finally {
      setIsSavingYtPreset(false);
    }
  };

  const sortedTiktokAccounts = useMemo(
    () =>
      [...tiktokAccounts].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [tiktokAccounts]
  );

  const openCreateTt = () => {
    setEditingTtId('new');
    setTtName('');
    setTtClientKey('');
    setTtClientSecret('');
    setTtRefreshToken('');
    setShowTtSecrets(false);
    setTtSortOrder(String(sortedTiktokAccounts.length * 10));
    setConfirmDeleteTtId(null);
  };

  const openEditTt = (acc: TiktokAccount) => {
    setEditingTtId(acc.id);
    setTtName(acc.name);
    setTtClientKey('');
    setTtClientSecret('');
    setTtRefreshToken('');
    setShowTtSecrets(false);
    setTtSortOrder(String(acc.sortOrder));
    setConfirmDeleteTtId(null);
  };

  const closeTtForm = () => {
    setEditingTtId(null);
    setTtClientKey('');
    setTtClientSecret('');
    setTtRefreshToken('');
    setShowTtSecrets(false);
  };

  const handleSubmitTt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ttName.trim() || isSavingTt) return;
    if (
      editingTtId === 'new' &&
      (!ttClientKey.trim() || !ttClientSecret.trim() || !ttRefreshToken.trim())
    ) {
      return;
    }

    setIsSavingTt(true);
    const parsedOrder = Number(ttSortOrder);
    const sortOrder = Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : 0;
    try {
      const ok = await onSaveTiktokAccount({
        id: editingTtId === 'new' ? null : editingTtId,
        name: ttName.trim(),
        clientKey: ttClientKey.trim() || undefined,
        clientSecret: ttClientSecret.trim() || undefined,
        refreshToken: ttRefreshToken.trim() || undefined,
        sortOrder,
      });
      if (ok) closeTtForm();
    } finally {
      setIsSavingTt(false);
    }
  };

  const kindLabel = activeKind === 'header' ? 'ヘッダ' : 'フッタ';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="w-6 h-6 text-teal-700 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              ヘッダ・フッタ・ブログ連携
            </h1>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            ヘッダ {headerTemplates.length} 件 · フッタ {footerTemplates.length} 件 · ブログ {blogTargets.length} 件 · YouTube {youtubeChannels.length} 件（プリセット {youtubePresets.length} 件） · TikTok {tiktokAccounts.length} 件 · 投稿履歴 {publishJobs.length} 件
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>更新</span>
          </button>

          {(activeTab === 'header' || activeTab === 'footer') && (
            <button
              type="button"
              onClick={openCreateTpl}
              disabled={!isTableAvailable}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{kindLabel}を追加</span>
            </button>
          )}

          {activeTab === 'blogs' && (
            <button
              type="button"
              onClick={openCreateBlog}
              disabled={!isBlogTableAvailable}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>ブログを登録</span>
            </button>
          )}

          {activeTab === 'youtube' && (
            <button
              type="button"
              onClick={openCreateYt}
              disabled={!isYoutubeTableAvailable}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>YouTube チャンネルを登録</span>
            </button>
          )}

          {activeTab === 'tiktok' && (
            <button
              type="button"
              onClick={openCreateTt}
              disabled={!isTiktokTableAvailable}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>TikTok アカウントを登録</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
        role="tablist"
        aria-label="設定タブ切替"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'header'}
          onClick={() => {
            setActiveTab('header');
            closeTplForm();
            closeBlogForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'header'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>ヘッダ</span>
          <span className="text-slate-400 font-normal">({headerTemplates.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'footer'}
          onClick={() => {
            setActiveTab('footer');
            closeTplForm();
            closeBlogForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'footer'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>フッタ</span>
          <span className="text-slate-400 font-normal">({footerTemplates.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'blogs'}
          onClick={() => {
            setActiveTab('blogs');
            closeTplForm();
            closeBlogForm();
            closeYtForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'blogs'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>ブログ連携</span>
          <span className="text-slate-400 font-normal">({blogTargets.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'youtube'}
          onClick={() => {
            setActiveTab('youtube');
            closeTplForm();
            closeBlogForm();
            closeYtForm();
            closeYtPresetForm();
            closeTtForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'youtube'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Youtube className="w-3.5 h-3.5 text-red-600" />
          <span>YouTube連携</span>
          <span className="text-slate-400 font-normal">({youtubeChannels.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tiktok'}
          onClick={() => {
            setActiveTab('tiktok');
            closeTplForm();
            closeBlogForm();
            closeYtForm();
            closeTtForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'tiktok'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Music className="w-3.5 h-3.5 text-slate-900" />
          <span>TikTok連携</span>
          <span className="text-slate-400 font-normal">({tiktokAccounts.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'publish-jobs'}
          onClick={() => {
            setActiveTab('publish-jobs');
            closeTplForm();
            closeBlogForm();
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            activeTab === 'publish-jobs'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>投稿予約・履歴</span>
          {activePublishCount > 0 ? (
            <span className="px-1.5 py-0.5 text-[10px] font-bold leading-none bg-teal-700 text-white rounded-full">
              {activePublishCount}
            </span>
          ) : (
            <span className="text-slate-400 font-normal">({publishJobs.length})</span>
          )}
        </button>
      </div>

      {/* Error Banners */}
      {(errorMessage || blogErrorMessage) && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{blogErrorMessage || errorMessage}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1 font-semibold bg-white border border-red-300 rounded-md hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            再試行
          </button>
        </div>
      )}

      {/* ==================== TAB 1 & 2: HEADER / FOOTER ==================== */}
      {(activeTab === 'header' || activeTab === 'footer') && (
        <>
          {!isTableAvailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
              <p className="font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>ヘッダ・フッタ用テーブル（script_templates）が未作成です</span>
              </p>
              <p className="text-amber-900 leading-relaxed">
                PostgreSQL に{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">script_templates</code>{' '}
                テーブルを作成すると登録できるようになります。
              </p>
            </div>
          )}

          {editingTplId !== null && (
            <form
              onSubmit={handleSubmitTpl}
              className="bg-white border-2 border-teal-600 rounded-xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {editingTplId === 'new' ? `新しい${kindLabel}を登録` : `${kindLabel}を編集`}
                </h2>
                <button
                  type="button"
                  onClick={closeTplForm}
                  aria-label="閉じる"
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1">
                  <label
                    htmlFor="tpl-name-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {kindLabel}名（プルダウン表示名）
                  </label>
                  <input
                    id="tpl-name-input"
                    type="text"
                    required
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder={
                      activeKind === 'header'
                        ? '例: はてなブログ用ヘッダ（プレイヤー起動リンク付き）'
                        : '例: 共通フッタ（SNS案内・次回予告）'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="tpl-order-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    表示順（小さい順）
                  </label>
                  <input
                    id="tpl-order-input"
                    type="number"
                    step={1}
                    value={tplSortOrder}
                    onChange={(e) => setTplSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="tpl-content-input"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    本文（複数行・HTMLタグ対応）
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTplContent((prev) =>
                          prev ? `${prev}\n${PLAY_URL_PLACEHOLDER}` : PLAY_URL_PLACEHOLDER
                        );
                      }}
                      title="note選択時に下書きURLから生成されたリッチカード用URLが自動代入されます"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <LinkIcon className="w-3 h-3" />
                      <span>{PLAY_URL_PLACEHOLDER} を挿入（note自動代入）</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tag = buildPlayerLaunchLinkTag(playerTarget);
                        setTplContent((prev) => (prev ? `${prev}\n${tag}` : tag));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors cursor-pointer"
                    >
                      <LinkIcon className="w-3 h-3" />
                      <span>プレイヤー起動リンクを挿入</span>
                    </button>
                  </div>
                </div>
                <textarea
                  id="tpl-content-input"
                  rows={6}
                  value={tplContent}
                  onChange={(e) => setTplContent(e.target.value)}
                  spellCheck={false}
                  placeholder={`${kindLabel}として本文の${activeKind === 'header' ? '先頭' : '末尾'}に付与するテキストを入力してください...`}
                  className="w-full px-3.5 py-2.5 font-mono text-xs sm:text-sm leading-6 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:border-teal-700"
                />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-600">note 自動代入の予約文字:</span>
                  {PLAYBACK_LINK_PLACEHOLDERS.filter((p) => p.token !== '{{RICH_URL}}').map((p) => (
                    <span key={p.token} className="inline-flex items-center gap-1">
                      <code className="font-mono text-[10.5px] bg-slate-100 text-teal-800 px-1 py-0.5 rounded">
                        {p.token}
                      </code>
                      <span>{p.label}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeTplForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={!tplName.trim() || isSavingTpl}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingTpl ? '保存中...' : '保存する'}</span>
                </button>
              </div>
            </form>
          )}

          {visibleTemplates.length === 0 ? (
            <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2.5">
              <FileCode2 className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                登録されている{kindLabel}はまだありません。
              </p>
              {isTableAvailable && editingTplId === null && (
                <button
                  type="button"
                  onClick={openCreateTpl}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>最初の{kindLabel}を作成</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleTemplates.map((tpl) => {
                const lineCount = tpl.content ? tpl.content.split(/\r?\n/).length : 0;
                return (
                  <div
                    key={tpl.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                            {tpl.name}
                          </h3>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded tabular-nums">
                            順: {tpl.sortOrder}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {lineCount} 行 · {tpl.content.length} 文字 · 更新{' '}
                          {formatDateTime(tpl.updatedAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTpl(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>

                        {confirmDeleteTplId === tpl.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTplId(null)}
                              className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              戻す
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await onDeleteTemplate(tpl.id);
                                if (ok) {
                                  setConfirmDeleteTplId(null);
                                  if (editingTplId === tpl.id) closeTplForm();
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>削除確定</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTplId(tpl.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>削除</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 whitespace-pre-wrap break-all max-h-36 overflow-y-auto">
                      {tpl.content || '（空）'}
                    </pre>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 3: BLOG TARGETS ==================== */}
      {activeTab === 'blogs' && (
        <>
          {!isBlogTableAvailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
              <p className="font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>ブログ連携用テーブル（blog_targets / publish_jobs）が未作成です</span>
              </p>
              <p className="text-amber-900 leading-relaxed">
                PostgreSQL に{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
                  blog_publishing.sql
                </code>{' '}
                を適用して PostgREST を再読み込みすると、暗号化保存付きのはてなブログ連携が有効になります。
              </p>
            </div>
          )}

          {editingBlogId !== null && (
            <form
              onSubmit={handleSubmitBlog}
              className="bg-white border-2 border-teal-600 rounded-xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-teal-700" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    {editingBlogId === 'new' ? 'ブログを登録' : 'ブログ設定を編集'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeBlogForm}
                  aria-label="閉じる"
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1">
                <label htmlFor="blog-provider" className="block text-xs font-semibold text-slate-700">
                  ブログサービス
                </label>
                <select
                  id="blog-provider"
                  value={blogProvider}
                  onChange={(e) => setBlogProvider(e.target.value as BlogProvider)}
                  className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                >
                  <option value="hatena">はてなブログ（API連携・自動投稿対応）</option>
                  <option value="note">note（コピー専用・ヘッダ／フッタ設定のみ）</option>
                </select>
              </div>

              {isNoteBlogForm && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  <strong>note はコピー専用です。</strong>
                  ヘッダとフッタのみ設定でき、シナリオ詳細モーダルで選択すると自動でヘッダ・フッタがセットされます（API 投稿は不可・全文コピーのみ利用可能）。
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1">
                  <label htmlFor="blog-name" className="block text-xs font-semibold text-slate-700">
                    表示名
                  </label>
                  <input
                    id="blog-name"
                    type="text"
                    required
                    value={blogName}
                    onChange={(e) => setBlogName(e.target.value)}
                    placeholder={isNoteBlogForm ? '例: note' : '例: メインのはてなブログ'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="blog-order" className="block text-xs font-semibold text-slate-700">
                    表示順
                  </label>
                  <input
                    id="blog-order"
                    type="number"
                    step={1}
                    value={blogSortOrder}
                    onChange={(e) => setBlogSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
              </div>

              {!isNoteBlogForm && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="blog-hatena-id" className="block text-xs font-semibold text-slate-700">
                        はてなID
                      </label>
                      <input
                        id="blog-hatena-id"
                        type="text"
                        required
                        value={blogHatenaId}
                        onChange={(e) => setBlogHatenaId(e.target.value)}
                        onBlur={() => {
                          const clean = normalizeHatenaId(blogHatenaId);
                          if (clean !== blogHatenaId) setBlogHatenaId(clean);
                        }}
                        placeholder="例: micchy-kensuke"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="blog-domain-id" className="block text-xs font-semibold text-slate-700">
                        ブログID（ドメイン）
                      </label>
                      <input
                        id="blog-domain-id"
                        type="text"
                        required
                        value={blogDomainId}
                        onChange={(e) => setBlogDomainId(e.target.value)}
                        onBlur={() => {
                          const clean = normalizeHatenaBlogId(blogDomainId);
                          if (clean !== blogDomainId) {
                            setBlogDomainId(clean);
                            if (/https?:\/\/.+https?:\/\//i.test(blogEndpointUrl)) {
                              setBlogEndpointUrl('');
                            }
                          }
                        }}
                        placeholder="例: micchy-kensuke.hatenablog.com"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                      />
                      {blogDomainId.trim() !== '' &&
                        normalizedBlogIdPreview !== blogDomainId.trim() && (
                          <p className="text-[11px] text-teal-700">
                            URL形式を検出しました →{' '}
                            <code className="font-mono font-semibold bg-teal-50 px-1 py-0.5 rounded">
                              {normalizedBlogIdPreview}
                            </code>{' '}
                            に自動整形されます
                          </p>
                        )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="blog-api-key" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Lock className="w-3.5 h-3.5 text-teal-700" />
                      <span>
                        AtomPub APIキー
                        {!needsHatenaApiKey && '（変更する場合のみ入力・空欄で既存キーを維持）'}
                      </span>
                    </label>
                    <div className="relative">
                      <input
                        id="blog-api-key"
                        type={showApiKey ? 'text' : 'password'}
                        required={needsHatenaApiKey}
                        autoComplete="new-password"
                        value={blogApiKey}
                        onChange={(e) => setBlogApiKey(e.target.value)}
                        placeholder={
                          needsHatenaApiKey
                            ? 'はてなブログ設定 > 詳細設定 > AtomPub APIキー'
                            : '暗号化保存済み（変更しない場合は空欄）'
                        }
                        className="w-full pl-3 pr-10 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((p) => !p)}
                        aria-label={showApiKey ? 'APIキーを隠す' : 'APIキーを表示'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      送信された API キーは PostgreSQL 内で即座に AES-256 暗号化され、ブラウザへは二度と返却されません。
                    </p>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="blog-default-header" className="block text-xs font-semibold text-slate-700">
                    既定ヘッダ（ブログ選択時に自動セット）
                  </label>
                  <select
                    id="blog-default-header"
                    value={blogHeaderId}
                    onChange={(e) => setBlogHeaderId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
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
                  <label htmlFor="blog-default-footer" className="block text-xs font-semibold text-slate-700">
                    既定フッタ（ブログ選択時に自動セット）
                  </label>
                  <select
                    id="blog-default-footer"
                    value={blogFooterId}
                    onChange={(e) => setBlogFooterId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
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

              {!isNoteBlogForm && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="blog-content-mode" className="block text-xs font-semibold text-slate-700">
                        編集モード（本文形式）
                      </label>
                      <select
                        id="blog-content-mode"
                        value={blogContentMode}
                        onChange={(e) => setBlogContentMode(e.target.value as BlogContentMode)}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <option value="html-wysiwyg">見たままモード（既定）</option>
                        <option value="plain">はてな記法 / Markdown</option>
                        <option value="html-raw">HTMLそのまま</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="blog-visibility" className="block text-xs font-semibold text-slate-700">
                        既定の公開設定
                      </label>
                      <select
                        id="blog-visibility"
                        value={blogVisibility}
                        onChange={(e) => setBlogVisibility(e.target.value as BlogVisibility)}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <option value="draft">下書き保存（安全）</option>
                        <option value="publish">公開投稿</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="blog-categories" className="block text-xs font-semibold text-slate-700">
                        既定カテゴリ（カンマ区切り）
                      </label>
                      <input
                        id="blog-categories"
                        type="text"
                        value={blogCategories}
                        onChange={(e) => setBlogCategories(e.target.value)}
                        placeholder="例: ADV,小説"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="blog-endpoint" className="block text-xs font-semibold text-slate-700">
                      AtomPub エンドポイントURL（空欄で自動生成）
                    </label>
                    <input
                      id="blog-endpoint"
                      type="url"
                      value={blogEndpointUrl}
                      onChange={(e) => setBlogEndpointUrl(e.target.value)}
                      onBlur={() => {
                        const clean = normalizeHatenaEndpointUrl(
                          blogEndpointUrl,
                          normalizedHatenaIdPreview,
                          normalizedBlogIdPreview
                        );
                        if (clean !== blogEndpointUrl) setBlogEndpointUrl(clean);
                      }}
                      placeholder={
                        normalizedHatenaIdPreview && normalizedBlogIdPreview
                          ? `https://blog.hatena.ne.jp/${normalizedHatenaIdPreview}/${normalizedBlogIdPreview}/atom/entry`
                          : 'https://blog.hatena.ne.jp/{はてなID}/{ブログID}/atom/entry'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:bg-white focus:border-teal-700"
                    />
                    {normalizedEndpointPreview && (
                      <p className="text-[11px] text-slate-500 break-all">
                        送信先:{' '}
                        <code className="font-mono text-slate-700">{normalizedEndpointPreview}</code>
                      </p>
                    )}
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeBlogForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={
                    !blogName.trim() ||
                    (!isNoteBlogForm &&
                      (!blogHatenaId.trim() ||
                        !blogDomainId.trim() ||
                        (needsHatenaApiKey && !blogApiKey.trim()))) ||
                    isSavingBlog
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                >
                  {isNoteBlogForm ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{isSavingBlog ? '保存中...' : '保存する'}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isSavingBlog ? '暗号化保存中...' : '暗号化して保存'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {sortedBlogTargets.length === 0 ? (
            <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2.5">
              <Globe className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                登録されているブログ連携先はまだありません。
              </p>
              {isBlogTableAvailable && editingBlogId === null && (
                <button
                  type="button"
                  onClick={openCreateBlog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ブログを登録</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sortedBlogTargets.map((target) => {
                const isNoteTarget = target.provider === 'note';
                return (
                <div
                  key={target.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{target.name}</h3>
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md">
                          {isNoteTarget ? 'note' : 'はてなブログ'}
                        </span>
                        {isNoteTarget ? (
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                            コピー専用（投稿不可）
                          </span>
                        ) : target.hasCredentials ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                            <Lock className="w-3 h-3" />
                            <span>APIキー暗号化済み</span>
                          </span>
                        ) : null}
                      </div>
                      {!isNoteTarget && (
                        <p className="text-xs font-mono text-slate-500 break-all">
                          {target.hatenaId} / {target.blogId}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditBlog(target)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>編集</span>
                      </button>

                      {confirmDeleteBlogId === target.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBlogId(null)}
                            className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            戻す
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onDeleteBlogTarget(target.id);
                              if (ok) {
                                setConfirmDeleteBlogId(null);
                                if (editingBlogId === target.id) closeBlogForm();
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>削除確定</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBlogId(target.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      isNoteTarget ? '' : 'lg:grid-cols-4'
                    } gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3`}
                  >
                    <div>
                      <span className="text-slate-400 block text-[11px]">既定ヘッダ</span>
                      <span className="font-semibold text-slate-800 truncate block">
                        {target.defaultHeaderId
                          ? templateNameById.get(target.defaultHeaderId) || '（削除済み）'
                          : 'なし'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">既定フッタ</span>
                      <span className="font-semibold text-slate-800 truncate block">
                        {target.defaultFooterId
                          ? templateNameById.get(target.defaultFooterId) || '（削除済み）'
                          : 'なし'}
                      </span>
                    </div>
                    {!isNoteTarget && (
                      <>
                        <div>
                          <span className="text-slate-400 block text-[11px]">既定の公開設定</span>
                          <span className="font-semibold text-slate-800">
                            {target.defaultVisibility === 'publish' ? '公開投稿' : '下書き保存'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[11px]">本文形式</span>
                          <span className="font-semibold text-slate-800">
                            {CONTENT_MODE_LABELS[target.contentMode]}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 4: YOUTUBE CHANNELS ==================== */}
      {activeTab === 'youtube' && (
        <>
          {!isYoutubeTableAvailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
              <p className="font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>YouTube 連携用テーブル（youtube_channels / youtube_upload_jobs）が未作成です</span>
              </p>
              <p className="text-amber-900 leading-relaxed">
                PostgreSQL に{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
                  youtube_publishing.sql
                </code>{' '}
                を適用して PostgREST を再読み込みすると、録画キューからの YouTube 自動アップロードが有効になります。
              </p>
            </div>
          )}

          {editingYtId !== null && (
            <form
              onSubmit={handleSubmitYt}
              className="bg-white border-2 border-red-500 rounded-xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Youtube className="w-4 h-4 text-red-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    {editingYtId === 'new'
                      ? 'YouTube チャンネルを登録'
                      : 'YouTube チャンネル設定を編集'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeYtForm}
                  aria-label="閉じる"
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1">
                  <label htmlFor="yt-ch-name" className="block text-xs font-semibold text-slate-700">
                    チャンネル表示名
                  </label>
                  <input
                    id="yt-ch-name"
                    type="text"
                    required
                    value={ytName}
                    onChange={(e) => setYtName(e.target.value)}
                    placeholder="例: メインチャンネル"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="yt-ch-order" className="block text-xs font-semibold text-slate-700">
                    表示順
                  </label>
                  <input
                    id="yt-ch-order"
                    type="number"
                    step={1}
                    value={ytSortOrder}
                    onChange={(e) => setYtSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Lock className="w-3.5 h-3.5 text-teal-700" />
                    <span>
                      Google OAuth 2.0 認証情報
                      {editingYtId !== 'new' && '（変更する項目のみ入力・空欄で既存を維持）'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowYtSecrets((p) => !p)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {showYtSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showYtSecrets ? '隠す' : '表示'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="yt-client-id" className="block text-[11px] font-semibold text-slate-700">
                      Client ID
                    </label>
                    <input
                      id="yt-client-id"
                      type={showYtSecrets ? 'text' : 'password'}
                      required={editingYtId === 'new'}
                      autoComplete="new-password"
                      value={ytClientId}
                      onChange={(e) => setYtClientId(e.target.value)}
                      placeholder={
                        editingYtId === 'new'
                          ? 'xxxx.apps.googleusercontent.com'
                          : '暗号化保存済み（変更しない場合は空欄）'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="yt-client-secret" className="block text-[11px] font-semibold text-slate-700">
                      Client Secret
                    </label>
                    <input
                      id="yt-client-secret"
                      type={showYtSecrets ? 'text' : 'password'}
                      required={editingYtId === 'new'}
                      autoComplete="new-password"
                      value={ytClientSecret}
                      onChange={(e) => setYtClientSecret(e.target.value)}
                      placeholder={
                        editingYtId === 'new'
                          ? 'GOCSPX-...'
                          : '暗号化保存済み（変更しない場合は空欄）'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="yt-refresh-token" className="block text-[11px] font-semibold text-slate-700">
                    Refresh Token（初回のみ `node youtube-auth-helper.js` で取得）
                  </label>
                  <input
                    id="yt-refresh-token"
                    type={showYtSecrets ? 'text' : 'password'}
                    required={editingYtId === 'new'}
                    autoComplete="new-password"
                    value={ytRefreshToken}
                    onChange={(e) => setYtRefreshToken(e.target.value)}
                    placeholder={
                      editingYtId === 'new'
                        ? '1//0e...'
                        : '暗号化保存済み（再取得した場合のみ貼り付け）'
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Client ID / Secret / Refresh Token は PostgreSQL 内で即座に AES-256 暗号化され、ブラウザへは二度と返却されません。
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="yt-def-desc" className="block text-xs font-semibold text-slate-700">
                  既定の説明文（投稿モーダルに自動セット）
                </label>
                <textarea
                  id="yt-def-desc"
                  rows={3}
                  value={ytDescription}
                  onChange={(e) => setYtDescription(e.target.value)}
                  placeholder="例: ブログ記事はこちら https://towaz.hatenablog.com/"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="yt-def-tags" className="block text-xs font-semibold text-slate-700">
                    既定タグ（カンマ区切り）
                  </label>
                  <input
                    id="yt-def-tags"
                    type="text"
                    value={ytTags}
                    onChange={(e) => setYtTags(e.target.value)}
                    placeholder="例: ADV,ノベル"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="yt-def-cat" className="block text-xs font-semibold text-slate-700">
                    既定カテゴリ
                  </label>
                  <select
                    id="yt-def-cat"
                    value={ytCategoryId}
                    onChange={(e) => setYtCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                  >
                    {YOUTUBE_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="yt-def-vis" className="block text-xs font-semibold text-slate-700">
                    既定の公開設定
                  </label>
                  <select
                    id="yt-def-vis"
                    value={ytVisibility}
                    onChange={(e) => setYtVisibility(e.target.value as YoutubeVisibility)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                  >
                    <option value="private">非公開（安全）</option>
                    <option value="unlisted">限定公開</option>
                    <option value="public">公開</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ytMadeForKids}
                  onChange={(e) => setYtMadeForKids(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>既定で子ども向け動画に設定する（通常はオフ）</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeYtForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingYt ||
                    !ytName.trim() ||
                    (editingYtId === 'new' &&
                      (!ytClientId.trim() || !ytClientSecret.trim() || !ytRefreshToken.trim()))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isSavingYt ? '暗号化保存中...' : '暗号化して保存'}</span>
                </button>
              </div>
            </form>
          )}

          {sortedYoutubeChannels.length === 0 && editingYtId === null ? (
            <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-3">
              <Youtube className="w-8 h-8 text-red-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                登録済みの YouTube チャンネルはまだありません。
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Google OAuth 認証情報を暗号化登録しておくと、録画キューの完了済み動画からワンクリックで YouTube へアップロード（サムネイル自動設定・予約公開対応）できます。
              </p>
              {isYoutubeTableAvailable && (
                <button
                  type="button"
                  onClick={openCreateYt}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>最初のチャンネルを登録</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sortedYoutubeChannels.map((ch) => (
                <div
                  key={ch.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Youtube className="w-4 h-4 text-red-600 shrink-0" />
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                          {ch.name}
                        </h3>
                        {ch.hasCredentials ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                            <Lock className="w-3 h-3" />
                            <span>OAuth暗号化保存済み</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 rounded-full">
                            認証情報未設定
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        既定公開:{' '}
                        {ch.defaultVisibility === 'public'
                          ? '公開'
                          : ch.defaultVisibility === 'unlisted'
                            ? '限定公開'
                            : '非公開'}
                        {' · '}カテゴリ ID: {ch.defaultCategoryId}
                        {ch.defaultTags ? ` · タグ: ${ch.defaultTags}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditYt(ch)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>編集</span>
                      </button>

                      {confirmDeleteYtId === ch.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteYtId(null)}
                            className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            戻す
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onDeleteYoutubeChannel(ch.id);
                              if (ok) {
                                setConfirmDeleteYtId(null);
                                if (editingYtId === ch.id) closeYtForm();
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>削除確定</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteYtId(ch.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {ch.defaultDescription && (
                    <pre className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                      {ch.defaultDescription}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ==================== YOUTUBE UPLOAD PRESETS ==================== */}
          <section className="pt-6 mt-6 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>YouTube 投稿プリセット</span>
                  <span className="text-xs font-normal text-slate-500 tabular-nums">
                    ({sortedYoutubePresets.length} 件)
                  </span>
                </h2>
                <p className="text-xs text-slate-500">
                  シリーズごとの説明文・タグ・カテゴリ・公開設定・BGM を登録しておくと、YouTube アップロード画面でワンクリック流し込みできます。
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateYtPreset}
                disabled={!isYoutubePresetTableAvailable}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>プリセットを追加</span>
              </button>
            </div>

            {!isYoutubePresetTableAvailable && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
                <p className="font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>YouTube 投稿プリセット用テーブル（youtube_presets）が未作成です</span>
                </p>
                <p className="text-amber-900 leading-relaxed">
                  PostgreSQL に{' '}
                  <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
                    youtube_presets.sql
                  </code>{' '}
                  を適用して PostgREST を再読み込みすると、投稿プリセットの作成・利用が有効になります。
                </p>
              </div>
            )}

            {editingYtPresetId !== null && (
              <form
                onSubmit={handleSubmitYtPreset}
                className="bg-white border-2 border-teal-600 rounded-xl p-5 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-teal-700" />
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      {editingYtPresetId === 'new'
                        ? 'YouTube 投稿プリセットを追加'
                        : 'YouTube 投稿プリセットを編集'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={closeYtPresetForm}
                    aria-label="閉じる"
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-3 space-y-1">
                    <label
                      htmlFor="yt-preset-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      プリセット名
                    </label>
                    <input
                      id="yt-preset-name"
                      type="text"
                      required
                      value={ytPresetName}
                      onChange={(e) => setYtPresetName(e.target.value)}
                      placeholder="例: 日常ガチャ（ショート）"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="yt-preset-order"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      表示順
                    </label>
                    <input
                      id="yt-preset-order"
                      type="number"
                      step={1}
                      value={ytPresetSortOrder}
                      onChange={(e) => setYtPresetSortOrder(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="yt-preset-desc"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    説明文
                  </label>
                  <textarea
                    id="yt-preset-desc"
                    rows={4}
                    value={ytPresetDesc}
                    onChange={(e) => setYtPresetDesc(e.target.value)}
                    placeholder="例: 挿絵とセリフでテンポよく楽しむ、デジタル紙芝居『ビジュノベ』のショート回「日常ガチャ」です。#Shorts #日常ガチャ #ビジュノベ"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 resize-y"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="yt-preset-tags"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    タグ（カンマ区切り または <code className="font-mono text-[11px]">#タグ</code> スペース区切り）
                  </label>
                  <input
                    id="yt-preset-tags"
                    type="text"
                    value={ytPresetTags}
                    onChange={(e) => setYtPresetTags(e.target.value)}
                    placeholder="例: #Shorts #ハウルの動く城 #日常ガチャ #ビジュノベ #ジブリ #ショート動画"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                  {ytPresetParsedTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[11px] text-slate-400">
                        YouTube送信時のタグ ({ytPresetParsedTags.length}個):
                      </span>
                      {ytPresetParsedTags.map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="yt-preset-cat"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      カテゴリ（任意）
                    </label>
                    <select
                      id="yt-preset-cat"
                      value={ytPresetCategoryId}
                      onChange={(e) => setYtPresetCategoryId(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="">変更しない（チャンネル既定を維持）</option>
                      {YOUTUBE_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="yt-preset-vis"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      公開設定（任意）
                    </label>
                    <select
                      id="yt-preset-vis"
                      value={ytPresetVisibility}
                      onChange={(e) =>
                        setYtPresetVisibility(e.target.value as '' | YoutubeVisibility)
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                    >
                      <option value="">変更しない（チャンネル既定を維持）</option>
                      <option value="private">非公開（安全）</option>
                      <option value="unlisted">限定公開</option>
                      <option value="public">公開</option>
                    </select>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Music className="w-3.5 h-3.5 text-teal-700" />
                    <span>BGM 既定設定（任意 · 未選択の場合はアップロード画面の選択を上書きしません）</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="yt-preset-bgm"
                        className="block text-[11px] font-semibold text-slate-700"
                      >
                        本編 BGM（ループ）
                      </label>
                      <select
                        id="yt-preset-bgm"
                        value={ytPresetBgmFilename}
                        onChange={(e) => setYtPresetBgmFilename(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <BgmSelectOptions
                          tracks={bgmTracks}
                          emptyLabel="指定なし（変更しない）"
                          selectedFilename={ytPresetBgmFilename}
                        />
                      </select>
                      {ytPresetBgmFilename && (
                        <div className="space-y-0.5 pt-0.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <Volume2 className="w-3 h-3 text-teal-700" />
                              <span>本編 BGM 音量</span>
                            </span>
                            <span className="font-mono font-bold text-slate-800 tabular-nums">
                              {ytPresetBgmVolume}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            step={5}
                            value={ytPresetBgmVolume}
                            onChange={(e) => setYtPresetBgmVolume(Number(e.target.value))}
                            className="w-full accent-teal-700 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="yt-preset-ed-bgm"
                        className="block text-[11px] font-semibold text-slate-700"
                      >
                        ED BGM（一発再生）
                      </label>
                      <select
                        id="yt-preset-ed-bgm"
                        value={ytPresetEdBgmFilename}
                        onChange={(e) => setYtPresetEdBgmFilename(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700 cursor-pointer"
                      >
                        <BgmSelectOptions
                          tracks={bgmTracks}
                          emptyLabel="指定なし（変更しない）"
                          selectedFilename={ytPresetEdBgmFilename}
                        />
                      </select>
                      {ytPresetEdBgmFilename && (
                        <div className="space-y-0.5 pt-0.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <Volume2 className="w-3 h-3 text-indigo-700" />
                              <span>ED BGM 音量</span>
                            </span>
                            <span className="font-mono font-bold text-slate-800 tabular-nums">
                              {ytPresetEdBgmVolume}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            step={5}
                            value={ytPresetEdBgmVolume}
                            onChange={(e) => setYtPresetEdBgmVolume(Number(e.target.value))}
                            className="w-full accent-indigo-700 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeYtPresetForm}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingYtPreset || !ytPresetName.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingYtPreset ? '保存中...' : 'プリセットを保存'}</span>
                  </button>
                </div>
              </form>
            )}

            {sortedYoutubePresets.length === 0 && editingYtPresetId === null ? (
              <div className="py-10 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2.5">
                <Bookmark className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  登録済みの YouTube 投稿プリセットはまだありません。
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  「日常ガチャ（ショート）」などのシリーズ別に説明文・ハッシュタグ・BGM を登録しておくと、毎回のアップロードが一発で完了します。
                </p>
                {isYoutubePresetTableAvailable && (
                  <button
                    type="button"
                    onClick={openCreateYtPreset}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>最初のプリセットを作成</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {sortedYoutubePresets.map((preset) => {
                  const presetTags = parseYoutubeTags(preset.tags);
                  const categoryLabel = preset.categoryId
                    ? YOUTUBE_CATEGORY_OPTIONS.find((o) => o.id === preset.categoryId)?.label ||
                      `ID:${preset.categoryId}`
                    : null;
                  const visibilityLabel =
                    preset.visibility === 'public'
                      ? '公開'
                      : preset.visibility === 'unlisted'
                        ? '限定公開'
                        : preset.visibility === 'private'
                          ? '非公開'
                          : null;

                  return (
                    <div
                      key={preset.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Bookmark className="w-4 h-4 text-teal-700 shrink-0" />
                            <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                              {preset.name}
                            </h3>
                            {visibilityLabel && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-full">
                                {visibilityLabel}
                              </span>
                            )}
                            {categoryLabel && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-full">
                                {categoryLabel}
                              </span>
                            )}
                            {preset.bgmFilename && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded-full">
                                <Music className="w-3 h-3" />
                                <span>
                                  本編: {formatBgmTrackDisplayName(preset.bgmFilename, bgmTrackByFilename)}
                                  {preset.bgmVolume !== null ? ` (${preset.bgmVolume}%)` : ''}
                                </span>
                              </span>
                            )}
                            {preset.edBgmFilename && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-full">
                                <Music className="w-3 h-3" />
                                <span>
                                  ED: {formatBgmTrackDisplayName(preset.edBgmFilename, bgmTrackByFilename)}
                                  {preset.edBgmVolume !== null ? ` (${preset.edBgmVolume}%)` : ''}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditYtPreset(preset)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>編集</span>
                          </button>

                          {confirmDeleteYtPresetId === preset.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteYtPresetId(null)}
                                className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                              >
                                戻す
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await onDeleteYoutubePreset(preset.id);
                                  if (ok) {
                                    setConfirmDeleteYtPresetId(null);
                                    if (editingYtPresetId === preset.id) closeYtPresetForm();
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>削除確定</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteYtPresetId(preset.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>削除</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {preset.description && (
                        <pre className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                          {preset.description}
                        </pre>
                      )}

                      {presetTags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {presetTags.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* ==================== TAB 5: TIKTOK ACCOUNTS ==================== */}
      {activeTab === 'tiktok' && (
        <>
          {!isTiktokTableAvailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1.5">
              <p className="font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>TikTok 連携用テーブル（tiktok_accounts / tiktok_upload_jobs）が未作成です</span>
              </p>
              <p className="text-amber-900 leading-relaxed">
                PostgreSQL に{' '}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
                  tiktok_publishing.sql
                </code>{' '}
                を適用して PostgREST を再読み込みすると、録画キューからの TikTok Inbox（下書き）送信が有効になります。
              </p>
            </div>
          )}

          {editingTtId !== null && (
            <form
              onSubmit={handleSubmitTt}
              className="bg-white border-2 border-slate-900 rounded-xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-slate-900" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    {editingTtId === 'new'
                      ? 'TikTok アカウントを登録（Inbox 下書き送信）'
                      : 'TikTok アカウント設定を編集'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeTtForm}
                  aria-label="閉じる"
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1">
                  <label htmlFor="tt-acc-name" className="block text-xs font-semibold text-slate-700">
                    アカウント表示名
                  </label>
                  <input
                    id="tt-acc-name"
                    type="text"
                    required
                    value={ttName}
                    onChange={(e) => setTtName(e.target.value)}
                    placeholder="例: メイン TikTok"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tt-acc-order" className="block text-xs font-semibold text-slate-700">
                    表示順
                  </label>
                  <input
                    id="tt-acc-order"
                    type="number"
                    step={1}
                    value={ttSortOrder}
                    onChange={(e) => setTtSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Lock className="w-3.5 h-3.5 text-teal-700" />
                    <span>
                      TikTok OAuth 2.0 認証情報
                      {editingTtId !== 'new' && '（変更する項目のみ入力・空欄で既存を維持）'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTtSecrets((p) => !p)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {showTtSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showTtSecrets ? '隠す' : '表示'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="tt-client-key" className="block text-[11px] font-semibold text-slate-700">
                      Client Key
                    </label>
                    <input
                      id="tt-client-key"
                      type={showTtSecrets ? 'text' : 'password'}
                      required={editingTtId === 'new'}
                      autoComplete="new-password"
                      value={ttClientKey}
                      onChange={(e) => setTtClientKey(e.target.value)}
                      placeholder={
                        editingTtId === 'new'
                          ? 'sbaw... / aw...'
                          : '暗号化保存済み（変更しない場合は空欄）'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="tt-client-secret" className="block text-[11px] font-semibold text-slate-700">
                      Client Secret
                    </label>
                    <input
                      id="tt-client-secret"
                      type={showTtSecrets ? 'text' : 'password'}
                      required={editingTtId === 'new'}
                      autoComplete="new-password"
                      value={ttClientSecret}
                      onChange={(e) => setTtClientSecret(e.target.value)}
                      placeholder={
                        editingTtId === 'new'
                          ? 'TikTok Developer の Client Secret'
                          : '暗号化保存済み（変更しない場合は空欄）'
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="tt-refresh-token" className="block text-[11px] font-semibold text-slate-700">
                    Refresh Token（初回のみ `node tiktok-auth-helper.js` で取得）
                  </label>
                  <input
                    id="tt-refresh-token"
                    type={showTtSecrets ? 'text' : 'password'}
                    required={editingTtId === 'new'}
                    autoComplete="new-password"
                    value={ttRefreshToken}
                    onChange={(e) => setTtRefreshToken(e.target.value)}
                    placeholder={
                      editingTtId === 'new'
                        ? 'rft....'
                        : '暗号化保存済み（再取得した場合のみ貼り付け）'
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-teal-700"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  認証情報は PostgreSQL 内で即座に AES-256 暗号化されます。TikTok 側からトークン更新が返った場合もワーカーが自動で暗号化更新します。
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeTtForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingTt ||
                    !ttName.trim() ||
                    (editingTtId === 'new' &&
                      (!ttClientKey.trim() || !ttClientSecret.trim() || !ttRefreshToken.trim()))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isSavingTt ? '暗号化保存中...' : '暗号化して保存'}</span>
                </button>
              </div>
            </form>
          )}

          {sortedTiktokAccounts.length === 0 && editingTtId === null ? (
            <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-3">
              <Music className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                登録済みの TikTok アカウントはまだありません。
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                TikTok Content Posting API（Inbox 下書き送信）の認証情報を登録すると、録画キューからスマホの TikTok アプリ受信トレイへ直接動画を送れます（公式トレンド音源をスマホで乗せて公開する運用に最適です）。
              </p>
              {isTiktokTableAvailable && (
                <button
                  type="button"
                  onClick={openCreateTt}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>最初のアカウントを登録</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sortedTiktokAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Music className="w-4 h-4 text-slate-900 shrink-0" />
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                      {acc.name}
                    </h3>
                    {acc.hasCredentials ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                        <Lock className="w-3 h-3" />
                        <span>OAuth暗号化保存済み</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 rounded-full">
                        認証情報未設定
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditTt(acc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>編集</span>
                    </button>

                    {confirmDeleteTtId === acc.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTtId(null)}
                          className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          戻す
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await onDeleteTiktokAccount(acc.id);
                            if (ok) {
                              setConfirmDeleteTtId(null);
                              if (editingTtId === acc.id) closeTtForm();
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除確定</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTtId(acc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>削除</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 6: PUBLISH JOBS (SCHEDULED & HISTORY) ==================== */}
      {activeTab === 'publish-jobs' && (
        <>
          {!isPublishTableAvailable && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950">
              PostgreSQL に <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">publish_jobs</code> テーブルを作成すると投稿予約・履歴が表示されます。
            </div>
          )}

          {publishJobs.length === 0 ? (
            <div className="py-14 px-6 bg-white border border-slate-200 rounded-xl text-center space-y-2">
              <Send className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                ブログ投稿の予約・履歴はまだありません。
              </p>
              <p className="text-xs text-slate-500">
                シナリオ一覧の詳細モーダルからブログを選択して即時投稿・予約投稿ができます。
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
              {publishJobs.map((job) => {
                const isScheduled = job.status === 'queued' && Boolean(job.scheduledAt);
                const resolvedLink =
                  job.status === 'done'
                    ? resolvePublishJobLink(job, blogTargetById.get(job.blogTargetId))
                    : null;
                return (
                  <div
                    key={job.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {job.status === 'publishing' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-sky-600 text-white rounded-md">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>投稿中</span>
                          </span>
                        ) : job.status === 'queued' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                            {isScheduled ? (
                              <CalendarClock className="w-3.5 h-3.5" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isScheduled
                                ? `予約: ${formatDateTime(job.scheduledAt)}`
                                : '投稿待ち'}
                            </span>
                          </span>
                        ) : job.status === 'done' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>投稿完了</span>
                          </span>
                        ) : job.status === 'failed' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-red-50 text-red-700 border border-red-200 rounded-md">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>失敗</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded-md">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>取消</span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenDocument(job.documentId)}
                          className="font-bold text-sm text-slate-900 hover:text-teal-800 truncate text-left cursor-pointer"
                        >
                          {job.title}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                          {job.blogName}
                        </span>
                        <span
                          className={`px-2 py-0.5 font-semibold rounded border ${
                            job.visibility === 'publish'
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {job.visibility === 'publish' ? '公開' : '下書き'}
                        </span>
                        {job.categories && (
                          <span className="text-slate-500">カテゴリ: {job.categories}</span>
                        )}
                        {job.eyecatchUrl && (
                          <a
                            href={job.eyecatchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-0.5 font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded hover:underline"
                          >
                            アイキャッチあり ↗
                          </a>
                        )}
                      </div>

                      {resolvedLink && (
                        <a
                          href={resolvedLink.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline break-all"
                        >
                          <span>{resolvedLink.label}</span>
                          {!resolvedLink.isEditUrl && (
                            <span className="font-normal text-slate-500">({resolvedLink.url})</span>
                          )}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}

                      {job.status === 'failed' && job.errorMessage && (
                        <p className="text-xs text-red-700 break-words">{job.errorMessage}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                      <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {job.finishedAt
                          ? `完了 ${formatDateTime(job.finishedAt)}`
                          : `登録 ${formatDateTime(job.createdAt)}`}
                      </span>

                      {job.status === 'queued' ? (
                        <button
                          type="button"
                          onClick={() => void onCancelPublishJob(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>予約取消</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onDeletePublishJob(job.id)}
                          title="履歴を削除"
                          aria-label="履歴を削除"
                          className="p-1.5 text-slate-400 hover:text-red-700 bg-white border border-slate-200 hover:border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}
