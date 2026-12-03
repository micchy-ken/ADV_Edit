/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { CharacterConfig, ScenarioConfig } from '../types';
import {
  buildPlayerLaunchLinkTag,
  PlayerTargetConfig,
} from '../services/githubScenarioSync';
import SafeImage from './SafeImage';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Link as LinkIcon,
  Package,
  Plus,
  Sparkles,
  Type,
  Users,
} from 'lucide-react';

export interface SolidColorSceneOption {
  key: '黒' | '白';
  label: string;
  swatch: string;
  text: string;
}

export const SOLID_COLOR_SCENES: readonly SolidColorSceneOption[] = [
  { key: '黒', label: '黒背景（暗転）', swatch: '#0f172a', text: '#ffffff' },
  { key: '白', label: '白背景（フラッシュ）', swatch: '#ffffff', text: '#0f172a' },
];

interface SharedSceneInsertPanelProps {
  activeAsset: ScenarioConfig;
  onInsertScene: (snippet: string) => void;
}

/**
 * Unified Scene & Backdrop insertion panel shared identically by Text Mode and Chat Mode.
 */
export function SharedSceneInsertPanel({
  activeAsset,
  onInsertScene,
}: SharedSceneInsertPanelProps) {
  const [sceneTelop, setSceneTelop] = useState('');

  const scenes = useMemo(
    () => Object.entries(activeAsset.scenes || {}),
    [activeAsset]
  );

  const handleSelectScene = (sceneKey: string) => {
    const cleanTelop = sceneTelop.trim();
    const snippet = cleanTelop
      ? `【シーン】${sceneKey}「${cleanTelop}」`
      : `【シーン】${sceneKey}`;
    onInsertScene(snippet);
    if (cleanTelop) {
      setSceneTelop('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Optional Central Telop */}
      <div className="space-y-1.5">
        <label
          htmlFor="shared-scene-telop-input"
          className="block text-xs font-semibold text-slate-700"
        >
          中央テロップ（任意）
        </label>
        <input
          id="shared-scene-telop-input"
          type="text"
          value={sceneTelop}
          onChange={(e) => setSceneTelop(e.target.value)}
          placeholder="例: 第1話 はじまり（空欄なら背景のみ）"
          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
        />
      </div>

      {/* Active Asset Registered Scenes */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
            <span>{activeAsset.id} のシーン背景</span>
          </span>
          <span className="text-slate-500 tabular-nums">{scenes.length} 件</span>
        </div>

        {scenes.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
            このアセットに登録されたシーンはありません。
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {scenes.map(([sceneKey, sceneUrl]) => (
              <button
                key={sceneKey}
                type="button"
                onClick={() => handleSelectScene(sceneKey)}
                className="group text-left rounded-lg border border-slate-200 overflow-hidden bg-white hover:border-teal-700 transition-colors cursor-pointer"
              >
                <div className="relative aspect-video bg-slate-900 overflow-hidden">
                  <SafeImage
                    src={sceneUrl}
                    alt={sceneKey}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
                <div className="px-2.5 py-2">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {sceneKey}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    【シーン】{sceneKey}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Built-in Solid Color Backdrops (黒 / 白) */}
      <div className="pt-4 border-t border-slate-200 space-y-2.5">
        <div className="text-xs font-semibold text-slate-700">単色背景（共通演出）</div>
        <div className="grid grid-cols-2 gap-2.5">
          {SOLID_COLOR_SCENES.map((bg) => (
            <button
              key={bg.key}
              type="button"
              onClick={() => handleSelectScene(bg.key)}
              className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-white hover:border-teal-700 transition-colors cursor-pointer text-left"
            >
              <span
                className="w-7 h-7 rounded border border-slate-300 shrink-0"
                style={{ backgroundColor: bg.swatch }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {bg.key}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{bg.label}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface SharedStructureEffectsPanelProps {
  scenarios: Record<string, ScenarioConfig>;
  activeAsset: ScenarioConfig;
  playerTarget: PlayerTargetConfig;
  defaultTitle?: string;
  /** Optional list of character keys currently registered in 【登場人物】 to highlight & sort first */
  highlightedCharacterKeys?: string[];
  /** Whether asset switching tags can be inserted (true in Text Mode, false in fixed-asset Chat Mode) */
  allowAssetSwitch?: boolean;
  onInsertSnippet: (snippet: string) => void;
}

/**
 * Unified Structure & Effects panel shared identically by Text Mode and Chat Mode.
 * Includes the 2-step Spotlight picker (スポット開始 -> 登場人物を選択).
 */
export function SharedStructureEffectsPanel({
  scenarios,
  activeAsset,
  playerTarget,
  defaultTitle,
  highlightedCharacterKeys = [],
  allowAssetSwitch = false,
  onInsertSnippet,
}: SharedStructureEffectsPanelProps) {
  const [isSpotlightPickerOpen, setIsSpotlightPickerOpen] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [continueUrl, setContinueUrl] = useState('');
  const [copiedLaunchTag, setCopiedLaunchTag] = useState(false);

  const playerLaunchLinkTag = useMemo(
    () => buildPlayerLaunchLinkTag(playerTarget),
    [playerTarget]
  );

  const handleCopyLaunchTag = async () => {
    try {
      await navigator.clipboard.writeText(playerLaunchLinkTag);
      setCopiedLaunchTag(true);
      window.setTimeout(() => setCopiedLaunchTag(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const assetIds = useMemo(() => Object.keys(scenarios), [scenarios]);

  const highlightedSet = useMemo(
    () => new Set(highlightedCharacterKeys),
    [highlightedCharacterKeys]
  );

  // Characters available for Spotlight: active asset characters, with currently active cast sorted first
  const spotlightCharacters = useMemo<CharacterConfig[]>(() => {
    const allChars = Object.values(activeAsset.characters || {});
    if (highlightedSet.size === 0) return allChars;
    return [...allChars].sort((a, b) => {
      const aActive = highlightedSet.has(a.key) ? 1 : 0;
      const bActive = highlightedSet.has(b.key) ? 1 : 0;
      return bActive - aActive;
    });
  }, [activeAsset, highlightedSet]);

  // Items available for display (current asset first; in Text Mode also include other assets' items)
  const displayItems = useMemo(() => {
    const result: {
      assetId: string;
      key: string;
      name: string;
      imageUrl: string;
      isCurrent: boolean;
    }[] = [];

    const sourceScenarios = allowAssetSwitch
      ? Object.values(scenarios)
      : [activeAsset];

    for (const scenario of sourceScenarios) {
      if (!scenario?.items) continue;
      for (const item of Object.values(scenario.items)) {
        result.push({
          assetId: scenario.id,
          key: item.key,
          name: item.name,
          imageUrl: item.imageUrl,
          isCurrent: scenario.id === activeAsset.id,
        });
      }
    }
    return result.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }, [scenarios, activeAsset, allowAssetSwitch]);

  const handleSelectSpotlightCharacter = (charKey: string) => {
    onInsertSnippet(`【スポット】${charKey}`);
    setIsSpotlightPickerOpen(false);
  };

  const handleInsertTitle = () => {
    const text = titleInput.trim() || defaultTitle?.trim() || '新しいタイトル';
    onInsertSnippet(`【タイトル】\n${text}`);
    setTitleInput('');
  };

  const handleInsertContinue = () => {
    const url = continueUrl.trim();
    const snippet = url ? `【続く】\n${url}` : '【続く】\nhttps://';
    onInsertSnippet(snippet);
    if (url) setContinueUrl('');
  };

  return (
    <div className="space-y-5">
      {/* 1. Spotlight Effect (Step 1: スポット開始 -> Step 2: 登場人物を選択) */}
      <div className="space-y-2.5">
        <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          <span>スポット演出</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-expanded={isSpotlightPickerOpen}
            onClick={() => setIsSpotlightPickerOpen((prev) => !prev)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              isSpotlightPickerOpen
                ? 'bg-teal-700 border-teal-700 text-white'
                : 'bg-teal-50/70 border-teal-300 text-teal-900 hover:bg-teal-50 hover:border-teal-600'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>スポット開始</span>
            {isSpotlightPickerOpen ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsSpotlightPickerOpen(false);
              onInsertSnippet('【スポット終了】');
            }}
            className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            【スポット終了】
          </button>
        </div>

        {/* Step 2: Choose Character to Spotlight */}
        {isSpotlightPickerOpen && (
          <div className="p-3 rounded-xl bg-slate-50 border border-teal-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-teal-900 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>スポットで登場させる人物を選択</span>
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {spotlightCharacters.length} 人
              </span>
            </div>

            {spotlightCharacters.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                このアセットに登録された登場人物がありません。
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {spotlightCharacters.map((char) => {
                  const isOnStage = highlightedSet.has(char.key);
                  return (
                    <button
                      key={char.key}
                      type="button"
                      onClick={() => handleSelectSpotlightCharacter(char.key)}
                      className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-white hover:border-teal-700 hover:bg-teal-50/40 text-left transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                        <SafeImage
                          src={char.avatarUrl}
                          alt={char.displayName || char.key}
                          fallbackLabel={char.displayName || char.key}
                          fallbackColor={char.color}
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {char.displayName || char.key}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {isOnStage ? '登場中 · ' : ''}
                          {char.key}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Title Tag */}
      <div className="space-y-2 pt-4 border-t border-slate-200">
        <label
          htmlFor="shared-title-tag-input"
          className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
        >
          <Type className="w-3.5 h-3.5 text-slate-500" />
          <span>タイトルの挿入</span>
        </label>
        <div className="flex gap-2">
          <input
            id="shared-title-tag-input"
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder={defaultTitle ? `空欄なら「${defaultTitle}」` : 'エピソードタイトルを入力'}
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
          />
          <button
            type="button"
            onClick={handleInsertTitle}
            className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            【タイトル】
          </button>
        </div>
      </div>

      {/* 3. Items */}
      {displayItems.length > 0 && (
        <div className="space-y-2 pt-4 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-slate-500" />
            <span>アイテム表示</span>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {displayItems.map((item) => (
              <button
                key={`${item.assetId}-${item.key}`}
                type="button"
                onClick={() => onInsertSnippet(`【アイテム】${item.key}`)}
                className="flex items-center gap-3 p-2 rounded-lg border border-slate-200 bg-white hover:border-teal-700 transition-colors cursor-pointer text-left"
              >
                <div className="w-10 h-10 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.name}
                    fallbackLabel={item.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    【アイテム】{item.key}
                    {allowAssetSwitch ? ` · ${item.assetId}` : ''}
                  </div>
                </div>
                <Plus className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. End & Continue Tags */}
      <div className="space-y-3 pt-4 border-t border-slate-200">
        <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <LinkIcon className="w-3.5 h-3.5 text-slate-500" />
          <span>終了・次回へ続く</span>
        </div>

        <button
          type="button"
          onClick={() => onInsertSnippet('【おわり】')}
          className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          【おわり】を挿入
        </button>

        <div className="flex gap-2">
          <input
            id="shared-continue-url-input"
            type="url"
            value={continueUrl}
            onChange={(e) => setContinueUrl(e.target.value)}
            placeholder="次話の記事URL (https://...)"
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
          />
          <button
            type="button"
            onClick={handleInsertContinue}
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            【続く】挿入
          </button>
        </div>
      </div>

      {/* 4.5. Player Auto-Launch HTML Link Tag (Matches Selected Player Target) */}
      <div className="space-y-2.5 pt-4 border-t border-slate-200">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <ExternalLink className="w-3.5 h-3.5 text-teal-700" />
            <span>プレイヤー起動リンク（HTML）</span>
          </span>
          <span className="text-[11px] font-mono text-slate-500 truncate">
            {playerTarget.label}
          </span>
        </div>

        <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-600 break-all leading-relaxed select-all">
          {playerLaunchLinkTag}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInsertSnippet(playerLaunchLinkTag)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>起動リンクタグを挿入</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLaunchTag}
            title="起動リンクタグをコピー"
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedLaunchTag ? (
              <>
                <Check className="w-3.5 h-3.5 text-teal-700" />
                <span className="text-teal-700">コピー済</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>コピー</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 5. Asset Tag / Active Asset Status */}
      <div className="space-y-2 pt-4 border-t border-slate-200">
        <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-slate-500" />
          <span>{allowAssetSwitch ? 'アセット切替タグ' : '使用中のアセット'}</span>
        </div>

        {allowAssetSwitch ? (
          <div className="flex flex-wrap gap-1.5">
            {assetIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onInsertSnippet(`【${id}】`)}
                className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  id === activeAsset.id
                    ? 'border-teal-700 bg-teal-50 text-teal-900 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                【{id}】
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-600">現在のシナリオアセット</span>
            <span className="font-semibold text-slate-900 truncate max-w-[60%]">
              {activeAsset.id}（固定）
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
