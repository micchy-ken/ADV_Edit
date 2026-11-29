/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CharacterConfig, EditorDraft, SaveStatus, ScenarioConfig } from '../types';
import {
  deleteScriptBlock,
  insertSnippetIntoScript,
  parseScriptBlocks,
  replaceScriptBlock,
  resolveCharacterForDisplay,
  ScriptBlock,
  swapAdjacentBlocks,
} from '../utils/scriptLines';
import SafeImage from './SafeImage';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  CornerDownRight,
  Layers,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';

interface ChatScriptComposerProps {
  draft: EditorDraft;
  scenarios: Record<string, ScenarioConfig>;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  saveError: string | null;
  onUpdateDraft: (patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>) => void;
  onManualSave: () => void;
}

type SheetTab = 'scenes' | 'cast' | 'effects';

const NARRATION_KEY = '__narration__';
const PUNCTUATION_CHIPS = [
  { label: '……', text: '……', cursorBack: 0 },
  { label: '「」', text: '「」', cursorBack: 1 },
  { label: '！？', text: '！？', cursorBack: 0 },
  { label: '――', text: '――', cursorBack: 0 },
];

const SOLID_COLOR_SCENES = [
  { key: '黒', label: '黒背景（暗転）', swatch: '#0f172a' },
  { key: '白', label: '白背景', swatch: '#ffffff' },
];

function formatTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function ChatScriptComposer({
  draft,
  scenarios,
  saveStatus,
  lastSavedAt,
  saveError,
  onUpdateDraft,
  onManualSave,
}: ChatScriptComposerProps) {
  const activeAsset =
    scenarios[draft.assetId] || scenarios[Object.keys(scenarios)[0]];

  const assetCharacters = useMemo<CharacterConfig[]>(
    () => (activeAsset ? Object.values(activeAsset.characters) : []),
    [activeAsset]
  );

  const assetScenes = useMemo(
    () => (activeAsset ? Object.entries(activeAsset.scenes) : []),
    [activeAsset]
  );

  const allItems = useMemo(() => {
    const list: { assetId: string; key: string; name: string; imageUrl: string; isCurrent: boolean }[] = [];
    for (const sc of Object.values(scenarios)) {
      if (!sc.items) continue;
      for (const item of Object.values(sc.items)) {
        list.push({
          assetId: sc.id,
          key: item.key,
          name: item.name,
          imageUrl: item.imageUrl,
          isCurrent: sc.id === activeAsset?.id,
        });
      }
    }
    return list.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }, [scenarios, activeAsset]);

  const blocks = useMemo(
    () => parseScriptBlocks(draft.content, scenarios, draft.assetId),
    [draft.content, scenarios, draft.assetId]
  );

  // Active speaker & Alternating mode (交互モード)
  const [selectedSpeaker, setSelectedSpeaker] = useState<string>(
    () => assetCharacters[0]?.key || NARRATION_KEY
  );
  const [alternateEnabled, setAlternateEnabled] = useState<boolean>(true);
  const [alternatePair, setAlternatePair] = useState<[string, string]>(() => [
    assetCharacters[0]?.key || '',
    assetCharacters[1]?.key || '',
  ]);

  // Composer input state
  const [messageText, setMessageText] = useState('');
  const [insertAfterIndex, setInsertAfterIndex] = useState<number | null>(null);

  // Inline block action & editing state
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingSpeaker, setEditingSpeaker] = useState<string>('');
  const [editingText, setEditingText] = useState<string>('');

  // Bottom sheet state for Scenes / Cast / Effects
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>('scenes');
  const [sceneTelop, setSceneTelop] = useState('');
  const [selectedCast, setSelectedCast] = useState<string[]>([]);
  const [titleDraft, setTitleDraft] = useState('');
  const [continueUrl, setContinueUrl] = useState('');

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync default speaker pair when asset changes
  useEffect(() => {
    const keys = assetCharacters.map((c) => c.key);
    if (keys.length === 0) {
      setSelectedSpeaker(NARRATION_KEY);
      setAlternatePair(['', '']);
      return;
    }

    setSelectedSpeaker((prev) =>
      prev === NARRATION_KEY || keys.includes(prev) ? prev : keys[0]
    );

    setAlternatePair((prev) => {
      const validA = keys.includes(prev[0]) ? prev[0] : keys[0] || '';
      const validB =
        keys.includes(prev[1]) && prev[1] !== validA
          ? prev[1]
          : keys.find((k) => k !== validA) || '';
      return [validA, validB];
    });
  }, [assetCharacters]);

  const handleSelectSpeaker = (speakerKey: string) => {
    const prevSpeaker = selectedSpeaker;
    setSelectedSpeaker(speakerKey);

    // Update alternating pair seamlessly when choosing a character
    if (speakerKey !== NARRATION_KEY) {
      setAlternatePair(([a, b]) => {
        if (speakerKey === a || speakerKey === b) {
          return [a, b];
        }
        const partner =
          prevSpeaker !== NARRATION_KEY && prevSpeaker !== speakerKey
            ? prevSpeaker
            : a && a !== speakerKey
              ? a
              : assetCharacters.find((c) => c.key !== speakerKey)?.key || '';
        return [speakerKey, partner];
      });
    }

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const scrollToTimelineEnd = () => {
    if (insertAfterIndex === null) {
      requestAnimationFrame(() => {
        timelineEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    }
  };

  const appendSnippet = (snippet: string) => {
    const nextContent = insertSnippetIntoScript(
      draft.content,
      snippet,
      blocks,
      insertAfterIndex
    );
    onUpdateDraft({ content: nextContent });

    // Advance mid-script insertion pointer so consecutive inserts stay in order
    if (insertAfterIndex !== null) {
      setInsertAfterIndex((prev) => (prev !== null ? prev + 1 : null));
    } else {
      scrollToTimelineEnd();
    }
  };

  const handleSendMessage = () => {
    const trimmed = messageText.trim();
    if (!trimmed) return;

    const line =
      selectedSpeaker === NARRATION_KEY
        ? trimmed
        : `${selectedSpeaker}: ${trimmed}`;

    appendSnippet(line);
    setMessageText('');

    // Alternating Mode (交互モード): automatically swap to partner speaker!
    if (alternateEnabled && selectedSpeaker !== NARRATION_KEY) {
      const [a, b] = alternatePair;
      if (a && b && a !== b) {
        const nextSpeaker = selectedSpeaker === a ? b : a;
        setSelectedSpeaker(nextSpeaker);
      }
    }

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Never submit while Japanese IME is composing
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;

    // Enter without Shift sends on desktop; Shift+Enter inserts line break
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleInsertPunctuation = (text: string, cursorBack: number) => {
    const el = inputRef.current;
    const start = el ? el.selectionStart : messageText.length;
    const end = el ? el.selectionEnd : messageText.length;
    const next = messageText.slice(0, start) + text + messageText.slice(end);
    const nextPos = start + text.length - cursorBack;
    setMessageText(next);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const startEditingBlock = (block: ScriptBlock) => {
    setEditingBlockId(block.id);
    if (block.kind === 'dialogue') {
      setEditingSpeaker(block.speaker || '');
      setEditingText(block.text || '');
    } else if (block.kind === 'title') {
      setEditingSpeaker('');
      setEditingText(block.text || '');
    } else {
      setEditingSpeaker('');
      setEditingText(block.rawText);
    }
  };

  const handleSaveBlockEdit = (block: ScriptBlock) => {
    let updatedRaw = editingText.trim();
    if (block.kind === 'dialogue') {
      const spk = editingSpeaker.trim();
      updatedRaw = spk ? `${spk}: ${editingText.trim()}` : editingText.trim();
    } else if (block.kind === 'title') {
      updatedRaw = `【タイトル】\n${editingText.trim() || '無題'}`;
    }

    if (updatedRaw) {
      const nextContent = replaceScriptBlock(draft.content, block, updatedRaw);
      onUpdateDraft({ content: nextContent });
    }
    setEditingBlockId(null);
    setSelectedBlockId(null);
  };

  const handleDeleteBlock = (block: ScriptBlock) => {
    const nextContent = deleteScriptBlock(draft.content, block);
    onUpdateDraft({ content: nextContent });
    setSelectedBlockId(null);
    setEditingBlockId(null);
    setInsertAfterIndex(null);
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= blocks.length) return;
    const first = direction === -1 ? blocks[targetIdx] : blocks[index];
    const second = direction === -1 ? blocks[index] : blocks[targetIdx];
    const nextContent = swapAdjacentBlocks(draft.content, first, second);
    onUpdateDraft({ content: nextContent });
    setSelectedBlockId(null);
  };

  const toggleCastMember = (key: string) => {
    setSelectedCast((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= 4) return [...prev.slice(1), key];
      return [...prev, key];
    });
  };

  const handleSheetInsertScene = (sceneKey: string) => {
    const telop = sceneTelop.trim();
    appendSnippet(telop ? `【シーン】${sceneKey}「${telop}」` : `【シーン】${sceneKey}`);
    setSceneTelop('');
    setIsSheetOpen(false);
  };

  const handleSheetInsertCast = () => {
    if (selectedCast.length === 0) return;
    appendSnippet(`【登場人物】${selectedCast.join('、')}`);
    // Also set alternating pair to first 2 selected cast members!
    if (selectedCast.length >= 2) {
      setAlternatePair([selectedCast[0], selectedCast[1]]);
      setSelectedSpeaker(selectedCast[0]);
    } else if (selectedCast.length === 1) {
      setSelectedSpeaker(selectedCast[0]);
    }
    setSelectedCast([]);
    setIsSheetOpen(false);
  };

  const activeSpeakerConfig =
    selectedSpeaker !== NARRATION_KEY
      ? resolveCharacterForDisplay(selectedSpeaker, draft.assetId, scenarios)
      : null;

  const partnerSpeaker =
    alternatePair[0] && alternatePair[1] && alternatePair[0] !== alternatePair[1]
      ? selectedSpeaker === alternatePair[0]
        ? alternatePair[1]
        : alternatePair[0]
      : '';

  const saveLabel = (() => {
    switch (saveStatus) {
      case 'unsaved':
        return '未保存';
      case 'saving':
        return '保存中...';
      case 'saved': {
        const t = formatTime(lastSavedAt || draft.updatedAt);
        return t ? `保存済 ${t}` : '保存済';
      }
      case 'error':
        return saveError || '保存失敗';
      default:
        return '同期済';
    }
  })();

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-100/80 relative">
      {/* Scrollable Chat Timeline */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 max-w-3xl w-full mx-auto">
        {blocks.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-600">
              下からキャラを選んでセリフを入力してください
            </p>
            <p className="text-xs text-slate-500">
              「＋」ボタンからシーン切替や登場人物も挿入できます
            </p>
          </div>
        ) : (
          blocks.map((block, idx) => {
            const isSelected = selectedBlockId === block.id;
            const isEditing = editingBlockId === block.id;
            const isInsertAnchor = insertAfterIndex === idx;

            // --- Structural Divider Blocks (Title, Asset, Scene, Cast, Spotlight, Item, End, Continue) ---
            if (block.kind !== 'dialogue' && block.kind !== 'narration') {
              const sceneThumb =
                block.kind === 'scene' && block.sceneName
                  ? scenarios[block.contextAssetId]?.scenes?.[block.sceneName]
                  : undefined;

              return (
                <div key={block.id} className="space-y-1.5">
                  <div
                    onClick={() => !isEditing && setSelectedBlockId(isSelected ? null : block.id)}
                    className={`mx-auto max-w-xl rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white border-teal-700 ring-1 ring-teal-700/20'
                        : 'bg-white/90 border-slate-200/90 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div
                        className="space-y-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={2}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBlockId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveBlockEdit(block)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                          >
                            更新
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        {block.kind === 'scene' && sceneThumb && (
                          <div className="w-14 h-9 rounded-md overflow-hidden bg-slate-900 shrink-0">
                            <SafeImage
                              src={sceneThumb}
                              alt={block.sceneName || 'シーン'}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        {block.kind === 'scene' && !sceneThumb && block.sceneName === '黒' && (
                          <div className="w-9 h-9 rounded-md bg-slate-900 border border-slate-300 shrink-0" />
                        )}
                        {block.kind === 'scene' && !sceneThumb && block.sceneName === '白' && (
                          <div className="w-9 h-9 rounded-md bg-white border border-slate-300 shrink-0" />
                        )}

                        <div className="flex-1 min-w-0">
                          {block.kind === 'title' && (
                            <>
                              <div className="text-[11px] font-medium text-slate-500">タイトル</div>
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {block.text || '（未入力）'}
                              </div>
                            </>
                          )}
                          {block.kind === 'asset' && (
                            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">アセット: {block.text}</span>
                            </div>
                          )}
                          {block.kind === 'scene' && (
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 truncate">
                                シーン: {block.sceneName}
                                {block.sceneTitle ? `「${block.sceneTitle}」` : ''}
                              </div>
                            </div>
                          )}
                          {block.kind === 'cast' && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-700 truncate">
                                登場人物: {(block.characters || []).join('、')}
                              </span>
                              <div className="flex -space-x-1.5 shrink-0">
                                {(block.characters || []).slice(0, 4).map((name) => {
                                  const cfg = resolveCharacterForDisplay(
                                    name,
                                    block.contextAssetId,
                                    scenarios
                                  );
                                  return (
                                    <div
                                      key={name}
                                      className="w-6 h-6 rounded-full overflow-hidden border border-white bg-slate-200"
                                    >
                                      <SafeImage
                                        src={cfg?.avatarUrl}
                                        alt={name}
                                        fallbackLabel={name}
                                        fallbackColor={cfg?.color}
                                        className="w-full h-full object-cover object-top"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {block.kind === 'spotlight' && (
                            <div className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>スポット: {block.speaker}</span>
                            </div>
                          )}
                          {block.kind === 'spotlight-end' && (
                            <div className="text-xs text-slate-500 text-center">スポット終了</div>
                          )}
                          {block.kind === 'item' && (
                            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                              <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span>アイテム表示: {block.itemName}</span>
                            </div>
                          )}
                          {block.kind === 'end' && (
                            <div className="text-xs font-semibold text-slate-500 text-center">
                              ── おわり ──
                            </div>
                          )}
                          {block.kind === 'continue' && (
                            <div className="text-xs text-slate-600 text-center truncate">
                              ── 続く {block.url ? `(${block.url})` : ''} ──
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action Row on Tap */}
                    {isSelected && !isEditing && (
                      <div
                        className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setInsertAfterIndex(idx);
                            setSelectedBlockId(null);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-lg cursor-pointer"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                          <span>直後に挿入</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingBlock(block)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveBlock(idx, -1)}
                          aria-label="上へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          onClick={() => handleMoveBlock(idx, 1)}
                          aria-label="下へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block)}
                          aria-label="削除"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isInsertAnchor && (
                    <div className="flex items-center justify-center gap-2 py-1 text-xs font-medium text-teal-800">
                      <span>▼ ここに新しい行を挿入中</span>
                      <button
                        type="button"
                        onClick={() => setInsertAfterIndex(null)}
                        className="underline cursor-pointer"
                      >
                        末尾に戻す
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            // --- Narration Block ---
            if (block.kind === 'narration') {
              return (
                <div key={block.id} className="space-y-1.5">
                  <div
                    onClick={() => !isEditing && setSelectedBlockId(isSelected ? null : block.id)}
                    className={`mx-auto max-w-xl rounded-xl px-4 py-2.5 text-sm leading-relaxed border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-200/80 border-teal-700 text-slate-900'
                        : 'bg-slate-200/50 border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={2}
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBlockId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-white rounded-lg cursor-pointer"
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveBlockEdit(block)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg cursor-pointer"
                          >
                            更新
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{block.text}</p>
                    )}

                    {isSelected && !isEditing && (
                      <div
                        className="mt-2 pt-2 border-t border-slate-300/60 flex flex-wrap items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setInsertAfterIndex(idx);
                            setSelectedBlockId(null);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-white/80 rounded-lg cursor-pointer"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                          <span>直後に挿入</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingBlock(block)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white/80 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveBlock(idx, -1)}
                          aria-label="上へ移動"
                          className="p-1.5 text-slate-600 hover:bg-white/80 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          onClick={() => handleMoveBlock(idx, 1)}
                          aria-label="下へ移動"
                          className="p-1.5 text-slate-600 hover:bg-white/80 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block)}
                          aria-label="削除"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isInsertAnchor && (
                    <div className="flex items-center justify-center gap-2 py-1 text-xs font-medium text-teal-800">
                      <span>▼ ここに新しい行を挿入中</span>
                      <button
                        type="button"
                        onClick={() => setInsertAfterIndex(null)}
                        className="underline cursor-pointer"
                      >
                        末尾に戻す
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            // --- Dialogue Chat Bubble ---
            const charCfg = resolveCharacterForDisplay(
              block.speaker,
              block.contextAssetId,
              scenarios
            );
            const isRight = charCfg?.position === 'right';

            return (
              <div key={block.id} className="space-y-1.5">
                <div
                  className={`flex items-start gap-2.5 ${
                    isRight ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {/* Character Avatar (tap to quickly pick this speaker!) */}
                  <button
                    type="button"
                    onClick={() => block.speaker && handleSelectSpeaker(block.speaker)}
                    title={`${block.speaker} を発言者に選択`}
                    className="w-10 h-10 rounded-full overflow-hidden border border-slate-200 bg-white shrink-0 mt-0.5 cursor-pointer"
                  >
                    <SafeImage
                      src={charCfg?.avatarUrl}
                      alt={block.speaker || 'キャラ'}
                      fallbackLabel={block.speaker}
                      fallbackColor={charCfg?.color}
                      className="w-full h-full object-cover object-top"
                    />
                  </button>

                  {/* Speech Bubble */}
                  <div
                    onClick={() => !isEditing && setSelectedBlockId(isSelected ? null : block.id)}
                    className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white border-teal-700 ring-1 ring-teal-700/20'
                        : isRight
                          ? 'bg-teal-50/70 border-teal-200/80 hover:border-teal-300'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2 min-w-[220px]" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={editingSpeaker}
                          onChange={(e) => setEditingSpeaker(e.target.value)}
                          placeholder="役名"
                          className="w-full px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
                        />
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={2}
                          className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBlockId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveBlockEdit(block)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg cursor-pointer"
                          >
                            更新
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: charCfg?.color || '#64748b' }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-bold text-slate-700">
                            {block.speaker}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                          {block.text}
                        </p>
                      </>
                    )}

                    {isSelected && !isEditing && (
                      <div
                        className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setInsertAfterIndex(idx);
                            setSelectedBlockId(null);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-lg cursor-pointer"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                          <span>直後に挿入</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingBlock(block)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveBlock(idx, -1)}
                          aria-label="上へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1}
                          onClick={() => handleMoveBlock(idx, 1)}
                          aria-label="下へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block)}
                          aria-label="削除"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {isInsertAnchor && (
                  <div className="flex items-center justify-center gap-2 py-1 text-xs font-medium text-teal-800">
                    <span>▼ ここに新しい行を挿入中</span>
                    <button
                      type="button"
                      onClick={() => setInsertAfterIndex(null)}
                      className="underline cursor-pointer"
                    >
                      末尾に戻す
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={timelineEndRef} className="h-2" />
      </div>

      {/* Bottom Thumb-Zone Composer Dock */}
      <div className="shrink-0 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
        <div className="max-w-3xl mx-auto px-2.5 sm:px-4 pt-2 pb-2.5 space-y-2">
          {/* Row 1: Character Avatar Strip + Alternating Toggle (交互モード) */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar">
              {assetCharacters.map((char) => {
                const isActive = selectedSpeaker === char.key;
                const isNextPartner =
                  alternateEnabled &&
                  selectedSpeaker !== NARRATION_KEY &&
                  partnerSpeaker === char.key;

                return (
                  <button
                    key={char.key}
                    type="button"
                    onClick={() => handleSelectSpeaker(char.key)}
                    className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 min-h-[40px] rounded-full border transition-colors shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : isNextPartner
                          ? 'bg-teal-50 border-teal-300 text-teal-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-full overflow-hidden bg-white shrink-0">
                      <SafeImage
                        src={char.avatarUrl}
                        alt={char.displayName}
                        fallbackLabel={char.displayName}
                        fallbackColor={char.color}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <span className="text-xs font-semibold whitespace-nowrap">
                      {char.displayName || char.key}
                    </span>
                  </button>
                );
              })}

              {/* Narration Selector */}
              <button
                type="button"
                onClick={() => handleSelectSpeaker(NARRATION_KEY)}
                className={`flex items-center gap-1 px-3 py-1 min-h-[40px] rounded-full border text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                  selectedSpeaker === NARRATION_KEY
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>ナレ</span>
              </button>
            </div>

            {/* Alternating Speaker Mode Button (交互モード) */}
            <button
              type="button"
              onClick={() => setAlternateEnabled((prev) => !prev)}
              aria-pressed={alternateEnabled}
              title={
                alternateEnabled && partnerSpeaker
                  ? `交互モードON: 送信後に「${partnerSpeaker}」へ自動切替`
                  : '交互モードを切替'
              }
              className={`inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-xl border text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                alternateEnabled
                  ? 'bg-teal-50 border-teal-600 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>交互</span>
            </button>
          </div>

          {/* Row 2: Punctuation Chips + Live Alternating Hint & Save Status */}
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-1 overflow-x-auto">
              {PUNCTUATION_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => handleInsertPunctuation(chip.text, chip.cursorBack)}
                  className="px-2.5 py-1 min-h-[30px] text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              {alternateEnabled && selectedSpeaker !== NARRATION_KEY && partnerSpeaker && (
                <span className="hidden sm:inline text-teal-700">
                  次: {partnerSpeaker}
                </span>
              )}
              <span
                className={
                  saveStatus === 'error'
                    ? 'text-red-700 font-medium'
                    : saveStatus === 'saved'
                      ? 'text-teal-700'
                      : 'text-slate-500'
                }
              >
                {saveLabel}
              </span>
              {saveStatus === 'error' && (
                <button
                  type="button"
                  onClick={onManualSave}
                  className="text-slate-700 underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>再試行</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 3: Plus Menu + Dialogue Text Input + Send Button */}
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setIsSheetOpen(true)}
              aria-label="シーン・登場人物・演出を挿入"
              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 relative">
              <textarea
                ref={inputRef}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                onKeyDown={handleInputKeyDown}
                rows={1}
                placeholder={
                  selectedSpeaker === NARRATION_KEY
                    ? 'ナレーションを入力...'
                    : `${activeSpeakerConfig?.displayName || selectedSpeaker} のセリフを入力...`
                }
                className="w-full min-h-[44px] max-h-28 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-700 resize-none leading-snug"
              />
            </div>

            <button
              type="button"
              onClick={handleSendMessage}
              disabled={!messageText.trim()}
              aria-label="セリフを追加"
              className="w-11 h-11 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Sheet for Inserting Scenes, Cast, Effects, Items, Structure */}
      {isSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setIsSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="演出・タグ挿入メニュー"
        >
          <div
            className="w-full sm:max-w-lg max-h-[82dvh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Grab Handle + Header */}
            <div className="px-4 pt-3 pb-3 border-b border-slate-200 space-y-3 shrink-0">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">演出・シーンを挿入</span>
                <button
                  type="button"
                  onClick={() => setIsSheetOpen(false)}
                  aria-label="閉じる"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Sheet Tabs */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSheetTab('scenes')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sheetTab === 'scenes'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  シーン背景
                </button>
                <button
                  type="button"
                  onClick={() => setSheetTab('cast')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sheetTab === 'cast'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  登場人物
                </button>
                <button
                  type="button"
                  onClick={() => setSheetTab('effects')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    sheetTab === 'effects'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  演出・構造
                </button>
              </div>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {sheetTab === 'scenes' && (
                <>
                  <div>
                    <label
                      htmlFor="sheet-scene-telop"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      中央テロップ（任意）
                    </label>
                    <input
                      id="sheet-scene-telop"
                      type="text"
                      value={sceneTelop}
                      onChange={(e) => setSceneTelop(e.target.value)}
                      placeholder="例: 第2幕 夕方"
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-teal-700"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {assetScenes.map(([key, url]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSheetInsertScene(key)}
                        className="text-left rounded-xl border border-slate-200 overflow-hidden bg-white hover:border-teal-700 transition-colors cursor-pointer"
                      >
                        <div className="aspect-video bg-slate-900">
                          <SafeImage
                            src={url}
                            alt={key}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="px-2.5 py-2 text-xs font-semibold text-slate-900 truncate">
                          {key}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                    {SOLID_COLOR_SCENES.map((bg) => (
                      <button
                        key={bg.key}
                        type="button"
                        onClick={() => handleSheetInsertScene(bg.key)}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-white hover:border-teal-700 cursor-pointer"
                      >
                        <span
                          className="w-7 h-7 rounded-md border border-slate-300 shrink-0"
                          style={{ backgroundColor: bg.swatch }}
                        />
                        <span className="text-xs font-semibold text-slate-800">{bg.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {sheetTab === 'cast' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>場面に出すキャラをタップ（最大4名）</span>
                    <span className="tabular-nums font-semibold">{selectedCast.length} / 4</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {assetCharacters.map((char) => {
                      const isChecked = selectedCast.includes(char.key);
                      return (
                        <button
                          key={char.key}
                          type="button"
                          onClick={() => toggleCastMember(char.key)}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-teal-50 border-teal-700'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-100 shrink-0">
                            <SafeImage
                              src={char.avatarUrl}
                              alt={char.displayName}
                              fallbackLabel={char.displayName}
                              fallbackColor={char.color}
                              className="w-full h-full object-cover object-top"
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-900 truncate flex-1">
                            {char.displayName || char.key}
                          </span>
                          {isChecked && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={selectedCast.length === 0}
                    onClick={handleSheetInsertCast}
                    className="w-full py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-xl transition-colors cursor-pointer"
                  >
                    【登場人物】を挿入（{selectedCast.join('、') || '未選択'}）
                  </button>
                </div>
              )}

              {sheetTab === 'effects' && (
                <div className="space-y-4">
                  {/* Spotlight */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                      <span>スポット演出</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedSpeaker !== NARRATION_KEY && (
                        <button
                          type="button"
                          onClick={() => {
                            appendSnippet(`【スポット】${selectedSpeaker}`);
                            setIsSheetOpen(false);
                          }}
                          className="px-3 py-2 text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-300 rounded-xl cursor-pointer"
                        >
                          【スポット】{selectedSpeaker}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          appendSnippet('【スポット終了】');
                          setIsSheetOpen(false);
                        }}
                        className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl cursor-pointer"
                      >
                        【スポット終了】
                      </button>
                    </div>
                  </div>

                  {/* Items */}
                  {allItems.length > 0 && (
                    <div className="space-y-2 pt-3 border-t border-slate-100">
                      <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-slate-500" />
                        <span>アイテム表示</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {allItems.map((it) => (
                          <button
                            key={`${it.assetId}-${it.key}`}
                            type="button"
                            onClick={() => {
                              appendSnippet(`【アイテム】${it.key}`);
                              setIsSheetOpen(false);
                            }}
                            className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 bg-white hover:border-teal-700 text-left cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-md overflow-hidden bg-slate-100 shrink-0">
                              <SafeImage
                                src={it.imageUrl}
                                alt={it.name}
                                fallbackLabel={it.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {it.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Asset Switch */}
                  <div className="space-y-2 pt-3 border-t border-slate-100">
                    <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-slate-500" />
                      <span>アセット切替</span>
                    </div>
                    <select
                      value={draft.assetId}
                      onChange={(e) => onUpdateDraft({ assetId: e.target.value })}
                      className="w-full px-3 py-2.5 text-xs font-medium border border-slate-200 rounded-xl bg-slate-50"
                    >
                      {Object.keys(scenarios).map((id) => (
                        <option key={id} value={id}>
                          パレット切替: {id}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        appendSnippet(`【${draft.assetId}】`);
                        setIsSheetOpen(false);
                      }}
                      className="w-full py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
                    >
                      本文に【{draft.assetId}】を挿入
                    </button>
                  </div>

                  {/* Title & End/Continue */}
                  <div className="space-y-2 pt-3 border-t border-slate-100">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        placeholder="エピソードタイトル"
                        className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          appendSnippet(`【タイトル】\n${titleDraft.trim() || draft.title}`);
                          setTitleDraft('');
                          setIsSheetOpen(false);
                        }}
                        className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        【タイトル】
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={continueUrl}
                        onChange={(e) => setContinueUrl(e.target.value)}
                        placeholder="次話URL (任意)"
                        className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          appendSnippet(
                            continueUrl.trim() ? `【続く】\n${continueUrl.trim()}` : '【続く】\nhttps://'
                          );
                          setContinueUrl('');
                          setIsSheetOpen(false);
                        }}
                        className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        【続く】
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        appendSnippet('【おわり】');
                        setIsSheetOpen(false);
                      }}
                      className="w-full py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                    >
                      【おわり】を挿入
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
