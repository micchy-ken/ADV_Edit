/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  getPlayerTargetConfig,
  PLAYER_TARGET_LIST,
  PlayerTargetConfig,
  PlayerTargetId,
} from '../services/githubScenarioSync';
import EmbedLinkGeneratorFrame from './EmbedLinkGeneratorFrame';
import { ExternalLink, Link2, X } from 'lucide-react';

interface ShareLinkModalProps {
  isOpen: boolean;
  playerTarget: PlayerTargetConfig;
  initialArticleUrl?: string;
  onClose: () => void;
}

export default function ShareLinkModal({
  isOpen,
  playerTarget,
  initialArticleUrl,
  onClose,
}: ShareLinkModalProps) {
  const [selectedTargetId, setSelectedTargetId] = useState<PlayerTargetId>(playerTarget.id);
  const [isPlaying, setIsPlaying] = useState(false);

  // Sync default selected target whenever modal opens or global target changes
  useEffect(() => {
    if (isOpen) {
      setSelectedTargetId(playerTarget.id);
      setIsPlaying(false);
    }
  }, [isOpen, playerTarget.id]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeTarget = getPlayerTargetConfig(selectedTargetId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="ビジュノベ再生リンク生成"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col transition-all ${
          isPlaying ? 'max-w-5xl max-h-[92vh]' : 'max-w-3xl max-h-[90vh]'
        }`}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                ビジュノベ再生リンク生成
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                プレイヤー本体と連動（テスト読込・note下書きURL変換対応）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="リンク生成対象のプレイヤー"
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value as PlayerTargetId)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:border-teal-700 cursor-pointer"
            >
              {PLAYER_TARGET_LIST.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <a
              href={activeTarget.playerUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="プレイヤーを新しいタブで開く"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">別タブ</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Embedded Adv_Player Link Generator */}
        <div className="flex-1 overflow-y-auto bg-zinc-50">
          <EmbedLinkGeneratorFrame
            playerTarget={activeTarget}
            initialArticleUrl={initialArticleUrl}
            onPlayingChange={setIsPlaying}
          />
        </div>
      </div>
    </div>
  );
}
