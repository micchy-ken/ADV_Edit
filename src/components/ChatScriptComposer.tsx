/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CharacterConfig, EditorDraft, ItemConfig, SaveStatus, ScenarioConfig } from '../types';
import type { PlayerTargetConfig } from '../services/githubScenarioSync';
import {
  deleteScriptBlock,
  formatCrossAssetToken,
  insertSnippetAtSlot,
  moveScriptBlockToSlot,
  parseCrossAssetToken,
  parseScriptBlocks,
  replaceScriptBlock,
  resolveCharacterForDisplay,
  resolveCharacterWithSource,
  ResolvedCastMember,
  resolveSceneImageUrl,
  ScriptBlock,
  swapAdjacentBlocks,
} from '../utils/scriptLines';
import SafeImage from './SafeImage';
import PasteAssignModal from './PasteAssignModal';
import MessageSplitModal, {
  MESSAGE_LENGTH_WARNING_THRESHOLD,
} from './MessageSplitModal';
import {
  SharedCastSelector,
  SharedSceneInsertPanel,
  SharedStructureEffectsPanel,
  SOLID_COLOR_SCENES,
} from './SharedInsertPanels';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ClipboardPaste,
  CornerDownRight,
  GripVertical,
  Layers,
  MessageSquare,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';

interface ChatScriptComposerProps {
  draft: EditorDraft;
  scenarios: Record<string, ScenarioConfig>;
  playerTarget: PlayerTargetConfig;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  saveError: string | null;
  onUpdateDraft: (patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>) => void;
  onManualSave: () => void;
  onPlayFromHere: (blockIndex: number) => void;
}

type SheetTab = 'scenes' | 'cast' | 'effects';

const NARRATION_KEY = '__narration__';
const MAX_CAST_COUNT = 4;

