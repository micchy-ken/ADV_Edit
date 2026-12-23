/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { RecordFormat, RecordStatus } from '../types';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileVideo,
  Loader2,
} from 'lucide-react';

export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = {
  none: '未予約',
  queued: '録画待ち',
  recording: '録画中',
  done: '完了',
  failed: '失敗',
};

export const RECORD_FORMAT_LABELS: Record<RecordFormat, string> = {
  vertical: 'スマホ用',
  horizontal: 'PC用',
};

export function getRecordStatusLabel(status: RecordStatus): string {
  return RECORD_STATUS_LABELS[status] ?? '未予約';
}

export function getRecordFormatLabel(format: RecordFormat): string {
  return RECORD_FORMAT_LABELS[format] ?? 'スマホ用';
}

/**
 * Simple smartphone + REC dot icon for vertical (1080x1920) recording button.
 */
function RecordSmartphoneIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.2" />
      <circle cx="12" cy="10" r="2.6" fill="currentColor" stroke="none" />
      <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
    </svg>
  );
}

/**
 * Simple PC monitor + REC dot icon for horizontal (1920x1080) recording button.
 */
function RecordMonitorIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="13" rx="2" />
      <circle cx="12" cy="9.5" r="2.6" fill="currentColor" stroke="none" />
      <path d="M8 20h8" />
      <path d="M12 16v4" />
    </svg>
  );
}

interface RecordStatusBadgeProps {
  status: RecordStatus;
  format?: RecordFormat;
  compact?: boolean;
  iconOnly?: boolean;
  recordFile?: string | null;
  recordError?: string | null;
}

