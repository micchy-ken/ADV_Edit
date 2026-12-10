/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { RecordStatus } from '../types';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileVideo,
  Loader2,
  Video,
} from 'lucide-react';

export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = {
  none: '未予約',
  queued: '録画待ち',
  recording: '録画中',
  done: '完了',
  failed: '失敗',
};

export function getRecordStatusLabel(status: RecordStatus): string {
  return RECORD_STATUS_LABELS[status] ?? '未予約';
}

export function getRecordQueueButtonState(
  status: RecordStatus,
  isQueueing = false
): { label: string; disabled: boolean } {
  if (isQueueing) {
    return { label: '予約中...', disabled: true };
  }
  if (status === 'queued') {
    return { label: '予約済み', disabled: true };
  }
  if (status === 'recording') {
    return { label: '録画中', disabled: true };
  }
  return { label: '録画予約', disabled: false };
}

interface RecordStatusBadgeProps {
  status: RecordStatus;
  compact?: boolean;
  iconOnly?: boolean;
  recordFile?: string | null;
  recordError?: string | null;
}

export function RecordStatusBadge({
  status,
  compact = false,
  iconOnly = false,
  recordFile = null,
  recordError = null,
}: RecordStatusBadgeProps) {
  const label = getRecordStatusLabel(status);

  const styleByStatus: Record<RecordStatus, string> = {
    none: 'bg-slate-100 text-slate-500 border-slate-200',
    queued: 'bg-amber-50 text-amber-800 border-amber-200',
    recording: 'bg-sky-50 text-sky-800 border-sky-200',
    done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-red-50 text-red-700 border-red-200',
  };

  const tooltip =
    status === 'done' && recordFile
      ? `${label}: ${recordFile}`
      : status === 'failed' && recordError
        ? `${label}: ${recordError}`
        : label;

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
      <span
        title={tooltip}
        aria-label={tooltip}
        className={`inline-flex items-center justify-center w-7 h-7 border rounded-lg shrink-0 ${styleByStatus[status]}`}
      >
        {statusIcon}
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
      <span>{label}</span>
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

interface RecordQueueButtonProps {
  status: RecordStatus;
  isQueueing?: boolean;
  onClick: () => void;
  size?: 'sm' | 'md';
  iconOnly?: boolean;
}

export function RecordQueueButton({
  status,
  isQueueing = false,
  onClick,
  size = 'sm',
  iconOnly = false,
}: RecordQueueButtonProps) {
  const { label, disabled } = getRecordQueueButtonState(status, isQueueing);

  const sizeClass = iconOnly
    ? size === 'md'
      ? 'p-2'
      : 'p-1.5'
    : size === 'md'
      ? 'px-3 py-2 text-xs gap-1.5'
      : 'px-2.5 py-1.5 text-xs gap-1';

  const colorClass = disabled
    ? status === 'recording'
      ? 'bg-sky-50 text-sky-700 border border-sky-200 cursor-not-allowed'
      : 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
    : 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 cursor-pointer';

  const titleText = disabled
    ? `${label}（現在の録画状態: ${getRecordStatusLabel(status)}）`
    : '録画予約（NASワーカーに送信）';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titleText}
      aria-label={label}
      className={`inline-flex items-center justify-center font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${sizeClass} ${colorClass}`}
    >
      {isQueueing || status === 'recording' ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : status === 'queued' && iconOnly ? (
        <Clock className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Video className="w-3.5 h-3.5 shrink-0" />
      )}
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}