const PUNCTUATION_CHIPS = [
  { label: '……', text: '……', cursorBack: 0 },
  { label: '「」', text: '「」', cursorBack: 1 },
  { label: '！？', text: '！？', cursorBack: 0 },
  { label: '――', text: '――', cursorBack: 0 },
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

function resolveItemForDisplay(
  itemToken: string | undefined,
  contextAssetId: string,
  scenarios: Record<string, ScenarioConfig>
): { item: ItemConfig; sourceAssetId: string } | null {
  if (!itemToken) return null;
  const parsed = parseCrossAssetToken(itemToken);
  const targetName = parsed.name;
  if (!targetName) return null;

  const findInScenario = (sc: ScenarioConfig | undefined): ItemConfig | null => {
    if (!sc?.items) return null;
    if (sc.items[targetName]) return sc.items[targetName];
    for (const cfg of Object.values(sc.items)) {
      if (cfg.key === targetName || cfg.name === targetName) return cfg;
    }
    return null;
  };

  if (parsed.assetId && scenarios[parsed.assetId]) {
    const found = findInScenario(scenarios[parsed.assetId]);
    if (found) return { item: found, sourceAssetId: parsed.assetId };
  }

  const contextSc = scenarios[contextAssetId];
  const inContext = findInScenario(contextSc);
  if (inContext && contextSc) return { item: inContext, sourceAssetId: contextSc.id };

  for (const sc of Object.values(scenarios)) {
    const found = findInScenario(sc);
    if (found) return { item: found, sourceAssetId: sc.id };
  }
  return null;
}

function getRegisteredCastAt(
  allBlocks: ScriptBlock[],
  scenarios: Record<string, ScenarioConfig>,
  defaultAssetId: string,
  upToIndex: number
): ResolvedCastMember[] {
  const maxIdx = Math.min(upToIndex, allBlocks.length - 1);
  for (let i = maxIdx; i >= 0; i--) {
    const b = allBlocks[i];
    if (b.kind === 'cast') {
      const seen = new Set<string>();
      const matched: ResolvedCastMember[] = [];
      const ctxAssetId = b.contextAssetId || defaultAssetId;
      for (const rawName of b.characters || []) {
        const resolved = resolveCharacterWithSource(rawName, ctxAssetId, scenarios);
        if (resolved) {
          const uid = `${resolved.sourceAssetId}::${resolved.char.key}`;
          if (!seen.has(uid)) {
            seen.add(uid);
            matched.push(resolved);
            if (matched.length >= MAX_CAST_COUNT) break;
          }
        }
      }
      return matched;
    }
  }
  return [];
}

export default function ChatScriptComposer({
  draft,
  scenarios,
  playerTarget,
  saveStatus,
  lastSavedAt,
  saveError,
  onUpdateDraft,
  onManualSave,
  onPlayFromHere,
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

  const assetItems = useMemo(() => {
    if (!activeAsset?.items) return [];
    return Object.values(activeAsset.items);
  }, [activeAsset]);

  const blocks = useMemo(
    () => parseScriptBlocks(draft.content, scenarios, draft.assetId),
    [draft.content, scenarios, draft.assetId]
  );

  // Composer input state & movable Insertion Cursor Bar slot (0..blocks.length)
  // null means anchored to defaultBottomSlot (right before trailing 【おわり】/【続く】)
  const [messageText, setMessageText] = useState('');
  const [customInsertSlot, setCustomInsertSlot] = useState<number | null>(null);
  const [isDraggingBar, setIsDraggingBar] = useState(false);
  const [dragTargetSlot, setDragTargetSlot] = useState<number | null>(null);
  const [dragPointerY, setDragPointerY] = useState<number>(0);

  // Block D&D reordering state
  const [draggingBlockIndex, setDraggingBlockIndex] = useState<number | null>(null);
  const [blockDragTargetSlot, setBlockDragTargetSlot] = useState<number | null>(null);
  const [blockDragPointerY, setBlockDragPointerY] = useState<number>(0);

  const defaultBottomSlot = useMemo(() => {
    let slot = blocks.length;
    while (
      slot > 0 &&
      (blocks[slot - 1].kind === 'end' || blocks[slot - 1].kind === 'continue')
    ) {
      slot--;
    }
    return slot;
  }, [blocks]);

  const minInsertSlot = useMemo(() => {
    const firstAssetIdx = blocks.findIndex((b) => b.kind === 'asset');
    return firstAssetIdx !== -1 ? Math.min(firstAssetIdx + 1, defaultBottomSlot) : 0;
  }, [blocks, defaultBottomSlot]);

  const effectiveInsertSlot =
    customInsertSlot === null
      ? defaultBottomSlot
      : Math.max(minInsertSlot, Math.min(customInsertSlot, blocks.length));

  const isAtDefaultBottom = effectiveInsertSlot === defaultBottomSlot;
  const hasTrailingEnd = defaultBottomSlot < blocks.length;

  // Characters currently registered in 【登場人物】 at the insertion bar's position (regular + guests)
  const activeCastMembers = useMemo(
    () =>
      getRegisteredCastAt(
        blocks,
        scenarios,
        draft.assetId,
        effectiveInsertSlot - 1
      ),
    [blocks, scenarios, draft.assetId, effectiveInsertSlot]
  );

  const activeCastCharacters = useMemo<CharacterConfig[]>(
    () => activeCastMembers.map((m) => m.char),
    [activeCastMembers]
  );

  // Active speaker & Alternating mode (交互モード)
  const [selectedSpeaker, setSelectedSpeaker] = useState<string>(
    () => activeCastCharacters[0]?.key || NARRATION_KEY
  );
  const [alternateEnabled, setAlternateEnabled] = useState<boolean>(true);
  const [alternatePair, setAlternatePair] = useState<[string, string]>(() => [
    activeCastCharacters[0]?.key || '',
    activeCastCharacters[1]?.key || '',
  ]);

  // Inline block action & editing state
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingSpeaker, setEditingSpeaker] = useState<string>('');
  const [editingText, setEditingText] = useState<string>('');
  const [editingSceneAssetId, setEditingSceneAssetId] = useState<string>('');
  const [editingSceneKey, setEditingSceneKey] = useState<string>('');
  const [editingSceneTelop, setEditingSceneTelop] = useState<string>('');
  const [editingCastKeys, setEditingCastKeys] = useState<string[]>([]);

  // Bottom sheet state for Scenes / Cast / Effects
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>('scenes');
  const [selectedCast, setSelectedCast] = useState<string[]>([]);

  // Bulk Paste & Line-by-Line Assignment Modal state
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteInitialText, setPasteInitialText] = useState('');

  // Enlarged Tap-to-Split Modal state
  const [splittingLineIndex, setSplittingLineIndex] = useState<number | null>(null);
  const [splitContinuationNotice, setSplitContinuationNotice] = useState<string | null>(null);
  const [hasSplitInSession, setHasSplitInSession] = useState(false);

  const splittingBlock = useMemo(() => {
    if (splittingLineIndex === null) return null;
    return (
      blocks.find(
        (b) =>
          b.startLine === splittingLineIndex &&
          (b.kind === 'dialogue' || b.kind === 'narration')
      ) ?? null
    );
  }, [blocks, splittingLineIndex]);

  const splittingSpeakerConfig = useMemo(() => {
    if (!splittingBlock || splittingBlock.kind !== 'dialogue') return null;
    return resolveCharacterForDisplay(
      splittingBlock.speaker,
      splittingBlock.contextAssetId,
      scenarios
    );
  }, [splittingBlock, scenarios]);

  // Item Image Picker Modal state (editing an existing 【アイテム】 block)
  const [editingItemLineIndex, setEditingItemLineIndex] = useState<number | null>(null);
  const [editingItemAssetId, setEditingItemAssetId] = useState<string>('');
  const [editingItemKey, setEditingItemKey] = useState<string>('');

  const editingItemBlock = useMemo(() => {
    if (editingItemLineIndex === null) return null;
    return (
      blocks.find(
        (b) => b.startLine === editingItemLineIndex && b.kind === 'item'
      ) ?? null
    );
  }, [blocks, editingItemLineIndex]);

  useEffect(() => {
    if (!editingItemBlock) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingItemLineIndex(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingItemBlock]);

  const timelineContainerRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Array<HTMLDivElement | null>>([]);
  const insertBarRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Refs for rock-solid window-level insertion bar dragging & rAF edge auto-scroll
  const dragActiveRef = useRef(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragPointerYRef = useRef<number>(0);
  const dragTargetSlotRef = useRef<number>(effectiveInsertSlot);
  const dragAutoScrollRafRef = useRef<number | null>(null);
  const minInsertSlotRef = useRef(minInsertSlot);
  minInsertSlotRef.current = minInsertSlot;
  const blocksLengthRef = useRef(blocks.length);
  blocksLengthRef.current = blocks.length;
  const defaultBottomSlotRef = useRef(defaultBottomSlot);
  defaultBottomSlotRef.current = defaultBottomSlot;

  // Refs for window-level block D&D reordering & rAF edge auto-scroll
  const blockDragActiveRef = useRef(false);
  const blockDragFromIdxRef = useRef<number | null>(null);
  const blockDragMinSlotRef = useRef<number>(0);
  const blockDragMaxSlotRef = useRef<number>(blocks.length);
  const blockDragPointerIdRef = useRef<number | null>(null);
  const blockDragPointerYRef = useRef<number>(0);
  const blockDragTargetSlotRef = useRef<number | null>(null);
  const blockDragAutoScrollRafRef = useRef<number | null>(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const draftContentRef = useRef(draft.content);
  draftContentRef.current = draft.content;
  const onUpdateDraftRef = useRef(onUpdateDraft);
  onUpdateDraftRef.current = onUpdateDraft;

  // Sync speaker & alternating pair strictly to characters registered in 【登場人物】
  useEffect(() => {
    const keys = activeCastCharacters.map((c) => c.key);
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
  }, [activeCastCharacters]);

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
              : activeCastCharacters.find((c) => c.key !== speakerKey)?.key || '';
        return [speakerKey, partner];
      });
    }

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const scrollToInsertBar = () => {
    requestAnimationFrame(() => {
      insertBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const moveInsertBarTo = (slot: number, shouldScroll = true) => {
    const clamped = Math.max(minInsertSlot, Math.min(slot, blocks.length));
    setCustomInsertSlot(clamped === defaultBottomSlot ? null : clamped);
    if (shouldScroll) {
      scrollToInsertBar();
    }
  };

  const moveInsertBarBy = (delta: -1 | 1) => {
    moveInsertBarTo(effectiveInsertSlot + delta, true);
  };

  const computeSlotFromClientY = (clientY: number): number => {
    const len = blocksLengthRef.current;
    let targetSlot = len;
    for (let i = 0; i < len; i++) {
      const el = blockRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (clientY < midY) {
        targetSlot = i;
        break;
      }
    }
    return Math.max(minInsertSlotRef.current, Math.min(targetSlot, len));
  };

  const handleBarPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    dragActiveRef.current = true;
    dragPointerIdRef.current = e.pointerId;
    dragPointerYRef.current = e.clientY;
    dragTargetSlotRef.current = effectiveInsertSlot;

    setDragPointerY(e.clientY);
    setDragTargetSlot(effectiveInsertSlot);
    setIsDraggingBar(true);
  };

  // Window-level pointer tracking & continuous rAF edge auto-scroll during insertion bar drag
  useEffect(() => {
    if (!isDraggingBar) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const updateTargetFromY = (clientY: number) => {
      const nextSlot = computeSlotFromClientY(clientY);
      if (nextSlot !== dragTargetSlotRef.current) {
        dragTargetSlotRef.current = nextSlot;
        setDragTargetSlot(nextSlot);
      }
    };

    const runAutoScrollFrame = () => {
      if (!dragActiveRef.current) {
        dragAutoScrollRafRef.current = null;
        return;
      }

      const container = timelineContainerRef.current;
      if (container) {
        const cRect = container.getBoundingClientRect();
        const y = dragPointerYRef.current;
        const edgeZone = 84;
        let scrollDelta = 0;

        if (y < cRect.top + edgeZone) {
          const intensity = Math.min(1.8, (cRect.top + edgeZone - y) / edgeZone);
          scrollDelta = -Math.max(3, Math.round(intensity * intensity * 14));
        } else if (y > cRect.bottom - edgeZone) {
          const intensity = Math.min(1.8, (y - (cRect.bottom - edgeZone)) / edgeZone);
          scrollDelta = Math.max(3, Math.round(intensity * intensity * 14));
        }

        if (scrollDelta !== 0) {
          const beforeTop = container.scrollTop;
          container.scrollTop += scrollDelta;
          if (container.scrollTop !== beforeTop) {
            updateTargetFromY(y);
          }
        }
      }

      dragAutoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollFrame);
    };

    dragAutoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollFrame);

    const handleWindowPointerMove = (ev: PointerEvent) => {
      if (!dragActiveRef.current) return;
      if (dragPointerIdRef.current !== null && ev.pointerId !== dragPointerIdRef.current) {
        return;
      }
      dragPointerYRef.current = ev.clientY;
      setDragPointerY(ev.clientY);
      updateTargetFromY(ev.clientY);
    };

    const finishDrag = (ev: PointerEvent) => {
      if (!dragActiveRef.current) return;
      if (dragPointerIdRef.current !== null && ev.pointerId !== dragPointerIdRef.current) {
        return;
      }
      dragActiveRef.current = false;
      dragPointerIdRef.current = null;
      if (dragAutoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(dragAutoScrollRafRef.current);
        dragAutoScrollRafRef.current = null;
      }

      const finalSlot = dragTargetSlotRef.current;
      setCustomInsertSlot(finalSlot === defaultBottomSlotRef.current ? null : finalSlot);
      setIsDraggingBar(false);
      setDragTargetSlot(null);
      scrollToInsertBar();
    };

    const preventTouchScroll = (ev: TouchEvent) => {
      if (dragActiveRef.current) {
        ev.preventDefault();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    return () => {
      dragActiveRef.current = false;
      if (dragAutoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(dragAutoScrollRafRef.current);
        dragAutoScrollRafRef.current = null;
      }
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [isDraggingBar]);

  const computeBlockDragSlotFromClientY = (
    clientY: number,
    minSlot: number,
    maxSlot: number
  ): number => {
    const len = blocksLengthRef.current;
    let targetSlot = len;
    for (let i = 0; i < len; i++) {
      const el = blockRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (clientY < midY) {
        targetSlot = i;
        break;
      }
    }
    return Math.max(minSlot, Math.min(targetSlot, maxSlot));
  };

  const handleBlockDragPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    blockIdx: number
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const block = blocks[blockIdx];
    if (!block || block.kind === 'asset') return;

    e.preventDefault();
    e.stopPropagation();

    // Respect fixed 【アセット】 boundaries so blocks cannot cross over an asset block
    let minSlot = 0;
    for (let i = blockIdx - 1; i >= 0; i--) {
      if (blocks[i]?.kind === 'asset') {
        minSlot = i + 1;
        break;
      }
    }
    let maxSlot = blocks.length;
    for (let i = blockIdx + 1; i < blocks.length; i++) {
      if (blocks[i]?.kind === 'asset') {
        maxSlot = i;
        break;
      }
    }

    setSelectedBlockId(null);
    setEditingBlockId(null);

    blockDragActiveRef.current = true;
    blockDragFromIdxRef.current = blockIdx;
    blockDragMinSlotRef.current = minSlot;
    blockDragMaxSlotRef.current = maxSlot;
    blockDragPointerIdRef.current = e.pointerId;
    blockDragPointerYRef.current = e.clientY;
    blockDragTargetSlotRef.current = blockIdx;

    setBlockDragPointerY(e.clientY);
    setBlockDragTargetSlot(blockIdx);
    setDraggingBlockIndex(blockIdx);
  };

  // Window-level pointer tracking & continuous rAF edge auto-scroll during block D&D
  useEffect(() => {
    if (draggingBlockIndex === null) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const updateTargetFromY = (clientY: number) => {
      const nextSlot = computeBlockDragSlotFromClientY(
        clientY,
        blockDragMinSlotRef.current,
        blockDragMaxSlotRef.current
      );
      if (nextSlot !== blockDragTargetSlotRef.current) {
        blockDragTargetSlotRef.current = nextSlot;
        setBlockDragTargetSlot(nextSlot);
      }
    };

    const runAutoScrollFrame = () => {
      if (!blockDragActiveRef.current) {
        blockDragAutoScrollRafRef.current = null;
        return;
      }

      const container = timelineContainerRef.current;
      if (container) {
        const cRect = container.getBoundingClientRect();
        const y = blockDragPointerYRef.current;
        const edgeZone = 84;
        let scrollDelta = 0;

        if (y < cRect.top + edgeZone) {
          const intensity = Math.min(1.8, (cRect.top + edgeZone - y) / edgeZone);
          scrollDelta = -Math.max(3, Math.round(intensity * intensity * 14));
        } else if (y > cRect.bottom - edgeZone) {
          const intensity = Math.min(1.8, (y - (cRect.bottom - edgeZone)) / edgeZone);
          scrollDelta = Math.max(3, Math.round(intensity * intensity * 14));
        }

        if (scrollDelta !== 0) {
          const beforeTop = container.scrollTop;
          container.scrollTop += scrollDelta;
          if (container.scrollTop !== beforeTop) {
            updateTargetFromY(y);
          }
        }
      }

      blockDragAutoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollFrame);
    };

    blockDragAutoScrollRafRef.current = window.requestAnimationFrame(runAutoScrollFrame);

    const stopBlockDrag = (commit: boolean) => {
      if (!blockDragActiveRef.current) return;
      blockDragActiveRef.current = false;
      blockDragPointerIdRef.current = null;
      if (blockDragAutoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(blockDragAutoScrollRafRef.current);
        blockDragAutoScrollRafRef.current = null;
      }

      const fromIdx = blockDragFromIdxRef.current;
      const finalSlot = blockDragTargetSlotRef.current;
      blockDragFromIdxRef.current = null;

      if (
        commit &&
        fromIdx !== null &&
        finalSlot !== null &&
        finalSlot !== fromIdx &&
        finalSlot !== fromIdx + 1
      ) {
        const nextContent = moveScriptBlockToSlot(
          draftContentRef.current,
          blocksRef.current,
          fromIdx,
          finalSlot
        );
        if (nextContent !== draftContentRef.current) {
          onUpdateDraftRef.current({ content: nextContent });
        }
      }

      setDraggingBlockIndex(null);
      setBlockDragTargetSlot(null);
    };

    const handleWindowPointerMove = (ev: PointerEvent) => {
      if (!blockDragActiveRef.current) return;
      if (
        blockDragPointerIdRef.current !== null &&
        ev.pointerId !== blockDragPointerIdRef.current
      ) {
        return;
      }
      blockDragPointerYRef.current = ev.clientY;
      setBlockDragPointerY(ev.clientY);
      updateTargetFromY(ev.clientY);
    };

    const handleWindowPointerUp = (ev: PointerEvent) => {
      if (
        blockDragPointerIdRef.current !== null &&
        ev.pointerId !== blockDragPointerIdRef.current
      ) {
        return;
      }
      stopBlockDrag(true);
    };

    const handleWindowPointerCancel = (ev: PointerEvent) => {
      if (
        blockDragPointerIdRef.current !== null &&
        ev.pointerId !== blockDragPointerIdRef.current
      ) {
        return;
      }
      stopBlockDrag(false);
    };

    const handleWindowKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        stopBlockDrag(false);
      }
    };

    const preventTouchScroll = (ev: TouchEvent) => {
      if (blockDragActiveRef.current) {
        ev.preventDefault();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);
    window.addEventListener('keydown', handleWindowKeyDown);
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });

    return () => {
      blockDragActiveRef.current = false;
      if (blockDragAutoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(blockDragAutoScrollRafRef.current);
        blockDragAutoScrollRafRef.current = null;
      }
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('keydown', handleWindowKeyDown);
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [draggingBlockIndex]);

  const appendSnippet = (snippet: string) => {
    const nextContent = insertSnippetAtSlot(
      draft.content,
      snippet,
      blocks,
      effectiveInsertSlot
    );
    onUpdateDraft({ content: nextContent });

    // Advance mid-script insertion bar so consecutive inserts stay in order
    if (customInsertSlot !== null) {
      const addedCount = Math.max(
        1,
        parseScriptBlocks(snippet, scenarios, draft.assetId).length
      );
      setCustomInsertSlot((prev) => (prev !== null ? prev + addedCount : null));
    }
    scrollToInsertBar();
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

  const handleOpenPasteModal = async () => {
    let text = '';
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        text = await navigator.clipboard.readText();
      }
    } catch {
      text = '';
    }
    setPasteInitialText(text);
    setIsPasteModalOpen(true);
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    const nonEmptyLines = pasted
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (nonEmptyLines.length >= 2) {
      e.preventDefault();
      setPasteInitialText(pasted);
      setIsPasteModalOpen(true);
    }
  };

  const handleConfirmBulkPaste = (
    snippets: string[],
    nextSpeakerState?: { selectedSpeaker?: string; alternatePair?: [string, string] }
  ) => {
    if (snippets.length === 0) return;
    const combined = snippets.join('\n');
    const nextContent = insertSnippetAtSlot(
      draft.content,
      combined,
      blocks,
      effectiveInsertSlot
    );
    onUpdateDraft({ content: nextContent });

    if (customInsertSlot !== null) {
      const insertedBlocksCount = parseScriptBlocks(
        combined,
        scenarios,
        draft.assetId
      ).length;
      setCustomInsertSlot((prev) =>
        prev !== null ? prev + Math.max(1, insertedBlocksCount) : null
      );
    }
    scrollToInsertBar();

    if (nextSpeakerState?.alternatePair) {
      setAlternatePair(nextSpeakerState.alternatePair);
    }
    if (nextSpeakerState?.selectedSpeaker) {
      setSelectedSpeaker(nextSpeakerState.selectedSpeaker);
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

  const startEditingBlock = (block: ScriptBlock, blockIdx: number) => {
    if (block.kind === 'asset') return;
    if (block.kind === 'item') {
      const defaultAssetId = activeAsset?.id || draft.assetId;
      const resolved = resolveItemForDisplay(
        block.itemName,
        block.contextAssetId || defaultAssetId,
        scenarios
      );
      const parsedItem = parseCrossAssetToken(block.itemName || '');
      const initialAssetId =
        (parsedItem.assetId && scenarios[parsedItem.assetId] ? parsedItem.assetId : null) ||
        resolved?.sourceAssetId ||
        defaultAssetId;
      setEditingItemAssetId(initialAssetId);
      setEditingItemKey(block.itemName || resolved?.item.key || '');
      setEditingBlockId(null);
      setSelectedBlockId(null);
      setEditingItemLineIndex(block.startLine);
      return;
    }
    setEditingBlockId(block.id);
    if (block.kind === 'dialogue') {
      const castAtBlock = getRegisteredCastAt(blocks, scenarios, draft.assetId, blockIdx);
      setEditingSpeaker(block.speaker || castAtBlock[0]?.char.key || NARRATION_KEY);
      setEditingText(block.text || '');
    } else if (block.kind === 'narration') {
      setEditingSpeaker(NARRATION_KEY);
      setEditingText(block.text || block.rawText);
    } else if (block.kind === 'title') {
      setEditingSpeaker('');
      setEditingText(block.text || '');
    } else if (block.kind === 'scene') {
      const parsedScene = parseCrossAssetToken(block.sceneName || '');
      const initialBrowseAssetId =
        parsedScene.assetId && scenarios[parsedScene.assetId]
          ? parsedScene.assetId
          : activeAsset?.id || draft.assetId;
      setEditingSceneAssetId(initialBrowseAssetId);
      const validFallback =
        assetScenes[0]?.[0] || SOLID_COLOR_SCENES[0].key;
      setEditingSceneKey(block.sceneName || validFallback);
      setEditingSceneTelop(block.sceneTitle || '');
    } else if (block.kind === 'cast') {
      // Preserve both regular and cross-asset guest cast tokens (e.g. `（ファンタジー）姫`)
      const initialCast = (block.characters || [])
        .map((raw) => {
          const resolved = resolveCharacterWithSource(
            raw,
            activeAsset?.id || draft.assetId,
            scenarios
          );
          return resolved ? resolved.castToken : raw.trim();
        })
        .filter(Boolean)
        .slice(0, MAX_CAST_COUNT);
      setEditingCastKeys(initialCast);
    } else if (block.kind === 'spotlight') {
      const castAtBlock = getRegisteredCastAt(blocks, scenarios, draft.assetId, blockIdx);
      const cleanCurrent = block.speaker ? parseCrossAssetToken(block.speaker).name : '';
      setEditingSpeaker(
        cleanCurrent || castAtBlock[0]?.char.key || assetCharacters[0]?.key || ''
      );
    } else {
      setEditingSpeaker('');
      setEditingText(block.rawText);
    }
  };

  const handleConfirmItemEdit = (nextKey?: string) => {
    if (!editingItemBlock) return;
    const trimmed = (nextKey ?? editingItemKey).trim();
    if (!trimmed) return;
    const nextContent = replaceScriptBlock(
      draft.content,
      editingItemBlock,
      `【アイテム】${trimmed}`
    );
    onUpdateDraft({ content: nextContent });
    setEditingItemLineIndex(null);
  };

  const handleSaveBlockEdit = (block: ScriptBlock) => {
    if (block.kind === 'asset') return;
    let updatedRaw = editingText.trim();
    if (block.kind === 'dialogue' || block.kind === 'narration') {
      const text = editingText.trim();
      if (!text) {
        setEditingBlockId(null);
        setSelectedBlockId(null);
        return;
      }
      const spk = editingSpeaker === NARRATION_KEY ? '' : editingSpeaker.trim();
      updatedRaw = spk ? `${spk}: ${text}` : text;
    } else if (block.kind === 'title') {
      updatedRaw = `【タイトル】\n${editingText.trim() || '無題'}`;
    } else if (block.kind === 'scene') {
      if (!editingSceneKey) return;
      const telop = editingSceneTelop.trim();
      updatedRaw = telop
        ? `【シーン】${editingSceneKey}「${telop}」`
        : `【シーン】${editingSceneKey}`;
    } else if (block.kind === 'cast') {
      if (editingCastKeys.length === 0) return;
      updatedRaw = `【登場人物】${editingCastKeys.join('、')}`;
    } else if (block.kind === 'spotlight') {
      if (!editingSpeaker) return;
      updatedRaw = `【スポット】${editingSpeaker}`;
    }

    if (updatedRaw) {
      const nextContent = replaceScriptBlock(draft.content, block, updatedRaw);
      onUpdateDraft({ content: nextContent });
    }
    setEditingBlockId(null);
    setSelectedBlockId(null);
  };

  const renderInlineSpeakerSelect = (blockIdx: number) => {
    const castAtBlock = getRegisteredCastAt(blocks, scenarios, draft.assetId, blockIdx);
    const fallbackAssetMembers: ResolvedCastMember[] = assetCharacters.map((c) => ({
      char: c,
      sourceAssetId: activeAsset?.id || draft.assetId,
      isGuest: false,
      castToken: c.key,
    }));
    const speakerOptions =
      castAtBlock.length > 0
        ? castAtBlock
        : activeCastMembers.length > 0
          ? activeCastMembers
          : fallbackAssetMembers;

    return (
      <select
        value={editingSpeaker}
        onChange={(e) => setEditingSpeaker(e.target.value)}
        aria-label="発言者・ナレーションを選択"
        className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
      >
        <option value={NARRATION_KEY}>ナレーション</option>
        {editingSpeaker &&
          editingSpeaker !== NARRATION_KEY &&
          !speakerOptions.some((m) => m.char.key === editingSpeaker) && (
            <option value={editingSpeaker}>{editingSpeaker}</option>
          )}
        {speakerOptions.map((m) => (
          <option
            key={`${m.sourceAssetId}::${m.char.key}`}
            value={m.char.key}
          >
            {m.char.displayName || m.char.key}
            {m.isGuest ? `（${m.sourceAssetId}）` : ''}
          </option>
        ))}
      </select>
    );
  };

  const handleDeleteBlock = (block: ScriptBlock, blockIdx: number) => {
    if (block.kind === 'asset') return;
    const nextContent = deleteScriptBlock(draft.content, block);
    onUpdateDraft({ content: nextContent });
    setSelectedBlockId(null);
    setEditingBlockId(null);
    setCustomInsertSlot((prev) => {
      if (prev === null) return null;
      if (blockIdx < prev) return Math.max(minInsertSlot, prev - 1);
      return prev;
    });
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= blocks.length) return;
    if (blocks[index]?.kind === 'asset' || blocks[targetIdx]?.kind === 'asset') return;
    const first = direction === -1 ? blocks[targetIdx] : blocks[index];
    const second = direction === -1 ? blocks[index] : blocks[targetIdx];
    const nextContent = swapAdjacentBlocks(draft.content, first, second);
    onUpdateDraft({ content: nextContent });
    setSelectedBlockId(null);
  };

  const openSplitModal = (block: ScriptBlock) => {
    if (block.kind !== 'dialogue' && block.kind !== 'narration') return;
    if (Array.from(block.text || '').length < 2) return;
    setEditingBlockId(null);
    setSelectedBlockId(null);
    setSplitContinuationNotice(null);
    setHasSplitInSession(false);
    setSplittingLineIndex(block.startLine);
  };

  const closeSplitModal = () => {
    setSplittingLineIndex(null);
    setSplitContinuationNotice(null);
    setHasSplitInSession(false);
  };

  const handleConfirmSplitBlock = (part1: string, part2: string) => {
    if (!splittingBlock) return;
    const blockIdx = blocks.findIndex((b) => b.startLine === splittingBlock.startLine);

    const line1 =
      splittingBlock.kind === 'dialogue' && splittingBlock.speaker
        ? `${splittingBlock.speaker}: ${part1}`
        : part1;
    const line2 =
      splittingBlock.kind === 'dialogue' && splittingBlock.speaker
        ? `${splittingBlock.speaker}: ${part2}`
        : part2;

    const nextContent = replaceScriptBlock(
      draft.content,
      splittingBlock,
      `${line1}\n${line2}`
    );
    onUpdateDraft({ content: nextContent });

    // Keep custom insertion bar anchored if positioned after the split block
    if (blockIdx !== -1) {
      setCustomInsertSlot((prev) => {
        if (prev === null) return null;
        return prev > blockIdx ? prev + 1 : prev;
      });
    }

    const part1Len = Array.from(part1).length;
    const part2Len = Array.from(part2).length;

    // If a resulting half is still over 80 chars, seamlessly keep the modal open for further splitting
    if (part2Len > MESSAGE_LENGTH_WARNING_THRESHOLD) {
      setSplittingLineIndex(splittingBlock.startLine + 1);
      setHasSplitInSession(true);
      setSplitContinuationNotice(
        `前半（${part1Len}文字）を確定しました。残りの後半（${part2Len}文字）を続けて分割できます。`
      );
    } else if (part1Len > MESSAGE_LENGTH_WARNING_THRESHOLD) {
      setSplittingLineIndex(splittingBlock.startLine);
      setHasSplitInSession(true);
      setSplitContinuationNotice(
        `後半（${part2Len}文字）を確定しました。前半（${part1Len}文字）を続けて分割できます。`
      );
    } else {
      closeSplitModal();
    }
  };

  const toggleCastMember = (key: string) => {
    setSelectedCast((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= MAX_CAST_COUNT) return prev;
      return [...prev, key];
    });
  };

  const toggleEditingCastMember = (key: string) => {
    setEditingCastKeys((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= MAX_CAST_COUNT) return prev;
      return [...prev, key];
    });
  };

  const handleSheetInsertCast = () => {
    if (selectedCast.length === 0) return;
    appendSnippet(`【登場人物】${selectedCast.join('、')}`);
    // Set alternating pair & active speaker using bare character names (no parentheses in dialogue lines)
    const bareSpeakerKeys = selectedCast.map((token) => {
      const resolved = resolveCharacterWithSource(
        token,
        activeAsset?.id || draft.assetId,
        scenarios
      );
      return resolved ? resolved.char.key : parseCrossAssetToken(token).name;
    });
    if (bareSpeakerKeys.length >= 2) {
      setAlternatePair([bareSpeakerKeys[0], bareSpeakerKeys[1]]);
      setSelectedSpeaker(bareSpeakerKeys[0]);
    } else if (bareSpeakerKeys.length === 1) {
      setSelectedSpeaker(bareSpeakerKeys[0]);
    }
    setSelectedCast([]);
    setIsSheetOpen(false);
  };

  const activeSpeakerConfig =
    selectedSpeaker !== NARRATION_KEY
      ? activeCastMembers.find((m) => m.char.key === selectedSpeaker)?.char ??
        resolveCharacterForDisplay(selectedSpeaker, draft.assetId, scenarios)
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

  const renderDropIndicator = (position: 'top' | 'bottom') => (
    <div
      aria-hidden="true"
      className={`absolute inset-x-0 z-20 pointer-events-none flex items-center max-w-2xl mx-auto ${
        position === 'top' ? '-top-2' : '-bottom-2'
      }`}
    >
      <span className="w-2.5 h-2.5 rounded-full bg-teal-600 ring-4 ring-teal-500/25 shrink-0" />
      <div className="flex-1 h-[3px] bg-teal-600 shadow-[0_0_8px_rgba(13,148,136,0.45)]" />
      <span className="w-2.5 h-2.5 rounded-full bg-teal-600 ring-4 ring-teal-500/25 shrink-0" />
    </div>
  );

  const renderInsertBar = () => (
    <div
      ref={insertBarRef}
      className={`py-1.5 flex items-center gap-2 max-w-2xl mx-auto select-none transition-opacity ${
        isDraggingBar ? 'opacity-40' : 'opacity-100'
      }`}
    >
      <div
        className={`flex-1 h-0.5 rounded-full ${
          isDraggingBar ? 'bg-teal-400/50' : 'bg-teal-600/60'
        }`}
      />
      <div
        className={`inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-xl border-2 transition-colors shadow-xs ${
          isDraggingBar
            ? 'bg-teal-50/50 border-dashed border-teal-400 text-teal-700'
            : isAtDefaultBottom
              ? 'bg-white border-teal-600 text-teal-900'
              : 'bg-teal-50 border-teal-700 text-teal-950'
        }`}
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label="ドラッグして挿入位置を移動"
          aria-valuemin={minInsertSlot}
          aria-valuemax={blocks.length}
          aria-valuenow={effectiveInsertSlot}
          onPointerDown={handleBarPointerDown}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              moveInsertBarBy(-1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              moveInsertBarBy(1);
            }
          }}
          title="ドラッグして一気に移動できます"
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg touch-none select-none cursor-grab active:cursor-grabbing hover:bg-teal-100/70 transition-colors"
        >
          <GripVertical className="w-4 h-4 text-teal-700 shrink-0" />
          <span className="text-xs font-bold whitespace-nowrap">
            {isAtDefaultBottom
              ? hasTrailingEnd
                ? 'ここに挿入（おわりの手前）'
                : 'ここに挿入（末尾）'
              : 'ここに挿入（途中）'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 pl-1 border-l border-teal-200/80">
          <button
            type="button"
            disabled={effectiveInsertSlot <= minInsertSlot}
            onClick={() => moveInsertBarBy(-1)}
            aria-label="挿入位置を1つ上へ"
            title="1つ上へ移動"
            className="p-1.5 rounded-lg disabled:opacity-30 cursor-pointer text-teal-800 hover:bg-teal-100"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={effectiveInsertSlot >= blocks.length}
            onClick={() => moveInsertBarBy(1)}
            aria-label="挿入位置を1つ下へ"
            title="1つ下へ移動"
            className="p-1.5 rounded-lg disabled:opacity-30 cursor-pointer text-teal-800 hover:bg-teal-100"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          {!isAtDefaultBottom && (
            <button
              type="button"
              onClick={() => {
                setCustomInsertSlot(null);
                scrollToInsertBar();
              }}
              title={hasTrailingEnd ? 'おわりの手前へ戻す' : '末尾へ戻す'}
              className="ml-0.5 px-2 py-1 text-[11px] font-semibold rounded-lg cursor-pointer whitespace-nowrap bg-teal-700 text-white hover:bg-teal-800"
            >
              {hasTrailingEnd ? 'おわり手前へ' : '末尾へ'}
            </button>
          )}
        </div>
      </div>
      <div
        className={`flex-1 h-0.5 rounded-full ${
          isDraggingBar ? 'bg-teal-400/50' : 'bg-teal-600/60'
        }`}
      />
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-100/80 relative">
      {/* Scrollable Chat Timeline */}
      <div
        ref={timelineContainerRef}
        className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 max-w-3xl w-full mx-auto"
      >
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
          <>
            {blocks.map((block, idx) => {
              const isSelected = selectedBlockId === block.id;
              const isEditing = editingBlockId === block.id;
              const isBeingDragged = draggingBlockIndex === idx;
              const hasMeaningfulBlockDrop =
                draggingBlockIndex !== null &&
                blockDragTargetSlot !== null &&
                blockDragTargetSlot !== draggingBlockIndex &&
                blockDragTargetSlot !== draggingBlockIndex + 1;
              const showBarBefore = effectiveInsertSlot === idx;
              const showDropBefore =
                (isDraggingBar && dragTargetSlot === idx) ||
                (hasMeaningfulBlockDrop && blockDragTargetSlot === idx);
              const showDropAfterLast =
                (isDraggingBar &&
                  idx === blocks.length - 1 &&
                  dragTargetSlot === blocks.length) ||
                (hasMeaningfulBlockDrop &&
                  idx === blocks.length - 1 &&
                  blockDragTargetSlot === blocks.length);

              // --- Structural Divider Blocks (Title, Asset, Scene, Cast, Spotlight, Item, End, Continue) ---
              if (block.kind !== 'dialogue' && block.kind !== 'narration') {
                const sceneThumb =
                  block.kind === 'scene'
                    ? resolveSceneImageUrl(block.sceneName, block.contextAssetId, scenarios)
                    : undefined;
                const itemDisplay =
                  block.kind === 'item'
                    ? resolveItemForDisplay(block.itemName, block.contextAssetId, scenarios)
                    : null;

                return (
                  <React.Fragment key={block.id}>
                    {showBarBefore && renderInsertBar()}
                    <div
                      ref={(el) => {
                        blockRefs.current[idx] = el;
                      }}
                      className={`relative space-y-1.5 transition-opacity ${
                        isBeingDragged ? 'opacity-35' : ''
                      }`}
                    >
                      {showDropBefore && renderDropIndicator('top')}
                      <div
                        onClick={() => !isEditing && setSelectedBlockId(isSelected ? null : block.id)}
                        className={`mx-auto max-w-xl rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                          isBeingDragged
                            ? 'bg-teal-50/60 border-dashed border-teal-500'
                            : isSelected
                              ? 'bg-white border-teal-700 ring-1 ring-teal-700/20'
                              : 'bg-white/90 border-slate-200/90 hover:border-slate-300'
                        }`}
                      >
                    {isEditing ? (
                      <div
                        className="space-y-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {block.kind === 'scene' ? (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                              <span>登録シーンから選択</span>
                              {editingSceneKey && (
                                <span className="font-mono text-[11px] text-teal-800 truncate">
                                  {editingSceneKey}
                                </span>
                              )}
                            </div>
                            {Object.keys(scenarios).length > 1 && activeAsset && (
                              <select
                                value={editingSceneAssetId || activeAsset.id}
                                onChange={(e) => setEditingSceneAssetId(e.target.value)}
                                aria-label="シーン編集の参照アセット"
                                className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 cursor-pointer"
                              >
                                <option value={activeAsset.id}>
                                  {activeAsset.id}（現在のアセット）
                                </option>
                                {Object.keys(scenarios)
                                  .filter((id) => id !== activeAsset.id)
                                  .map((id) => (
                                    <option key={id} value={id}>
                                      {id}（ゲスト）
                                    </option>
                                  ))}
                              </select>
                            )}
                            {(() => {
                              const editBrowseAsset =
                                scenarios[editingSceneAssetId] || activeAsset;
                              const editScenes = editBrowseAsset
                                ? Object.entries(editBrowseAsset.scenes || {})
                                : [];
                              return (
                                <div className="grid grid-cols-2 gap-2">
                                  {editScenes.map(([sceneKey, sceneUrl]) => {
                                    const token = activeAsset
                                      ? formatCrossAssetToken(
                                          editBrowseAsset.id,
                                          sceneKey,
                                          activeAsset.id
                                        )
                                      : sceneKey;
                                    const isChosen = editingSceneKey === token;
                                    return (
                                      <button
                                        key={`${editBrowseAsset.id}-${sceneKey}`}
                                        type="button"
                                        onClick={() => setEditingSceneKey(token)}
                                        className={`text-left rounded-lg border overflow-hidden transition-colors cursor-pointer ${
                                          isChosen
                                            ? 'border-teal-700 ring-1 ring-teal-700 bg-teal-50/40'
                                            : 'border-slate-200 bg-white hover:border-slate-300'
                                        }`}
                                      >
                                        <div className="aspect-video bg-slate-900">
                                          <SafeImage
                                            src={sceneUrl}
                                            alt={sceneKey}
                                            className="w-full h-full object-cover"
                                          />
                                        </div>
                                        <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                                          <span className="text-xs font-semibold text-slate-900 truncate">
                                            {sceneKey}
                                          </span>
                                          {isChosen && (
                                            <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                          )}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                            <div className="grid grid-cols-2 gap-2">
                              {SOLID_COLOR_SCENES.map((bg) => {
                                const isChosen = editingSceneKey === bg.key;
                                return (
                                  <button
                                    key={bg.key}
                                    type="button"
                                    onClick={() => setEditingSceneKey(bg.key)}
                                    className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                      isChosen
                                        ? 'border-teal-700 ring-1 ring-teal-700 bg-teal-50/40'
                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    <span
                                      className="w-6 h-6 rounded border border-slate-300 shrink-0"
                                      style={{ backgroundColor: bg.swatch }}
                                      aria-hidden="true"
                                    />
                                    <span className="text-xs font-semibold text-slate-900 truncate flex-1">
                                      {bg.key}（{bg.key === '黒' ? '暗転' : '白'}）
                                    </span>
                                    {isChosen && (
                                      <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                            <input
                              type="text"
                              value={editingSceneTelop}
                              onChange={(e) => setEditingSceneTelop(e.target.value)}
                              placeholder="中央テロップ（任意）"
                              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                            />
                          </div>
                        ) : block.kind === 'cast' && activeAsset ? (
                          <SharedCastSelector
                            scenarios={scenarios}
                            activeAsset={activeAsset}
                            selectedCast={editingCastKeys}
                            maxCount={MAX_CAST_COUNT}
                            compact
                            onToggleMember={toggleEditingCastMember}
                          />
                        ) : block.kind === 'spotlight' ? (
                          <div className="space-y-2">
                            <label className="block text-xs font-semibold text-slate-700">
                              スポットで登場させる人物を選択
                            </label>
                            {(() => {
                              const castAtBlock = getRegisteredCastAt(
                                blocks,
                                scenarios,
                                draft.assetId,
                                idx
                              );
                              const mergedList: ResolvedCastMember[] = [];
                              const seen = new Set<string>();
                              for (const m of castAtBlock) {
                                const uid = `${m.sourceAssetId}::${m.char.key}`;
                                if (!seen.has(uid)) {
                                  seen.add(uid);
                                  mergedList.push(m);
                                }
                              }
                              for (const c of assetCharacters) {
                                const uid = `${activeAsset?.id || draft.assetId}::${c.key}`;
                                if (!seen.has(uid)) {
                                  seen.add(uid);
                                  mergedList.push({
                                    char: c,
                                    sourceAssetId: activeAsset?.id || draft.assetId,
                                    isGuest: false,
                                    castToken: c.key,
                                  });
                                }
                              }
                              return (
                                <div className="grid grid-cols-2 gap-2">
                                  {mergedList.map((m) => {
                                    const isChosen = editingSpeaker === m.char.key;
                                    return (
                                      <button
                                        key={`${m.sourceAssetId}::${m.char.key}`}
                                        type="button"
                                        onClick={() => setEditingSpeaker(m.char.key)}
                                        className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                          isChosen
                                            ? 'bg-teal-50 border-teal-700'
                                            : 'bg-white border-slate-200 hover:bg-slate-50'
                                        }`}
                                      >
                                        <div className="w-7 h-7 rounded-full overflow-hidden bg-slate-100 shrink-0">
                                          <SafeImage
                                            src={m.char.avatarUrl}
                                            alt={m.char.displayName}
                                            fallbackLabel={m.char.displayName}
                                            fallbackColor={m.char.color}
                                            className="w-full h-full object-cover object-top"
                                          />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-semibold text-slate-900 truncate">
                                            {m.char.displayName || m.char.key}
                                          </div>
                                          {m.isGuest && (
                                            <div className="text-[10px] text-amber-700 truncate">
                                              {m.sourceAssetId}
                                            </div>
                                          )}
                                        </div>
                                        {isChosen && (
                                          <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        ) : (
                          <textarea
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            rows={2}
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
                          />
                        )}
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
                            disabled={
                              (block.kind === 'scene' && !editingSceneKey) ||
                              (block.kind === 'cast' && editingCastKeys.length === 0)
                            }
                            onClick={() => handleSaveBlockEdit(block)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                          >
                            更新
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        {block.kind !== 'asset' && (
                          <button
                            type="button"
                            onPointerDown={(e) => handleBlockDragPointerDown(e, idx)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label="ドラッグしてブロックを移動"
                            title="ドラッグして移動"
                            className="p-1 -ml-1 text-slate-300 hover:text-teal-700 hover:bg-slate-100 rounded-md touch-none cursor-grab active:cursor-grabbing shrink-0 transition-colors"
                          >
                            <GripVertical className="w-4 h-4" />
                          </button>
                        )}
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
                        {block.kind === 'item' && itemDisplay?.item.imageUrl && (
                          <div className="w-10 h-10 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <SafeImage
                              src={itemDisplay.item.imageUrl}
                              alt={itemDisplay.item.name || block.itemName || 'アイテム'}
                              fallbackLabel={itemDisplay.item.name || block.itemName}
                              className="w-full h-full object-contain"
                            />
                          </div>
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
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 min-w-0">
                                <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">アセット: {block.text}</span>
                              </div>
                              <span className="text-[11px] text-slate-400 shrink-0">固定</span>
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
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">
                                  アイテム表示: {itemDisplay?.item.name || block.itemName}
                                </span>
                              </div>
                              {itemDisplay && itemDisplay.item.name !== block.itemName && (
                                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                  【アイテム】{block.itemName}
                                </div>
                              )}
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
                        {block.kind !== 'title' &&
                          block.kind !== 'asset' &&
                          block.kind !== 'end' &&
                          block.kind !== 'continue' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBlockId(null);
                                onPlayFromHere(idx);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>ここから再生</span>
                            </button>
                          )}
                        {idx >= minInsertSlot && (
                          <button
                            type="button"
                            onClick={() => {
                              moveInsertBarTo(idx);
                              setSelectedBlockId(null);
                              inputRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-lg cursor-pointer"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                            <span>直前に挿入</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            moveInsertBarTo(idx + 1);
                            setSelectedBlockId(null);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-lg cursor-pointer"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                          <span>直後に挿入</span>
                        </button>
                        {block.kind !== 'asset' && (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditingBlock(block, idx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>編集</span>
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0 || blocks[idx - 1]?.kind === 'asset'}
                              onClick={() => handleMoveBlock(idx, -1)}
                              aria-label="上へ移動"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === blocks.length - 1 || blocks[idx + 1]?.kind === 'asset'}
                              onClick={() => handleMoveBlock(idx, 1)}
                              aria-label="下へ移動"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block, idx)}
                              aria-label="削除"
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  {showDropAfterLast && renderDropIndicator('bottom')}
                </div>
                </React.Fragment>
              );
            }

            // --- Narration Block ---
            if (block.kind === 'narration') {
              const narrationCharCount = Array.from(block.text || '').length;
              const isNarrationOverLimit =
                narrationCharCount > MESSAGE_LENGTH_WARNING_THRESHOLD;
              const canSplitNarration = narrationCharCount >= 2;
              const editingNarrationCount = Array.from(editingText).length;
              const isEditingNarrationOver =
                editingNarrationCount > MESSAGE_LENGTH_WARNING_THRESHOLD;

              return (
                <React.Fragment key={block.id}>
                  {showBarBefore && renderInsertBar()}
                    <div
                      ref={(el) => {
                        blockRefs.current[idx] = el;
                      }}
                      className={`relative space-y-1.5 transition-opacity ${
                        isBeingDragged ? 'opacity-35' : ''
                      }`}
                    >
                      {showDropBefore && renderDropIndicator('top')}
                      <div
                        onClick={() => !isEditing && setSelectedBlockId(isSelected ? null : block.id)}
                        className={`mx-auto max-w-xl rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border transition-colors cursor-pointer ${
                          isBeingDragged
                            ? 'bg-teal-50/60 border-dashed border-teal-500 text-slate-900'
                            : isNarrationOverLimit
                              ? isSelected
                                ? 'bg-amber-50 border-amber-600 ring-1 ring-amber-500/30 text-slate-900'
                                : 'bg-amber-50/90 border-amber-400 text-slate-900 hover:border-amber-500'
                              : isSelected
                                ? 'bg-slate-200/80 border-teal-700 text-slate-900'
                                : 'bg-slate-200/50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                      {isEditing ? (
                        <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                          {renderInlineSpeakerSelect(idx)}
                          <textarea
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            rows={2}
                            className={`w-full px-2.5 py-1.5 text-sm border rounded-lg text-slate-900 ${
                              isEditingNarrationOver
                                ? 'bg-amber-50/70 border-amber-500'
                                : 'bg-white border-slate-300'
                            }`}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] tabular-nums font-semibold ${
                                isEditingNarrationOver ? 'text-amber-800' : 'text-slate-500'
                              }`}
                            >
                              {editingNarrationCount} / {MESSAGE_LENGTH_WARNING_THRESHOLD}文字
                              {isEditingNarrationOver && '（超過）'}
                            </span>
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
                        </div>
                      ) : (
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onPointerDown={(e) => handleBlockDragPointerDown(e, idx)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label="ドラッグしてナレーションを移動"
                            title="ドラッグして移動"
                            className="p-1 -ml-1 mt-0.5 text-slate-400 hover:text-teal-700 hover:bg-white/70 rounded-md touch-none cursor-grab active:cursor-grabbing shrink-0 transition-colors"
                          >
                            <GripVertical className="w-4 h-4" />
                          </button>
                          <div className="flex-1 min-w-0">
                            {isNarrationOverLimit && (
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>{narrationCharCount}文字（80文字超過）</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openSplitModal(block);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300/80 rounded-md transition-colors cursor-pointer shrink-0"
                                >
                                  <Scissors className="w-3 h-3" />
                                  <span>分割</span>
                                </button>
                              </div>
                            )}
                            <p className="whitespace-pre-wrap">{block.text}</p>
                          </div>
                        </div>
                      )}

                    {isSelected && !isEditing && (
                      <div
                        className="mt-2 pt-2 border-t border-slate-300/60 flex flex-wrap items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBlockId(null);
                            onPlayFromHere(idx);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>ここから再生</span>
                        </button>
                        {canSplitNarration && (
                          <button
                            type="button"
                            onClick={() => openSplitModal(block)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                              isNarrationOverLimit
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                            }`}
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            <span>分割</span>
                          </button>
                        )}
                        {idx >= minInsertSlot && (
                          <button
                            type="button"
                            onClick={() => {
                              moveInsertBarTo(idx);
                              setSelectedBlockId(null);
                              inputRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-white/80 rounded-lg cursor-pointer"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                            <span>直前に挿入</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            moveInsertBarTo(idx + 1);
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
                          onClick={() => startEditingBlock(block, idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white/80 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0 || blocks[idx - 1]?.kind === 'asset'}
                          onClick={() => handleMoveBlock(idx, -1)}
                          aria-label="上へ移動"
                          className="p-1.5 text-slate-600 hover:bg-white/80 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1 || blocks[idx + 1]?.kind === 'asset'}
                          onClick={() => handleMoveBlock(idx, 1)}
                          aria-label="下へ移動"
                          className="p-1.5 text-slate-600 hover:bg-white/80 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block, idx)}
                          aria-label="削除"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {showDropAfterLast && renderDropIndicator('bottom')}
                </div>
                </React.Fragment>
              );
            }

            // --- Dialogue Chat Bubble ---
            const charCfg = resolveCharacterForDisplay(
              block.speaker,
              block.contextAssetId,
              scenarios
            );
            const isRight = charCfg?.position === 'right';
            const dialogueCharCount = Array.from(block.text || '').length;
            const isDialogueOverLimit =
              dialogueCharCount > MESSAGE_LENGTH_WARNING_THRESHOLD;
            const canSplitDialogue = dialogueCharCount >= 2;
            const editingDialogueCount = Array.from(editingText).length;
            const isEditingDialogueOver =
              editingDialogueCount > MESSAGE_LENGTH_WARNING_THRESHOLD;

            return (
              <React.Fragment key={block.id}>
                {showBarBefore && renderInsertBar()}
                <div
                  ref={(el) => {
                    blockRefs.current[idx] = el;
                  }}
                  className={`relative space-y-1.5 transition-opacity ${
                    isBeingDragged ? 'opacity-35' : ''
                  }`}
                >
                {showDropBefore && renderDropIndicator('top')}
                <div
                  className={`flex items-start gap-2 ${
                    isRight ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {/* Character Avatar (tap to quickly pick this speaker if in active cast) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        block.speaker &&
                        activeCastCharacters.some((c) => c.key === block.speaker)
                      ) {
                        handleSelectSpeaker(block.speaker);
                      }
                    }}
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
                    className={`max-w-[78%] sm:max-w-[73%] rounded-2xl px-3.5 py-2.5 border transition-colors cursor-pointer ${
                      isBeingDragged
                        ? 'bg-teal-50/60 border-dashed border-teal-500'
                        : isDialogueOverLimit
                          ? isSelected
                            ? 'bg-amber-50 border-amber-600 ring-1 ring-amber-500/30'
                            : 'bg-amber-50/90 border-amber-400 hover:border-amber-500'
                          : isSelected
                            ? 'bg-white border-teal-700 ring-1 ring-teal-700/20'
                            : isRight
                              ? 'bg-teal-50/70 border-teal-200/80 hover:border-teal-300'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2 min-w-[220px]" onClick={(e) => e.stopPropagation()}>
                        {renderInlineSpeakerSelect(idx)}
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={2}
                          className={`w-full px-2.5 py-1.5 text-sm border rounded-lg text-slate-900 ${
                            isEditingDialogueOver
                              ? 'bg-amber-50/70 border-amber-500'
                              : 'bg-white border-slate-300'
                          }`}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] tabular-nums font-semibold ${
                              isEditingDialogueOver ? 'text-amber-800' : 'text-slate-500'
                            }`}
                          >
                            {editingDialogueCount} / {MESSAGE_LENGTH_WARNING_THRESHOLD}文字
                            {isEditingDialogueOver && '（超過）'}
                          </span>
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
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: charCfg?.color || '#64748b' }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-bold text-slate-700 truncate">
                              {block.speaker}
                            </span>
                          </div>
                          {isDialogueOverLimit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSplitModal(block);
                              }}
                              title="80文字を超えています。タップして分割"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300/80 rounded-md transition-colors cursor-pointer shrink-0 tabular-nums"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{dialogueCharCount}文字</span>
                              <Scissors className="w-3 h-3 shrink-0" />
                            </button>
                          )}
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
                            setSelectedBlockId(null);
                            onPlayFromHere(idx);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>ここから再生</span>
                        </button>
                        {canSplitDialogue && (
                          <button
                            type="button"
                            onClick={() => openSplitModal(block)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                              isDialogueOverLimit
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                            }`}
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            <span>分割</span>
                          </button>
                        )}
                        {idx >= minInsertSlot && (
                          <button
                            type="button"
                            onClick={() => {
                              moveInsertBarTo(idx);
                              setSelectedBlockId(null);
                              inputRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-lg cursor-pointer"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                            <span>直前に挿入</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            moveInsertBarTo(idx + 1);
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
                          onClick={() => startEditingBlock(block, idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0 || blocks[idx - 1]?.kind === 'asset'}
                          onClick={() => handleMoveBlock(idx, -1)}
                          aria-label="上へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === blocks.length - 1 || blocks[idx + 1]?.kind === 'asset'}
                          onClick={() => handleMoveBlock(idx, 1)}
                          aria-label="下へ移動"
                          className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 rounded-lg cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block, idx)}
                          aria-label="削除"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Dialogue Drag Handle */}
                  {!isEditing && (
                    <button
                      type="button"
                      onPointerDown={(e) => handleBlockDragPointerDown(e, idx)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label="ドラッグしてセリフを移動"
                      title="ドラッグして移動"
                      className="self-center p-1.5 text-slate-300 hover:text-teal-700 hover:bg-white/80 rounded-lg touch-none cursor-grab active:cursor-grabbing shrink-0 transition-colors"
                    >
                      <GripVertical className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {showDropAfterLast && renderDropIndicator('bottom')}
              </div>
              </React.Fragment>
            );
          })}
          {effectiveInsertSlot === blocks.length && renderInsertBar()}
          </>
        )}
        <div className="h-2" />
      </div>

      {/* Floating Drag Pill while dragging insertion bar */}
      {isDraggingBar && dragTargetSlot !== null && (() => {
        const containerRect = timelineContainerRef.current?.getBoundingClientRect();
        const clampedY = containerRect
          ? Math.max(containerRect.top + 24, Math.min(dragPointerY, containerRect.bottom - 24))
          : dragPointerY;
        const centerX = containerRect
          ? containerRect.left + containerRect.width / 2
          : window.innerWidth / 2;
        const targetLabel =
          dragTargetSlot === defaultBottomSlot
            ? hasTrailingEnd
              ? 'おわりの手前へ移動'
              : '末尾へ移動'
            : dragTargetSlot === minInsertSlot
              ? '先頭へ移動'
              : `${dragTargetSlot} / ${blocks.length} の位置へ移動`;

        return (
          <div
            style={{
              left: `${centerX}px`,
              top: `${clampedY}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="fixed z-40 pointer-events-none inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 text-white border-2 border-teal-800 shadow-xl text-xs font-bold whitespace-nowrap"
          >
            <GripVertical className="w-4 h-4 shrink-0 text-teal-100" />
            <span>{targetLabel}</span>
          </div>
        );
      })()}

      {/* Floating Drag Pill while dragging a script block */}
      {draggingBlockIndex !== null && blocks[draggingBlockIndex] && (() => {
        const dragged = blocks[draggingBlockIndex];
        const containerRect = timelineContainerRef.current?.getBoundingClientRect();
        const clampedY = containerRect
          ? Math.max(
              containerRect.top + 24,
              Math.min(blockDragPointerY, containerRect.bottom - 24)
            )
          : blockDragPointerY;
        const centerX = containerRect
          ? containerRect.left + containerRect.width / 2
          : window.innerWidth / 2;

        const clip = (s: string | undefined, max = 18) => {
          if (!s) return '';
          const arr = Array.from(s);
          return arr.length > max ? `${arr.slice(0, max).join('')}…` : s;
        };

        let label = '';
        if (dragged.kind === 'dialogue') {
          label = `${dragged.speaker}: ${clip(dragged.text)}`;
        } else if (dragged.kind === 'narration') {
          label = `ナレ: ${clip(dragged.text)}`;
        } else if (dragged.kind === 'scene') {
          label = `シーン: ${dragged.sceneName || ''}`;
        } else if (dragged.kind === 'cast') {
          label = `登場人物: ${(dragged.characters || []).join('、')}`;
        } else if (dragged.kind === 'spotlight') {
          label = `スポット: ${dragged.speaker || ''}`;
        } else if (dragged.kind === 'spotlight-end') {
          label = 'スポット終了';
        } else if (dragged.kind === 'item') {
          label = `アイテム: ${dragged.itemName || ''}`;
        } else if (dragged.kind === 'title') {
          label = `タイトル: ${clip(dragged.text)}`;
        } else if (dragged.kind === 'end') {
          label = `【${dragged.text || 'おわり'}】`;
        } else if (dragged.kind === 'continue') {
          label = '【続く】';
        } else {
          label = clip(dragged.rawText);
        }

        const isMoving =
          blockDragTargetSlot !== null &&
          blockDragTargetSlot !== draggingBlockIndex &&
          blockDragTargetSlot !== draggingBlockIndex + 1;

        return (
          <div
            style={{
              left: `${centerX}px`,
              top: `${clampedY}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="fixed z-40 pointer-events-none max-w-[82vw] sm:max-w-sm inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-2xl text-xs font-semibold"
          >
            <GripVertical className="w-4 h-4 shrink-0 text-teal-400" />
            <span className="truncate">{label}</span>
            {isMoving && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-teal-600 text-white shrink-0">
                移動
              </span>
            )}
          </div>
        );
      })()}

      {/* Bottom Thumb-Zone Composer Dock */}
      <div className="shrink-0 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
        <div className="max-w-3xl mx-auto px-2.5 sm:px-4 pt-2 pb-2.5 space-y-2">
          {/* Row 1: Character Avatar Strip + Alternating Toggle (交互モード) */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar">
              {activeCastMembers.length > 0 ? (
                activeCastMembers.map((member) => {
                  const char = member.char;
                  const isActive = selectedSpeaker === char.key;
                  const isNextPartner =
                    alternateEnabled &&
                    selectedSpeaker !== NARRATION_KEY &&
                    partnerSpeaker === char.key;

                  return (
                    <button
                      key={`${member.sourceAssetId}::${char.key}`}
                      type="button"
                      onClick={() => handleSelectSpeaker(char.key)}
                      title={
                        member.isGuest
                          ? `${char.displayName || char.key}（ゲスト: ${member.sourceAssetId}）`
                          : char.displayName || char.key
                      }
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
                      {member.isGuest && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          ゲスト
                        </span>
                      )}
                    </button>
                  );
                })
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSheetTab('cast');
                    setIsSheetOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1 min-h-[40px] rounded-full border border-dashed border-teal-600 bg-teal-50/70 text-teal-800 hover:bg-teal-50 text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>登場人物を登録</span>
                </button>
              )}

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
              {(() => {
                const inputCharCount = Array.from(messageText.trim()).length;
                if (inputCharCount === 0) return null;
                const isOver = inputCharCount > MESSAGE_LENGTH_WARNING_THRESHOLD;
                return (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      isOver
                        ? 'px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300'
                        : 'text-slate-500'
                    }`}
                  >
                    {isOver && <AlertTriangle className="w-3 h-3 shrink-0" />}
                    <span>
                      {inputCharCount}/{MESSAGE_LENGTH_WARNING_THRESHOLD}文字
                      {isOver && '（超過）'}
                    </span>
                  </span>
                );
              })()}
              {!isAtDefaultBottom && (
                <div className="inline-flex items-center gap-1.5 text-teal-800 font-semibold">
                  <button
                    type="button"
                    onClick={scrollToInsertBar}
                    className="hover:underline cursor-pointer"
                    title="挿入バーの位置へスクロール"
                  >
                    途中挿入中
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInsertSlot(null);
                      scrollToInsertBar();
                    }}
                    className="text-slate-600 hover:text-slate-900 underline font-normal cursor-pointer"
                  >
                    {hasTrailingEnd ? 'おわり手前へ' : '末尾へ'}
                  </button>
                </div>
              )}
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

          {/* Row 3: Plus Menu + Clipboard Paste + Dialogue Text Input + Send Button */}
          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setIsSheetOpen(true)}
              aria-label="シーン・登場人物・演出を挿入"
              title="シーン・登場人物・演出を挿入"
              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleOpenPasteModal}
              aria-label="コピーした文章を貼り付けて割り振り"
              title="コピーした文章を貼り付けて割り振り"
              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0 relative">
              <textarea
                ref={inputRef}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                onKeyDown={handleInputKeyDown}
                onPaste={handleTextareaPaste}
                rows={1}
                placeholder={
                  selectedSpeaker === NARRATION_KEY
                    ? 'ナレーションを入力...'
                    : `${activeSpeakerConfig?.displayName || selectedSpeaker} のセリフを入力...`
                }
                className={`w-full min-h-[44px] max-h-28 px-3.5 py-2.5 text-sm border rounded-xl text-slate-900 placeholder:text-slate-400 resize-none leading-snug transition-colors ${
                  Array.from(messageText.trim()).length > MESSAGE_LENGTH_WARNING_THRESHOLD
                    ? 'bg-amber-50 border-amber-500 focus:bg-amber-50/70 focus:border-amber-600'
                    : 'bg-slate-50 border-slate-300 focus:bg-white focus:border-teal-700'
                }`}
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
                  シーン・背景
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
                  構造・演出
                </button>
              </div>
            </div>

            {/* Sheet Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {sheetTab === 'scenes' && activeAsset && (
                <SharedSceneInsertPanel
                  scenarios={scenarios}
                  activeAsset={activeAsset}
                  onInsertScene={(snippet) => {
                    appendSnippet(snippet);
                    setIsSheetOpen(false);
                  }}
                />
              )}

              {sheetTab === 'cast' && activeAsset && (
                <div className="space-y-3">
                  <SharedCastSelector
                    scenarios={scenarios}
                    activeAsset={activeAsset}
                    selectedCast={selectedCast}
                    maxCount={MAX_CAST_COUNT}
                    onToggleMember={toggleCastMember}
                  />

                  <button
                    type="button"
                    disabled={selectedCast.length === 0}
                    onClick={handleSheetInsertCast}
                    className="w-full py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-xl transition-colors cursor-pointer"
                  >
                    【登場人物】を登録（{selectedCast.join('、') || '未選択'}）
                  </button>
                </div>
              )}

              {sheetTab === 'effects' && activeAsset && (
                <SharedStructureEffectsPanel
                  scenarios={scenarios}
                  activeAsset={activeAsset}
                  playerTarget={playerTarget}
                  defaultTitle={draft.title}
                  highlightedCharacterKeys={activeCastMembers.map((m) => m.castToken)}
                  allowAssetSwitch={false}
                  onInsertSnippet={(snippet) => {
                    appendSnippet(snippet);
                    setIsSheetOpen(false);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {/* Bulk Paste & Line Assignment Modal */}
      <PasteAssignModal
        isOpen={isPasteModalOpen}
        initialText={pasteInitialText}
        activeCastCharacters={activeCastCharacters}
        assetScenes={assetScenes}
        assetItems={assetItems}
        onClose={() => setIsPasteModalOpen(false)}
        onOpenCastSheet={() => {
          setSheetTab('cast');
          setIsSheetOpen(true);
        }}
        onConfirmInsert={handleConfirmBulkPaste}
      />

      {/* Enlarged Tap-to-Split Message Modal */}
      {splittingBlock && (splittingBlock.kind === 'dialogue' || splittingBlock.kind === 'narration') && (
        <MessageSplitModal
          isOpen={Boolean(splittingBlock)}
          kind={splittingBlock.kind}
          speaker={splittingBlock.speaker}
          speakerConfig={splittingSpeakerConfig}
          text={splittingBlock.text || ''}
          continuationNotice={splitContinuationNotice}
          hasSplitAtLeastOnce={hasSplitInSession}
          onConfirmSplit={handleConfirmSplitBlock}
          onClose={closeSplitModal}
        />
      )}

      {/* Item Image Picker Modal */}
      {editingItemBlock && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setEditingItemLineIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label="アイテムを選択"
        >
          {(() => {
            const currentAssetId = activeAsset?.id || draft.assetId;
            const browseAsset =
              scenarios[editingItemAssetId] || activeAsset || scenarios[currentAssetId];
            const browseItems = browseAsset
              ? Object.values(browseAsset.items || {})
              : [];
            const assetsWithItems = Object.values(scenarios).filter(
              (sc) => sc.id === currentAssetId || Object.keys(sc.items || {}).length > 0
            );
            const orderedAssets = [
              ...assetsWithItems.filter((sc) => sc.id === currentAssetId),
              ...assetsWithItems.filter((sc) => sc.id !== currentAssetId),
            ];

            return (
              <div
                className="w-full sm:max-w-lg max-h-[85dvh] bg-white rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>アイテムを選択</span>
                    </div>
                    {editingItemKey && (
                      <div className="text-[11px] font-mono text-teal-800 truncate mt-0.5">
                        【アイテム】{editingItemKey}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingItemLineIndex(null)}
                    aria-label="閉じる"
                    className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {orderedAssets.length > 1 && (
                    <select
                      value={browseAsset?.id || currentAssetId}
                      onChange={(e) => setEditingItemAssetId(e.target.value)}
                      aria-label="アイテム編集の参照アセット"
                      className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 cursor-pointer"
                    >
                      {orderedAssets.map((sc) => {
                        const count = Object.keys(sc.items || {}).length;
                        return (
                          <option key={sc.id} value={sc.id}>
                            {sc.id}
                            {sc.id === currentAssetId ? '（現在のアセット）' : '（ゲスト）'}
                            {` - ${count}件`}
                          </option>
                        );
                      })}
                    </select>
                  )}

                  {browseItems.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {browseItems.map((item) => {
                        const token = browseAsset
                          ? formatCrossAssetToken(browseAsset.id, item.key, currentAssetId)
                          : item.key;
                        const isChosen =
                          editingItemKey === token ||
                          (browseAsset?.id === currentAssetId &&
                            (editingItemKey === item.key || editingItemKey === item.name));

                        return (
                          <button
                            key={`${browseAsset?.id || 'item'}-${item.key}`}
                            type="button"
                            onClick={() => setEditingItemKey(token)}
                            onDoubleClick={() => handleConfirmItemEdit(token)}
                            className={`text-left rounded-xl border overflow-hidden transition-all cursor-pointer flex flex-col ${
                              isChosen
                                ? 'border-teal-700 ring-2 ring-teal-700/25 bg-teal-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                            }`}
                          >
                            <div className="aspect-[4/3] w-full bg-slate-100 p-1.5 flex items-center justify-center relative overflow-hidden">
                              <SafeImage
                                src={item.imageUrl}
                                alt={item.name}
                                fallbackLabel={item.name}
                                className="w-full h-full object-contain"
                              />
                              {isChosen && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-teal-700 text-white flex items-center justify-center shadow-xs">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </div>
                            <div className="px-2.5 py-2 border-t border-slate-100">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {item.name}
                              </div>
                              {item.key !== item.name && (
                                <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                                  {item.key}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-6 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50 space-y-3">
                      <Package className="w-7 h-7 text-slate-300 mx-auto" />
                      <div className="text-xs text-slate-600">
                        このアセットに登録されているアイテム画像がありません
                      </div>
                      <input
                        type="text"
                        value={editingItemKey}
                        onChange={(e) => setEditingItemKey(e.target.value)}
                        placeholder="アイテム名を入力"
                        className="w-full max-w-xs mx-auto block px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                      />
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingItemLineIndex(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={!editingItemKey.trim()}
                    onClick={() => handleConfirmItemEdit()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
                  >
                    このアイテムに変更
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
