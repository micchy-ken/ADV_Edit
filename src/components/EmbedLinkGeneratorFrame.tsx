/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerTargetConfig } from '../services/githubScenarioSync';
import { ExternalLink, Loader2 } from 'lucide-react';

export interface EmbedLinkGeneratorPayload {
  appBaseUrl: string;
  articleUrl: string;
  normalizedArticleUrl: string;
  richCardUrl: string;
  standardUrl: string;
  noteShortUrl: string;
  noteId: string | null;
  wasConvertedFromNoteDraft: boolean;
  cinemaMode: boolean;
}

interface EmbedLinkGeneratorFrameProps {
  playerTarget: PlayerTargetConfig;
  compact?: boolean;
  initialArticleUrl?: string;
  initialCinemaMode?: boolean;
  onLinksChange?: (payload: EmbedLinkGeneratorPayload) => void;
  onPlayingChange?: (isPlaying: boolean) => void;
  className?: string;
}

async function copyTextFallback(text: string): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }
}

export default function EmbedLinkGeneratorFrame({
  playerTarget,
  compact = false,
  initialArticleUrl,
  initialCinemaMode,
  onLinksChange,
  onPlayingChange,
  className = '',
}: EmbedLinkGeneratorFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [frameHeight, setFrameHeight] = useState<number>(compact ? 290 : 420);
  const [isPlaying, setIsPlaying] = useState(false);

  const onLinksChangeRef = useRef(onLinksChange);
  onLinksChangeRef.current = onLinksChange;
  const onPlayingChangeRef = useRef(onPlayingChange);
  onPlayingChangeRef.current = onPlayingChange;

  const initialArticleUrlRef = useRef(initialArticleUrl);
  initialArticleUrlRef.current = initialArticleUrl;
  const initialCinemaModeRef = useRef(initialCinemaMode);
  initialCinemaModeRef.current = initialCinemaMode;
  const lastAppliedInitialUrlRef = useRef<string | undefined>(undefined);
  const hasAppliedReadyInitRef = useRef(false);

  const baseUrl = playerTarget.playerUrl.endsWith('/')
    ? playerTarget.playerUrl
    : `${playerTarget.playerUrl}/`;
  const iframeSrc = `${baseUrl}?embed=link-generator${compact ? '&compact=1' : ''}`;

  const pushInputToIframe = useCallback(
    (articleUrl?: string, cinemaMode?: boolean) => {
      const targetWindow = iframeRef.current?.contentWindow;
      if (!targetWindow) return;
      if (articleUrl === undefined && cinemaMode === undefined) return;
      targetWindow.postMessage(
        {
          action: 'visunov:set-link-input',
          ...(articleUrl !== undefined ? { articleUrl } : {}),
          ...(cinemaMode !== undefined ? { cinemaMode } : {}),
        },
        playerTarget.playerOrigin
      );
    },
    [playerTarget.playerOrigin]
  );

  // Reset ready/timeout state when playerTarget or compact mode changes
  useEffect(() => {
    setIsReady(false);
    setIsTimedOut(false);
    setIsPlaying(false);
    lastAppliedInitialUrlRef.current = undefined;
    hasAppliedReadyInitRef.current = false;
    const timer = window.setTimeout(() => {
      setIsTimedOut(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [iframeSrc]);

  // Listen to postMessage events from the embedded Adv_Player link generator
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== playerTarget.playerOrigin) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'visunov:link-generator-ready') {
        setIsReady(true);
        setIsTimedOut(false);
        if (!hasAppliedReadyInitRef.current) {
          hasAppliedReadyInitRef.current = true;
          const initUrl = initialArticleUrlRef.current;
          const initCinema = initialCinemaModeRef.current;
          lastAppliedInitialUrlRef.current = initUrl;
          if ((initUrl && initUrl.trim().length > 0) || initCinema !== undefined) {
            pushInputToIframe(initUrl || undefined, initCinema);
          }
        }
        return;
      }

      if (data.type === 'visunov:link-generator-change') {
        onLinksChangeRef.current?.({
          appBaseUrl: typeof data.appBaseUrl === 'string' ? data.appBaseUrl : baseUrl,
          articleUrl: typeof data.articleUrl === 'string' ? data.articleUrl : '',
          normalizedArticleUrl:
            typeof data.normalizedArticleUrl === 'string' ? data.normalizedArticleUrl : '',
          richCardUrl: typeof data.richCardUrl === 'string' ? data.richCardUrl : '',
          standardUrl: typeof data.standardUrl === 'string' ? data.standardUrl : '',
          noteShortUrl: typeof data.noteShortUrl === 'string' ? data.noteShortUrl : '',
          noteId: typeof data.noteId === 'string' ? data.noteId : null,
          wasConvertedFromNoteDraft: Boolean(data.wasConvertedFromNoteDraft),
          cinemaMode: Boolean(data.cinemaMode),
        });
        return;
      }

      if (data.type === 'visunov:link-generator-resize') {
        const nextH = Number(data.height);
        if (Number.isFinite(nextH) && nextH >= 120) {
          setFrameHeight(Math.min(1200, Math.ceil(nextH) + (compact ? 6 : 16)));
        }
        return;
      }

      if (data.type === 'visunov:link-generator-copy') {
        if (typeof data.text === 'string' && data.text) {
          void copyTextFallback(data.text);
        }
        return;
      }

      if (data.type === 'visunov:link-generator-playing') {
        const playing = Boolean(data.isPlaying);
        setIsPlaying(playing);
        onPlayingChangeRef.current?.(playing);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [playerTarget.playerOrigin, baseUrl, compact, pushInputToIframe]);

  // Propagate external changes to initialArticleUrl (e.g. switching draft) once ready
  useEffect(() => {
    if (!isReady) return;
    if (initialArticleUrl !== lastAppliedInitialUrlRef.current) {
      lastAppliedInitialUrlRef.current = initialArticleUrl;
      pushInputToIframe(initialArticleUrl ?? '', undefined);
    }
  }, [isReady, initialArticleUrl, pushInputToIframe]);

  return (
    <div className={`relative w-full ${className}`}>
      {!isReady && (
        <div className="flex flex-col items-center justify-center gap-2 py-8 px-4 text-center bg-slate-50 border border-slate-200 rounded-xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
            <span>{playerTarget.label} の再生リンク生成を読み込み中...</span>
          </div>
          {isTimedOut && (
            <div className="space-y-1.5 text-[11px] text-amber-800 max-w-md">
              <p>
                埋め込み応答がまだ返っていません（対象プレイヤーのデプロイ反映待ち、または未対応バージョンの可能性があります）。
              </p>
              <a
                href={baseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <span>プレイヤーを新しいタブで開く</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      )}

      <iframe
        ref={iframeRef}
        key={iframeSrc}
        src={iframeSrc}
        title={`${playerTarget.label} 再生リンク生成`}
        allow="clipboard-write; autoplay"
        className={`w-full border-0 transition-[height] duration-150 ${
          isReady ? 'block' : 'hidden'
        }`}
        style={{
          height: isPlaying ? '78vh' : `${frameHeight}px`,
          minHeight: isPlaying ? '480px' : compact ? '220px' : '320px',
        }}
      />
    </div>
  );
}
