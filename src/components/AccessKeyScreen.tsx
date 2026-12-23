/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { POSTGREST_BASE_URL } from '../services/draftRepository';
import {
  PLAYER_TARGET_LIST,
  PlayerTargetId,
} from '../services/githubScenarioSync';
import { AlertCircle, Check, Eye, EyeOff, Globe, KeyRound, X } from 'lucide-react';

interface AccessKeyScreenProps {
  mode: 'fullscreen' | 'modal';
  playerTargetId: PlayerTargetId;
  reasonMessage?: string | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitKey: (accessKey: string, playerTargetId: PlayerTargetId) => void;
  onCancel?: () => void;
}

export default function AccessKeyScreen({
  mode,
  playerTargetId,
  reasonMessage,
  isSubmitting,
  errorMessage,
  onSubmitKey,
  onCancel,
}: AccessKeyScreenProps) {
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<PlayerTargetId>(playerTargetId);

  useEffect(() => {
    setSelectedTargetId(playerTargetId);
  }, [playerTargetId]);

  const isKeyOptional = mode === 'modal' && Boolean(onCancel) && !reasonMessage;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim();
    if (isSubmitting) return;
    if (!isKeyOptional && !trimmed) return;
    onSubmitKey(trimmed, selectedTargetId);
  };

  const submitLabel = isSubmitting
    ? '接続を確認中...'
    : isKeyOptional
      ? inputKey.trim()
        ? '接続を確認して保存'
        : '設定を保存'
      : '接続して開始';

  const card = (
    <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-3">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {isKeyOptional ? '接続・アクセスキー設定' : 'アクセスキーを入力'}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {isKeyOptional
              ? 'プレイヤーの連携先と自宅サーバーのアクセスキーを設定します。設定はこのブラウザのみに保存されます。'
              : '自宅サーバーのドキュメントへ接続するため、アクセスキーとプレイヤー連携先を設定してください。設定はこのブラウザのみに保存されます。'}
          </p>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="閉じる"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="text-xs text-slate-500 font-mono border-t border-b border-slate-100 py-2.5 space-y-1">
        <div className="truncate">保存先サーバー: {POSTGREST_BASE_URL}</div>
        <div className="truncate">
          バージョン: v{__APP_VERSION__} ({__APP_COMMIT__}) · {__APP_BUILD_TIME__}
        </div>
      </div>

      {(reasonMessage || errorMessage) && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorMessage || reasonMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Player Integration Target Switcher */}
        <fieldset className="space-y-2">
          <legend className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>プレイヤー連携先（プレビュー・アセット同期）</span>
          </legend>
          <div className="space-y-2">
            {PLAYER_TARGET_LIST.map((target) => {
              const isSelected = selectedTargetId === target.id;
              return (
                <label
                  key={target.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50/60'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <input
                    type="radio"
                    name="player-target"
                    value={target.id}
                    checked={isSelected}
                    onChange={() => setSelectedTargetId(target.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 leading-tight">
                      {target.label}
                    </span>
                    <span className="block text-xs font-mono text-slate-500 truncate mt-0.5">
                      {target.playerUrl}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Access Key Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="editor-access-key-input"
            className="block text-xs font-semibold text-slate-700"
          >
            {isKeyOptional ? 'アクセスキー（変更する場合のみ入力）' : 'アクセスキー'}
          </label>
          <div className="relative">
            <input
              id="editor-access-key-input"
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              autoComplete="current-password"
              autoFocus={!isKeyOptional}
              required={!isKeyOptional}
              placeholder={
                isKeyOptional
                  ? '空欄のままなら現在のキーを維持...'
                  : 'アクセスキーを入力...'
              }
              className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? 'キーを隠す' : 'キーを表示'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={(!isKeyOptional && !inputKey.trim()) || isSubmitting}
          className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
        >
          {submitLabel}
        </button>
      </form>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={isKeyOptional ? '接続・アクセスキー設定' : 'アクセスキー入力'}
      >
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="mb-6 text-center">
        <span className="text-lg font-bold tracking-tight text-slate-900">
          ADV シナリオエディター
        </span>
      </div>
      {card}
    </div>
  );
}
