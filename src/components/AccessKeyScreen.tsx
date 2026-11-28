/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { POSTGREST_BASE_URL } from '../services/draftRepository';
import { AlertCircle, Eye, EyeOff, KeyRound, X } from 'lucide-react';

interface AccessKeyScreenProps {
  mode: 'fullscreen' | 'modal';
  reasonMessage?: string | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitKey: (accessKey: string) => void;
  onCancel?: () => void;
}

export default function AccessKeyScreen({
  mode,
  reasonMessage,
  isSubmitting,
  errorMessage,
  onSubmitKey,
  onCancel,
}: AccessKeyScreenProps) {
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim();
    if (!trimmed || isSubmitting) return;
    onSubmitKey(trimmed);
  };

  const card = (
    <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-3">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            アクセスキーを入力
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            自宅サーバーのドキュメントへ接続するため、アクセスキーを入力してください。キーはこのブラウザのみに保存されます。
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

      <div className="text-xs text-slate-500 font-mono truncate border-t border-b border-slate-100 py-2.5">
        接続先: {POSTGREST_BASE_URL}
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

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="editor-access-key-input"
            className="block text-xs font-semibold text-slate-700"
          >
            アクセスキー
          </label>
          <div className="relative">
            <input
              id="editor-access-key-input"
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              autoComplete="current-password"
              autoFocus
              required
              placeholder="アクセスキーを入力..."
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
          disabled={!inputKey.trim() || isSubmitting}
          className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
        >
          {isSubmitting ? '接続を確認中...' : '接続して開始'}
        </button>
      </form>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="アクセスキー入力"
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