export function RecordStatusBadge({
  status,
  format = 'vertical',
  compact = false,
  iconOnly = false,
  recordFile = null,
  recordError = null,
}: RecordStatusBadgeProps) {
  const baseLabel = getRecordStatusLabel(status);
  const showFormatInStatus = status === 'queued' || status === 'recording';
  const formatLabel = getRecordFormatLabel(format);
  const displayLabel = showFormatInStatus ? `${baseLabel}（${formatLabel}）` : baseLabel;

  const styleByStatus: Record<RecordStatus, string> = {
    none: 'bg-slate-100 text-slate-500 border-slate-200',
    queued: 'bg-amber-50 text-amber-800 border-amber-200',
    recording: 'bg-sky-50 text-sky-800 border-sky-200',
    done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-red-50 text-red-700 border-red-200',
  };

  const tooltip =
    status === 'done' && recordFile
      ? `${baseLabel}: ${recordFile}`
      : status === 'failed' && recordError
        ? `${baseLabel}: ${recordError}`
        : displayLabel;

  const iconClass = iconOnly ? 'w-3.5 h-3.5 shrink-0' : 'w-3 h-3 shrink-0';

  const statusIcon =
    status === 'queued' ? (
      <Clock className={iconClass} />
    ) : status === 'recording' ? (
      <Loader2 className={`${iconClass} animate-spin`} />
    ) : status === 'done' ? (
      <CheckCircle2 className={iconClass} />
    ) : status === 'failed' ? (
      <AlertCircle className={iconClass} />
    ) : (
      <CircleDashed className={iconClass} />
    );

  if (iconOnly) {
    return (
      <span className="inline-flex flex-col items-center gap-0.5 shrink-0">
        <span
          title={tooltip}
          aria-label={tooltip}
          className={`inline-flex items-center justify-center w-7 h-7 border rounded-lg shrink-0 ${styleByStatus[status]}`}
        >
          {statusIcon}
        </span>
        {showFormatInStatus && (
          <span
            className={`text-[10px] font-semibold leading-none whitespace-nowrap ${
              status === 'recording' ? 'text-sky-700' : 'text-amber-800'
            }`}
          >
            {format === 'horizontal' ? 'PC' : 'スマホ'}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 border font-semibold whitespace-nowrap rounded-md ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      } ${styleByStatus[status]}`}
    >
      {status !== 'none' && statusIcon}
      <span>{displayLabel}</span>
    </span>
  );
}

interface RecordStatusDetailProps {
  status: RecordStatus;
  recordFile: string | null;
  recordError: string | null;
  inline?: boolean;
}

export function RecordStatusDetail({
  status,
  recordFile,
  recordError,
  inline = false,
}: RecordStatusDetailProps) {
  if (status === 'done' && recordFile) {
    return (
      <span
        title={recordFile}
        className={`inline-flex items-center gap-1 text-[11px] font-mono text-emerald-800 min-w-0 ${
          inline ? 'max-w-[240px]' : 'max-w-full'
        }`}
      >
        <FileVideo className="w-3 h-3 shrink-0 text-emerald-600" />
        <span className="truncate">{recordFile}</span>
      </span>
    );
  }

  if (status === 'failed' && recordError) {
    return (
      <span
        title={recordError}
        className={`text-[11px] text-red-700 min-w-0 ${
          inline ? 'truncate max-w-[260px]' : 'break-words line-clamp-2'
        }`}
      >
        {recordError}
      </span>
    );
  }

  return null;
}

interface RecordQueueButtonsProps {
  status: RecordStatus;
  currentFormat: RecordFormat;
  queueingFormat?: RecordFormat | null;
  onQueue: (format: RecordFormat) => void;
  size?: 'sm' | 'md';
  iconOnly?: boolean;
  allowMultiple?: boolean;
}

const FORMAT_OPTIONS: {
  format: RecordFormat;
  actionLabel: string;
  shortName: string;
  resolutionHint: string;
}[] = [
  {
    format: 'vertical',
    actionLabel: 'スマホ用で録画',
    shortName: 'スマホ用',
    resolutionHint: '縦動画 9:16',
  },
  {
    format: 'horizontal',
    actionLabel: 'PC用で録画',
    shortName: 'PC用',
    resolutionHint: '横動画 16:9',
  },
];

export function RecordQueueButtons({
  status,
  currentFormat,
  queueingFormat = null,
  onQueue,
  size = 'sm',
  iconOnly = false,
  allowMultiple = false,
}: RecordQueueButtonsProps) {
  const isQueueing = Boolean(queueingFormat);
  const isLocked = allowMultiple
    ? isQueueing
    : isQueueing || status === 'queued' || status === 'recording';
  const activeFormat: RecordFormat = queueingFormat ?? currentFormat;

  const sizeClass = iconOnly
    ? size === 'md'
      ? 'p-2'
      : 'p-1.5'
    : size === 'md'
      ? 'px-3 py-2 text-xs gap-1.5'
      : 'px-2.5 py-1.5 text-xs gap-1';

  const iconSizeClass = iconOnly && size === 'md' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      {FORMAT_OPTIONS.map((opt) => {
        const isActiveLocked = isLocked && activeFormat === opt.format;

        let buttonLabel = allowMultiple ? `${opt.shortName}を予約` : opt.actionLabel;
        if (isActiveLocked) {
          if (isQueueing) {
            buttonLabel = `予約中...（${opt.shortName}）`;
          } else if (status === 'recording') {
            buttonLabel = `録画中（${opt.shortName}）`;
          } else {
            buttonLabel = `予約済み（${opt.shortName}）`;
          }
        } else if (isLocked) {
          buttonLabel = isQueueing
            ? '予約中...'
            : status === 'recording'
              ? '録画中'
              : '予約済み';
        }

        const colorClass = !isLocked
          ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 cursor-pointer'
          : isActiveLocked
            ? status === 'recording' && !allowMultiple
              ? 'bg-sky-50 text-sky-700 border border-sky-300 cursor-not-allowed'
              : 'bg-amber-50 text-amber-800 border border-amber-300 cursor-not-allowed'
            : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed';

        const activeFormatLabel = getRecordFormatLabel(activeFormat);
        const titleText = !isLocked
          ? allowMultiple
            ? `${opt.shortName}で録画予約を追加（${opt.resolutionHint}・複数予約可）`
            : `${opt.actionLabel}（${opt.resolutionHint}）`
          : isQueueing
            ? `予約中...（${activeFormatLabel}）`
            : status === 'recording'
              ? `録画中（${activeFormatLabel}）`
              : `予約済み（${activeFormatLabel}）`;

        const formatIcon =
          opt.format === 'vertical' ? (
            <RecordSmartphoneIcon className={iconSizeClass} />
          ) : (
            <RecordMonitorIcon className={iconSizeClass} />
          );

        const renderedIcon =
          isActiveLocked && (isQueueing || (!allowMultiple && status === 'recording')) ? (
            <Loader2 className={`${iconSizeClass} animate-spin`} />
          ) : isActiveLocked && !allowMultiple && status === 'queued' && !iconOnly ? (
            <Clock className={iconSizeClass} />
          ) : (
            formatIcon
          );

        return (
          <button
            key={opt.format}
            type="button"
            onClick={() => onQueue(opt.format)}
            disabled={isLocked}
            title={titleText}
            aria-label={titleText}
            className={`inline-flex items-center justify-center font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${sizeClass} ${colorClass}`}
          >
            {renderedIcon}
            {!iconOnly && <span>{buttonLabel}</span>}
          </button>
        );
      })}
    </div>
  );
}
