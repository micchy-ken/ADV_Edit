/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AssetSyncState, EditorDraft, ScenarioConfig } from './types';
import { DEFAULT_SCENARIOS } from './data/scenarios';
import {
  loadCachedScenarios,
  syncScenariosFromGitHub,
} from './services/githubScenarioSync';
import {
  buildStarterScript,
  draftRepository,
} from './services/draftRepository';
import AssetPicker from './components/AssetPicker';
import ScriptEditorWorkspace from './components/ScriptEditorWorkspace';
import ProductionPreviewModal from './components/ProductionPreviewModal';
import { Play } from 'lucide-react';

type AppView = 'picker' | 'editor';

export default function App() {
  // Initialize immediately from cached GitHub sync or bundled fallback so first render is instant
  const initialCached = useMemo(() => loadCachedScenarios(), []);

  const [scenarios, setScenarios] = useState<Record<string, ScenarioConfig>>(
    () => initialCached?.scenarios || DEFAULT_SCENARIOS
  );

  const [syncState, setSyncState] = useState<AssetSyncState>(() => ({
    status: 'idle',
    source: initialCached ? 'cache' : 'bundled',
    branch: initialCached?.branch,
    syncedAt: initialCached?.syncedAt ?? null,
    errorMessage: null,
    scenarioCount: Object.keys(initialCached?.scenarios || DEFAULT_SCENARIOS).length,
  }));

  const [drafts, setDrafts] = useState<EditorDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [view, setView] = useState<AppView>('picker');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) ?? null,
    [drafts, activeDraftId]
  );

  const handleSyncGitHub = useCallback(async () => {
    setSyncState((prev) => ({
      ...prev,
      status: 'syncing',
      errorMessage: null,
    }));

    const result = await syncScenariosFromGitHub();
    setScenarios(result.scenarios);
    setSyncState({
      status: result.error ? 'error' : 'ready',
      source: result.source,
      branch: result.branch,
      syncedAt: result.syncedAt,
      errorMessage: result.error ?? null,
      scenarioCount: Object.keys(result.scenarios).length,
    });
  }, []);

  // Load saved drafts & sync latest GitHub scenarios on initial mount
  useEffect(() => {
    let mounted = true;
    draftRepository.list().then((loadedDrafts) => {
      if (mounted) {
        setDrafts(loadedDrafts);
      }
    });

    handleSyncGitHub();

    return () => {
      mounted = false;
    };
  }, [handleSyncGitHub]);

  // Step 1 -> Step 2: Select an asset to create a fresh draft and enter 2-column editor
  const handleSelectAssetForNewDraft = async (assetId: string) => {
    const asset = scenarios[assetId];
    if (!asset) return;

    const title = `${asset.id} の新規シナリオ`;
    const content = buildStarterScript(asset, title);
    const created = await draftRepository.create({ title, assetId, content });

    setDrafts((prev) => [created, ...prev]);
    setActiveDraftId(created.id);
    setView('editor');
  };

  const handleOpenDraft = (draftId: string) => {
    setActiveDraftId(draftId);
    setView('editor');
  };

  const handleDeleteDraft = async (draftId: string) => {
    await draftRepository.remove(draftId);
    setDrafts((prev) => prev.filter((d) => d.id !== draftId));
    if (activeDraftId === draftId) {
      setActiveDraftId(null);
      setView('picker');
    }
  };

  const handleUpdateActiveDraft = async (
    patch: Partial<Pick<EditorDraft, 'title' | 'assetId' | 'content'>>
  ) => {
    if (!activeDraftId) return;

    // Optimistic UI update for zero-latency typing
    const nowIso = new Date().toISOString();
    setDrafts((prev) =>
      prev.map((d) => (d.id === activeDraftId ? { ...d, ...patch, updatedAt: nowIso } : d))
    );

    await draftRepository.update(activeDraftId, patch);
  };

  const handleOpenPreview = () => {
    if (!activeDraft) return;
    setIsPreviewOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: Single row, 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => setView('picker')}
          className="text-base font-bold tracking-tight text-slate-900 hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          ADV シナリオエディター
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
          <button
            type="button"
            onClick={() => setView('picker')}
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
            onClick={handleSyncGitHub}
            disabled={syncState.status === 'syncing'}
            className="py-1 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {syncState.status === 'syncing' ? '同期中...' : 'アセット同期'}
          </button>
        </nav>

        {/* Zone 3: Single primary CTA button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleOpenPreview}
            disabled={!activeDraft}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>本番プレビュー</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-h-0">
        {view === 'picker' || !activeDraft ? (
          <AssetPicker
            scenarios={scenarios}
            drafts={drafts}
            syncState={syncState}
            activeDraftId={activeDraftId}
            onSelectAssetForNewDraft={handleSelectAssetForNewDraft}
            onOpenDraft={handleOpenDraft}
            onDeleteDraft={handleDeleteDraft}
            onSyncNow={handleSyncGitHub}
          />
        ) : (
          <ScriptEditorWorkspace
            draft={activeDraft}
            scenarios={scenarios}
            onUpdateDraft={handleUpdateActiveDraft}
            onOpenPreview={handleOpenPreview}
          />
        )}
      </div>

      {/* Production Environment Preview Modal */}
      {activeDraft && (
        <ProductionPreviewModal
          isOpen={isPreviewOpen}
          title={activeDraft.title}
          content={activeDraft.content}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
    </div>
  );
}
