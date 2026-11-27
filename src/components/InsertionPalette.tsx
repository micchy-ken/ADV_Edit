/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { ScenarioConfig } from '../types';
import SafeImage from './SafeImage';
import {
  Check,
  Image as ImageIcon,
  Layers,
  Link as LinkIcon,
  Package,
  Plus,
  Sparkles,
  Type,
  Users,
} from 'lucide-react';

export type InsertMode = 'line' | 'inline' | 'title-block';

interface InsertionPaletteProps {
  scenarios: Record<string, ScenarioConfig>;
  activeAssetId: string;
  onChangeActiveAsset: (assetId: string) => void;
  onInsert: (snippet: string, options?: { mode?: InsertMode; cursorOffsetFromEnd?: number }) => void;
}

type PaletteTab = 'characters' | 'scenes' | 'structure';

const SOLID_COLOR_SCENES = [
  { key: '黒', label: '黒背景（暗転）', swatch: '#0f172a', text: '#ffffff' },
  { key: '白', label: '白背景（フラッシュ）', swatch: '#ffffff', text: '#0f172a' },
];

export default function InsertionPalette({
  scenarios,
  activeAssetId,
  onChangeActiveAsset,
  onInsert,
}: InsertionPaletteProps) {
  const [activeTab, setActiveTab] = useState<PaletteTab>('characters');
  const [selectedCast, setSelectedCast] = useState<string[]>([]);
  const [crossAssetId, setCrossAssetId] = useState<string>('');
  const [sceneTelop, setSceneTelop] = useState<string>('');
  const [titleInput, setTitleInput] = useState<string>('');
  const [continueUrl, setContinueUrl] = useState<string>('');

  const assetIds = useMemo(() => Object.keys(scenarios), [scenarios]);
  const activeAsset = scenarios[activeAssetId] || scenarios[assetIds[0]];

  const characters = useMemo(
    () => (activeAsset ? Object.values(activeAsset.characters) : []),
    [activeAsset]
  );

  const scenes = useMemo(
    () => (activeAsset ? Object.entries(activeAsset.scenes) : []),
    [activeAsset]
  );

  // Collect items from active asset first, then all other assets so none are hidden
  const allItems = useMemo(() => {
    const result: { assetId: string; key: string; name: string; imageUrl: string; isCurrent: boolean }[] = [];
    for (const scenario of Object.values(scenarios)) {
      if (!scenario.items) continue;
      for (const item of Object.values(scenario.items)) {
        result.push({
          assetId: scenario.id,
          key: item.key,
          name: item.name,
          imageUrl: item.imageUrl,
          isCurrent: scenario.id === activeAsset?.id,
        });
      }
    }
    return result.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }, [scenarios, activeAsset]);

  const crossAsset = crossAssetId ? scenarios[crossAssetId] : undefined;

  const toggleCastMember = (memberToken: string) => {
    setSelectedCast((prev) => {
      if (prev.includes(memberToken)) {
        return prev.filter((item) => item !== memberToken);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), memberToken];
      }
      return [...prev, memberToken];
    });
  };

  const handleInsertCast = () => {
    if (selectedCast.length === 0) return;
    onInsert(`【登場人物】${selectedCast.join('、')}`, { mode: 'line' });
  };

  const handleInsertSimultaneousDialogue = () => {
    if (selectedCast.length === 0) return;
    onInsert(`${selectedCast.join('、')}: `, { mode: 'line' });
  };

  const handleInsertScene = (sceneKey: string) => {
    const cleanTelop = sceneTelop.trim();
    const tag = cleanTelop ? `【シーン】${sceneKey}「${cleanTelop}」` : `【シーン】${sceneKey}`;
    onInsert(tag, { mode: 'line' });
    if (cleanTelop) {
      setSceneTelop('');
    }
  };

  const handleInsertTitle = () => {
    const text = titleInput.trim() || '新しいタイトル';
    onInsert(`【タイトル】\n${text}`, { mode: 'line' });
    setTitleInput('');
  };

  const handleInsertContinue = () => {
    const url = continueUrl.trim();
    const snippet = url ? `【続く】\n${url}` : '【続く】\nhttps://';
    onInsert(snippet, { mode: 'line' });
    if (url) setContinueUrl('');
  };

  if (!activeAsset) {
    return (
      <div className="p-6 text-sm text-slate-500">
        利用可能なアセットがありません。上部から同期を行ってください。
      </div>
    );
  }

  return (
    <aside className="flex flex-col h-full bg-white">
      {/* Asset Selector Bar */}
      <div className="px-4 py-3.5 border-b border-slate-200 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="palette-asset-select" className="text-xs font-semibold text-slate-600">
            現在のアセット
          </label>
          <button
            type="button"
            onClick={() => onInsert(`【${activeAsset.id}】`, { mode: 'line' })}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline cursor-pointer whitespace-nowrap"
          >
            【{activeAsset.id}】を本文に挿入
          </button>
        </div>

        <select
          id="palette-asset-select"
          value={activeAsset.id}
          onChange={(e) => {
            onChangeActiveAsset(e.target.value);
            setSelectedCast([]);
          }}
          className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:border-teal-700 cursor-pointer"
        >
          {assetIds.map((id) => (
            <option key={id} value={id}>
              {id}（役名 {Object.keys(scenarios[id].characters).length} / シーン{' '}
              {Object.keys(scenarios[id].scenes).length}）
            </option>
          ))}
        </select>

        {/* Segmented Category Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'characters'}
            onClick={() => setActiveTab('characters')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'characters'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            役名・セリフ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scenes'}
            onClick={() => setActiveTab('scenes')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'scenes'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            シーン・背景
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'structure'}
            onClick={() => setActiveTab('structure')}
            className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'structure'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            構造・演出
          </button>
        </div>
      </div>

      {/* Scrollable Palette Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* TAB 1: CHARACTERS */}
        {activeTab === 'characters' && (
          <>
            {/* Multi-select Cast & Simultaneous Dialogue Bar */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-500" />
                  登場人物の選択（最大4名）
                </span>
                <span className="text-slate-500 tabular-nums">{selectedCast.length} / 4</span>
              </div>

              {selectedCast.length > 0 ? (
                <p className="text-xs text-slate-700 font-mono truncate">
                  {selectedCast.join('、')}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  下のチェックで選ぶと【登場人物】や同時発話をまとめて挿入できます
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedCast.length === 0}
                  onClick={handleInsertCast}
                  className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  【登場人物】を挿入
                </button>
                <button
                  type="button"
                  disabled={selectedCast.length < 2}
                  onClick={handleInsertSimultaneousDialogue}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  同時発話
                </button>
                {selectedCast.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCast([])}
                    className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    解除
                  </button>
                )}
              </div>
            </div>

            {/* Active Asset Character List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>クリックで「役名: 」をカーソル位置へ挿入</span>
                <button
                  type="button"
                  onClick={() => onInsert('', { mode: 'line' })}
                  className="text-slate-600 hover:text-slate-900 hover:underline cursor-pointer whitespace-nowrap"
                >
                  ナレーション改行
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {characters.map((char) => {
                  const isChecked = selectedCast.includes(char.key);
                  return (
                    <div
                      key={char.key}
                      className={`flex items-center gap-2.5 p-2 rounded-lg border transition-colors ${
                        isChecked
                          ? 'border-teal-700 bg-teal-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      {/* Cast Toggle Checkbox */}
                      <button
                        type="button"
                        onClick={() => toggleCastMember(char.key)}
                        aria-label={`${char.displayName || char.key} を登場人物に選択`}
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isChecked
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'border-slate-300 bg-white hover:border-slate-400'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5" />}
                      </button>

                      {/* Main Character Insert Button */}
                      <button
                        type="button"
                        onClick={() => onInsert(`${char.key}: `, { mode: 'line' })}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                          <SafeImage
                            src={char.avatarUrl}
                            alt={char.displayName || char.key}
                            fallbackLabel={char.displayName || char.key}
                            fallbackColor={char.color}
                            className="w-full h-full object-cover object-top"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: char.color }}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {char.displayName || char.key}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 font-mono truncate">
                            {char.key}:
                          </div>
                        </div>
                      </button>

                      {/* Quick Spotlight Button */}
                      <button
                        type="button"
                        onClick={() => onInsert(`【スポット】${char.key}`, { mode: 'line' })}
                        title={`【スポット】${char.key} を挿入`}
                        className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-teal-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        スポット
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cross-Asset Guest Character Insertion */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <label htmlFor="cross-asset-select" className="block text-xs font-semibold text-slate-700">
                別アセットのキャラをゲスト出演させる
              </label>
              <select
                id="cross-asset-select"
                value={crossAssetId}
                onChange={(e) => setCrossAssetId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <option value="">別アセットを選択...</option>
                {assetIds
                  .filter((id) => id !== activeAsset.id)
                  .map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
              </select>

              {crossAsset && (
                <div className="grid grid-cols-2 gap-2">
                  {Object.values(crossAsset.characters).map((guest) => {
                    const token = `（${crossAsset.id}）${guest.key}`;
                    const isChecked = selectedCast.includes(token);
                    return (
                      <div
                        key={guest.key}
                        className="flex items-center gap-1.5 p-1.5 rounded-lg border border-slate-200 bg-slate-50/70"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCastMember(token)}
                          title="【登場人物】リストに追加"
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                            isChecked
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onInsert(`${guest.key}: `, { mode: 'line' })}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                          title={`「${guest.key}: 」を挿入（先に登場人物へ ${token} を追加すると立ち絵が出ます）`}
                        >
                          <div className="w-7 h-7 rounded overflow-hidden shrink-0 bg-slate-200">
                            <SafeImage
                              src={guest.avatarUrl}
                              alt={guest.displayName}
                              fallbackLabel={guest.displayName}
                              fallbackColor={guest.color}
                              className="w-full h-full object-cover object-top"
                            />
                          </div>
                          <span className="text-xs font-medium text-slate-800 truncate">
                            {guest.displayName}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 2: SCENES */}
        {activeTab === 'scenes' && (
          <div className="space-y-5">
            {/* Optional Telop Input */}
            <div className="space-y-1.5">
              <label htmlFor="scene-telop-input" className="block text-xs font-semibold text-slate-700">
                中央テロップ（任意）
              </label>
              <input
                id="scene-telop-input"
                type="text"
                value={sceneTelop}
                onChange={(e) => setSceneTelop(e.target.value)}
                placeholder="例: 第1話 はじまり（空欄なら背景のみ）"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
              />
            </div>

            {/* Active Asset Scenes */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>{activeAsset.id} のシーン背景</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {scenes.map(([sceneKey, sceneUrl]) => (
                  <button
                    key={sceneKey}
                    type="button"
                    onClick={() => handleInsertScene(sceneKey)}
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
            </div>

            {/* Built-in Color Backdrops */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">単色背景（共通演出）</div>
              <div className="grid grid-cols-2 gap-2.5">
                {SOLID_COLOR_SCENES.map((bg) => (
                  <button
                    key={bg.key}
                    type="button"
                    onClick={() => handleInsertScene(bg.key)}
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
        )}

        {/* TAB 3: STRUCTURE & EFFECTS */}
        {activeTab === 'structure' && (
          <div className="space-y-5">
            {/* Title Tag */}
            <div className="space-y-2">
              <label htmlFor="title-tag-input" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-slate-500" />
                タイトルの挿入
              </label>
              <div className="flex gap-2">
                <input
                  id="title-tag-input"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="エピソードタイトルを入力"
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={handleInsertTitle}
                  className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  挿入
                </button>
              </div>
            </div>

            {/* Asset Block Switch */}
            <div className="space-y-2 pt-4 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                アセット切替タグ
              </div>
              <div className="flex flex-wrap gap-1.5">
                {assetIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onInsert(`【${id}】`, { mode: 'line' })}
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
            </div>

            {/* Items */}
            {allItems.length > 0 && (
              <div className="space-y-2 pt-4 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-slate-500" />
                  アイテム表示
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {allItems.map((item) => (
                    <button
                      key={`${item.assetId}-${item.key}`}
                      type="button"
                      onClick={() => onInsert(`【アイテム】${item.key}`, { mode: 'line' })}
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
                          【アイテム】{item.key} · {item.assetId}
                        </div>
                      </div>
                      <Plus className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Spotlight End & Story End Tags */}
            <div className="space-y-2 pt-4 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                演出解除・終了タグ
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onInsert('【スポット終了】', { mode: 'line' })}
                  className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  【スポット終了】
                </button>
                <button
                  type="button"
                  onClick={() => onInsert('【おわり】', { mode: 'line' })}
                  className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  【おわり】
                </button>
              </div>
            </div>

            {/* Continue Tag with Next URL */}
            <div className="space-y-2 pt-4 border-t border-slate-200">
              <label htmlFor="continue-url-input" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5 text-slate-500" />
                次回へ続く（URL連携）
              </label>
              <div className="flex gap-2">
                <input
                  id="continue-url-input"
                  type="url"
                  value={continueUrl}
                  onChange={(e) => setContinueUrl(e.target.value)}
                  placeholder="次話の記事URL (https://...)"
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400"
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
          </div>
        )}
      </div>
    </aside>
  );
}
