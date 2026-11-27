/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ScenarioConfig, CharacterConfig } from '../types';
import { Sliders, User, Image, Palette, Download, HelpCircle, Package, X, Sparkles, Check, FileImage, Layers, Zap } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { createOptimizedDataUrl } from '../utils/imageOptimizer';

interface ScenarioManagerProps {
  scenarios: Record<string, ScenarioConfig>;
  onUpdateScenarios?: (updated: Record<string, ScenarioConfig>) => void;
}

export default function ScenarioManager({ scenarios, onUpdateScenarios }: ScenarioManagerProps) {
  const [selectedId, setSelectedId] = useState<string>(Object.keys(scenarios)[0] || '');
  const [expandedImage, setExpandedImage] = useState<{ url: string; title: string } | null>(null);
  
  // Display Mode toggle for previewing: 'optimized' (WEB用) vs 'original' (高画質原本)
  const [previewMode, setPreviewMode] = useState<'optimized' | 'original'>('optimized');

  // Modal tab preview mode
  const [modalMode, setModalMode] = useState<'optimized' | 'original'>('optimized');

  // Asset creation form state
  const [newAssetType, setNewAssetType] = useState<'character' | 'scene'>('character');
  const [newAssetKey, setNewAssetKey] = useState<string>('');
  const [newAssetDisplayName, setNewAssetDisplayName] = useState<string>('');
  const [newAssetUrl, setNewAssetUrl] = useState<string>('');
  const [optimizedWebpPreview, setOptimizedWebpPreview] = useState<string | null>(null);
  const [isProcessingAsset, setIsProcessingAsset] = useState<boolean>(false);
  const [assetSuccessMsg, setAssetSuccessMsg] = useState<string | null>(null);

  const activeScenario = scenarios[selectedId];

  // Export current scenarios as JSON configuration file
  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(scenarios, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "adventure_scenarios.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Generate WEB optimization preview when new asset URL or File is entered
  const handleGenerateOptimizedPreview = async (url: string) => {
    if (!url) {
      setOptimizedWebpPreview(null);
      return;
    }
    setIsProcessingAsset(true);
    try {
      const optimized = await createOptimizedDataUrl(url, { maxWidth: 640, maxHeight: 960, quality: 0.82 });
      setOptimizedWebpPreview(optimized);
    } catch (e) {
      console.warn("Failed to generate optimized preview:", e);
    } finally {
      setIsProcessingAsset(false);
    }
  };

  // Handle local image file upload & simultaneous optimization
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const originalDataUrl = event.target?.result as string;
      setNewAssetUrl(originalDataUrl);
      await handleGenerateOptimizedPreview(originalDataUrl);
    };
    reader.readAsDataURL(file);
  };

  // Register new asset into active scenario configuration
  const handleAddAsset = () => {
    if (!activeScenario || !newAssetKey || !newAssetUrl) return;

    const updatedScenarios = { ...scenarios };
    const currentConfig = { ...updatedScenarios[selectedId] };

    // The optimized version is generated simultaneously
    const targetUrl = optimizedWebpPreview || newAssetUrl;

    if (newAssetType === 'character') {
      currentConfig.characters = {
        ...currentConfig.characters,
        [newAssetKey]: {
          key: newAssetKey,
          displayName: newAssetDisplayName || newAssetKey,
          avatarUrl: targetUrl,
          color: "#10b981",
          position: "center"
        }
      };
    } else {
      currentConfig.scenes = {
        ...currentConfig.scenes,
        [newAssetKey]: targetUrl
      };
    }

    updatedScenarios[selectedId] = currentConfig;
    if (onUpdateScenarios) {
      onUpdateScenarios(updatedScenarios);
    }

    setAssetSuccessMsg(`新規アセット【${newAssetKey}】を最適化処理し、シナリオに追加しました！`);
    setNewAssetKey('');
    setNewAssetDisplayName('');
    setNewAssetUrl('');
    setOptimizedWebpPreview(null);

    setTimeout(() => setAssetSuccessMsg(null), 3000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 p-4 md:p-6" id="scenario-manager-root">
      
      {/* Sidebar - Scenario select & Export */}
      <div className="lg:col-span-1 flex flex-col gap-4 bg-zinc-50 border border-zinc-200 rounded-xl p-4 shadow-sm" id="scenario-sidebar">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 flex items-center gap-2 mb-3">
            <Sliders className="w-4 h-4 text-purple-600" />
            登録済みシナリオ一覧
          </h2>
          <div className="flex flex-col gap-1.5" id="scenario-list">
            {Object.keys(scenarios).map((id) => (
              <div key={id} className="group flex items-center justify-between gap-1">
                <button
                  onClick={() => setSelectedId(id)}
                  className={`flex-1 text-left px-3 py-2 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    selectedId === id
                      ? 'bg-purple-50 text-purple-950 border-purple-300 ring-1 ring-purple-300/30'
                      : 'bg-white border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  <div className="text-[11px] font-bold text-zinc-700 mb-1">{id}</div>
                  {scenarios[id].characters && Object.keys(scenarios[id].characters).length > 0 && (
                    <div className="text-[9.5px] font-normal text-zinc-500 overflow-hidden text-ellipsis line-clamp-1 leading-relaxed">
                      {Object.values(scenarios[id].characters).map(c => c.displayName || c.key).join(', ')}
                    </div>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Global Image Preview Mode Toggle */}
        <div className="bg-purple-900/5 border border-purple-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-purple-900">
            <span className="flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-purple-600 fill-purple-600" />
              プレビュー表示切り替え
            </span>
          </div>
          <p className="text-[9.5px] text-zinc-500 leading-relaxed">
            ゲーム本番では「WEB用最適化」が自動適用され、高速・軽量に読み込まれます。
          </p>
          <div className="grid grid-cols-2 gap-1.5 bg-zinc-200/60 p-1 rounded-lg">
            <button
              onClick={() => setPreviewMode('optimized')}
              className={`py-1 px-2 text-[10px] font-bold rounded-md transition-all cursor-pointer text-center ${
                previewMode === 'optimized'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              WEB再生用 (軽量)
            </button>
            <button
              onClick={() => setPreviewMode('original')}
              className={`py-1 px-2 text-[10px] font-bold rounded-md transition-all cursor-pointer text-center ${
                previewMode === 'original'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              高画質 (原本)
            </button>
          </div>
        </div>

        {/* JSON Backup tools */}
        <div className="border-t border-zinc-200 pt-4 space-y-2.5">
          <h4 className="text-[11px] font-bold text-zinc-700">外部連携ツール</h4>
          <p className="text-[9px] text-zinc-500">将来的なSQL等への移行用データファイルとして出力します。</p>
          <div className="flex gap-2">
            <button
              onClick={handleExportJSON}
              className="flex-1 flex items-center justify-center gap-1 text-[10px] font-semibold tracking-wide py-1.5 px-2 bg-zinc-800 hover:bg-zinc-900 border border-zinc-750 text-white rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
              設定を書き出す（JSON）
            </button>
          </div>
        </div>
      </div>

      {/* Editor Main Board */}
      <div className="lg:col-span-3 bg-white border border-zinc-200 rounded-xl p-4 md:p-6 shadow-sm flex flex-col gap-6" id="scenario-manager-main">
        {activeScenario ? (
          <>
            {/* Top config bar */}
            <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-zinc-800 flex items-center gap-2">
                    <span>現在のシナリオID:</span>
                    <span className="font-mono text-purple-600 font-black bg-purple-50 px-2 py-0.5 rounded border border-purple-200">【{activeScenario.id}】</span>
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold text-zinc-600 bg-white px-2.5 py-1 rounded-lg border border-zinc-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>画像モード: {previewMode === 'optimized' ? 'WEB再生用 (軽量WebP自動選択中)' : '高画質原本'}</span>
                </div>
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1.5 flex items-center gap-1">
                    <Palette className="w-3.5 h-3.5 text-zinc-500" />
                    テーマのアクセント
                  </label>
                  <input
                    type="text"
                    value={activeScenario.themeColor}
                    readOnly
                    className="w-full text-xs px-3 py-2 rounded-lg border border-zinc-200 bg-zinc-100 text-zinc-500 cursor-not-allowed font-mono"
                  />
                </div>
              </div>
            </div>

            {/* NEW ASSET ADDITION & OPTIMIZATION PANEL */}
            <div className="bg-gradient-to-r from-purple-50/80 via-white to-emerald-50/80 border border-purple-200/80 rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-purple-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-sm">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-zinc-900">新規アセット追加 & WEB再生用同時生成</h3>
                    <p className="text-[10px] text-zinc-500">高画質画像のまま追加しても、ゲーム再生用の軽量WebPが自動作成されます。</p>
                  </div>
                </div>
              </div>

              {assetSuccessMsg && (
                <div className="p-3 bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-2 animate-fade-in shadow-sm">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{assetSuccessMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-700 mb-1">アセット種類</label>
                  <select
                    value={newAssetType}
                    onChange={(e) => setNewAssetType(e.target.value as 'character' | 'scene')}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white font-semibold text-zinc-800"
                  >
                    <option value="character">登場人物 (キャラクター)</option>
                    <option value="scene">背景シーン (背景画像)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-700 mb-1">
                    {newAssetType === 'character' ? 'ブログ用キー (例: アキ)' : 'シーン名 (例: 街道)'}
                  </label>
                  <input
                    type="text"
                    placeholder="キー名を入力"
                    value={newAssetKey}
                    onChange={(e) => setNewAssetKey(e.target.value)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white font-mono text-zinc-800"
                  />
                </div>

                {newAssetType === 'character' && (
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-700 mb-1">ゲーム内表示名</label>
                    <input
                      type="text"
                      placeholder="表示名 (例: アキ)"
                      value={newAssetDisplayName}
                      onChange={(e) => setNewAssetDisplayName(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-800"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-bold text-zinc-700">画像ソースの指定 (URLまたはファイル指定)</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="画像URLを入力 (https://...)"
                    value={newAssetUrl}
                    onChange={(e) => {
                      setNewAssetUrl(e.target.value);
                      handleGenerateOptimizedPreview(e.target.value);
                    }}
                    className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white font-mono text-zinc-800"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs rounded-lg cursor-pointer transition-colors shrink-0">
                    <FileImage className="w-3.5 h-3.5" />
                    <span>ファイルから選択</span>
                    <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Realtime Optimization Dual Preview */}
              {newAssetUrl && (
                <div className="bg-white border border-purple-200 rounded-xl p-3 flex flex-col sm:flex-row items-center gap-4 animate-fade-in">
                  <div className="flex items-center gap-3 w-full sm:w-auto shrink-0">
                    <div className="text-center space-y-1">
                      <span className="text-[9px] font-bold text-zinc-500 block">原本 (高画質)</span>
                      <div className="w-20 h-20 rounded-lg border border-zinc-200 overflow-hidden bg-zinc-100 flex items-center justify-center">
                        <img src={newAssetUrl} alt="Original preview" className="w-full h-full object-cover" />
                      </div>
                    </div>
                    <div className="text-zinc-400 font-black text-xs">➔</div>
                    <div className="text-center space-y-1">
                      <span className="text-[9px] font-bold text-purple-600 block flex items-center justify-center gap-0.5">
                        <Zap className="w-3 h-3 fill-purple-600" />
                        WEB再生用 (自動WebP)
                      </span>
                      <div className="w-20 h-20 rounded-lg border border-purple-300 overflow-hidden bg-purple-50 flex items-center justify-center relative">
                        {isProcessingAsset ? (
                          <div className="w-5 h-5 border-2 border-purple-600 border-t-transparent rounded-full animate-spin"></div>
                        ) : optimizedWebpPreview ? (
                          <img src={optimizedWebpPreview} alt="Optimized preview" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-[9px] text-zinc-400">生成中...</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 text-[10px] text-zinc-600 space-y-1 border-t sm:border-t-0 sm:border-l border-zinc-200 pt-2 sm:pt-0 sm:pl-4">
                    <p className="font-bold text-purple-900">最適化画像がセットで生成されます</p>
                    <p className="text-zinc-500 leading-relaxed">
                      ゲーム本番再生時には自動的に軽量最適化版が適用され、表示のチラつきやネットワーク遅延を完全に回避します。設定画面ではいつでも原本と両方を確認できます。
                    </p>
                    <button
                      onClick={handleAddAsset}
                      disabled={!newAssetKey || !newAssetUrl}
                      className="mt-2 py-2 px-4 bg-purple-600 hover:bg-purple-500 disabled:bg-zinc-300 text-white font-bold text-xs rounded-lg transition-all shadow cursor-pointer flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>シナリオアセットに追加登録</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scenes config card boards */}
            {activeScenario.scenes && Object.keys(activeScenario.scenes).length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                    <Image className="w-4 h-4 text-purple-600" />
                    シーン設定 (背景画像の切り替え)
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(activeScenario.scenes).map(([sceneName, sceneUrl]: [string, string]) => (
                    <div key={sceneName} className="border border-zinc-200 rounded-xl p-4 flex flex-col gap-3 bg-zinc-50/50">
                      <div className="flex items-start gap-3">
                        <div className="w-24 h-16 rounded-xl border border-zinc-200 overflow-hidden bg-white shrink-0 shadow relative group">
                          {previewMode === 'optimized' ? (
                            <OptimizedImage
                              src={sceneUrl}
                              alt={`Scene ${sceneName}`}
                              optimizeOptions={{ maxWidth: 640, maxHeight: 400, quality: 0.82 }}
                              className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition-opacity"
                              onClick={() => setExpandedImage({ url: sceneUrl, title: `【シーン】${sceneName}` })}
                            />
                          ) : (
                            <img
                              src={sceneUrl}
                              alt={`Scene ${sceneName}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition-opacity"
                              onClick={() => setExpandedImage({ url: sceneUrl, title: `【シーン】${sceneName}` })}
                            />
                          )}
                          <span className={`absolute bottom-1 right-1 text-[8px] font-mono px-1 py-0.2 rounded font-bold ${previewMode === 'optimized' ? 'bg-purple-600 text-white' : 'bg-black/70 text-white'}`}>
                            {previewMode === 'optimized' ? 'WebP再生用' : '原本'}
                          </span>
                        </div>
                        <div className="flex-1 space-y-1">
                          <div className="text-[10px] font-mono text-zinc-400">
                            シーン名: <span className="text-zinc-700 font-bold font-sans bg-zinc-100 px-1 py-0.5 rounded">【シーン】{sceneName}</span>
                          </div>
                          <div>
                            <label className="block text-[9px] font-bold text-zinc-500 mt-2 mb-0.5">画像URL</label>
                            <input
                              type="text"
                              value={sceneUrl}
                              readOnly
                              className="w-full text-xs px-2 py-1 rounded border border-zinc-200 bg-zinc-100 text-zinc-500 font-mono cursor-not-allowed"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Character list config card boards */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-purple-600" />
                  登場人物の設定 (キャラクタープロファイル)
                </h3>
              </div>

              {Object.keys(activeScenario.characters).length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed border-zinc-200 rounded-xl text-zinc-400 text-xs">
                  登場人物が登録されていません。
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(activeScenario.characters).map(([key, char]: [string, any]) => (
                    <div key={key} className="border border-zinc-200 rounded-xl p-4 flex flex-col gap-3 bg-zinc-50/50 transition-all relative">
                      
                      {/* Key badge / Avatar mini form */}
                      <div className="flex items-start gap-3">
                        <div className="w-16 h-16 rounded-xl border border-zinc-200 overflow-hidden bg-white shrink-0 shadow relative group">
                          {previewMode === 'optimized' ? (
                            <OptimizedImage
                              src={char.avatarUrl}
                              alt={char.displayName}
                              optimizeOptions={{ maxWidth: 300, maxHeight: 400, quality: 0.82 }}
                              className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition-opacity"
                              onClick={() => setExpandedImage({ url: char.avatarUrl, title: `【キャラ】${char.displayName || char.key}` })}
                            />
                          ) : (
                            <img
                              src={char.avatarUrl}
                              alt={char.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition-opacity"
                              onClick={() => setExpandedImage({ url: char.avatarUrl, title: `【キャラ】${char.displayName || char.key}` })}
                            />
                          )}
                          <span className={`absolute bottom-1 right-1 text-[7.5px] font-mono px-1 py-0.2 rounded font-bold ${previewMode === 'optimized' ? 'bg-purple-600 text-white' : 'bg-black/70 text-white'}`}>
                            {previewMode === 'optimized' ? 'WebP' : '原本'}
                          </span>
                        </div>
                        <div className="flex-1 space-y-1">
                          <div className="text-[10px] font-mono text-zinc-400">
                            ブログ紐付け名: <span className="text-zinc-700 font-bold font-sans bg-zinc-100 px-1 py-0.5 rounded">&#123;{char.key}&#125;</span>
                          </div>
                          <div>
                            <label className="text-[10px] font-semibold text-zinc-500">ゲーム内表示名</label>
                            <input
                              type="text"
                              value={char.displayName}
                              readOnly
                              className="w-full text-xs px-2 py-1 rounded border border-zinc-200 bg-zinc-100 text-zinc-500 cursor-not-allowed"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Detail configurations */}
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200/50 text-[10px]">
                        <div>
                          <label className="block text-zinc-500 mb-0.5 font-bold">ブランド色</label>
                          <div className="flex gap-1.5 items-center">
                            <div className="w-5 h-5 rounded border border-zinc-300" style={{ backgroundColor: char.color }} />
                            <span className="font-mono text-[9px] uppercase">{char.color}</span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-zinc-500 mb-0.5 font-bold">立ち位置</label>
                          <input
                            title="Position"
                            value={char.position === 'left' ? '左 (Left)' : char.position === 'right' ? '右 (Right)' : '中央 (Center)'}
                            readOnly
                            className="w-full text-[10px] px-1.5 py-0.5 rounded border border-zinc-200 bg-zinc-100 text-zinc-500 cursor-not-allowed"
                          />
                        </div>
                      </div>

                      {/* Image custom URL */}
                      <div>
                        <label className="block text-[9px] font-bold text-zinc-500 mb-0.5">画像URL</label>
                        <input
                          type="text"
                          value={char.avatarUrl}
                          readOnly
                          className="w-full text-[10px] px-2 py-0.5 rounded border border-zinc-200 bg-zinc-100 text-zinc-400 font-mono cursor-not-allowed"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Hint Box */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 flex gap-2 text-xs text-zinc-600 items-start">
              <HelpCircle className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-zinc-800">ブログ内で作成キャラクターを呼び出す方法</span>
                <p className="leading-relaxed">
                  ブログ作成画面などで、シナリオブロック <code className="bg-zinc-100 font-mono text-[10px] px-1 py-0.5 rounded text-zinc-800">【{activeScenario.id}】</code> 内に、登場人物キーを書いてコロン (<code className="bg-zinc-100 font-mono text-[10px] px-0.5 py-0.5 rounded text-zinc-800">:</code>) で区切ります。
                </p>
                <div className="font-mono bg-white p-2 rounded-md border text-[10px] space-y-1">
                  <div>【{activeScenario.id}】</div>
                  {Object.keys(activeScenario.characters).slice(0, 2).map((key, i) => (
                    <div key={key}>{key}: {i === 0 ? "おや、今日もブログを編集しているね！" : "はい！リアルタイムにシミュレートを検証しています。"}</div>
                  ))}
                  <div>【終了】</div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-zinc-400">
            <Sliders className="w-12 h-12 mb-3 stroke-1" />
            <p className="text-xs">表示できるシナリオ設定がありません。</p>
          </div>
        )}
      </div>

      {/* Expanded Image Modal with Comparison Tabs */}
      {expandedImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 backdrop-blur-md"
          onClick={() => setExpandedImage(null)}
        >
          <div className="relative max-w-4xl w-full h-full flex flex-col items-center justify-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button 
              className="absolute top-2 right-2 z-50 text-white bg-zinc-800/80 p-2 rounded-full hover:bg-zinc-700 transition-colors cursor-pointer"
              onClick={() => setExpandedImage(null)}
            >
              <X className="w-6 h-6" />
            </button>

            {/* Modal Title & Tab Controls */}
            <div className="bg-zinc-900 border border-zinc-800 px-4 py-2 rounded-2xl flex flex-wrap items-center justify-between gap-3 w-full max-w-xl">
              <span className="text-xs font-bold text-white tracking-wide truncate max-w-[200px]">
                {expandedImage.title}
              </span>

              <div className="flex bg-black/60 p-1 rounded-xl border border-zinc-800 text-[10px]">
                <button
                  onClick={() => setModalMode('optimized')}
                  className={`px-3 py-1 font-bold rounded-lg transition-all cursor-pointer ${
                    modalMode === 'optimized' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  再生用軽量WebP
                </button>
                <button
                  onClick={() => setModalMode('original')}
                  className={`px-3 py-1 font-bold rounded-lg transition-all cursor-pointer ${
                    modalMode === 'original' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  高画質原本
                </button>
              </div>
            </div>

            {/* Image display */}
            <div className="flex-1 flex items-center justify-center overflow-hidden w-full max-h-[75vh]">
              {modalMode === 'optimized' ? (
                <OptimizedImage 
                  src={expandedImage.url} 
                  alt="Expanded view" 
                  optimizeOptions={{ maxWidth: 1024, maxHeight: 1024, quality: 0.85 }}
                  className="max-w-full max-h-full object-contain drop-shadow-2xl rounded-xl border border-purple-500/30"
                />
              ) : (
                <img 
                  src={expandedImage.url} 
                  alt="Expanded original view" 
                  className="max-w-full max-h-full object-contain drop-shadow-2xl rounded-xl border border-zinc-700"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>

            <p className="text-[10px] text-zinc-400 font-mono text-center">
              {modalMode === 'optimized' ? '※ ゲーム本番で再生される高速WebP表示です' : '※ 元の高精度オリジナル画像データです'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
