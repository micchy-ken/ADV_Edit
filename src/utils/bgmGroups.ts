/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BgmTrack } from '../types';

export interface BgmFolderGroup {
  folder: string;
  tracks: BgmTrack[];
}

export function formatBgmTrackDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function splitBgmFolderAndLabel(track: Pick<BgmTrack, 'filename' | 'label'>): {
  folder: string;
  name: string;
} {
  const normalized = String(track.filename || '').replace(/\\/g, '/').trim();
  const lastSlash = normalized.lastIndexOf('/');
  const folder = lastSlash > 0 ? normalized.slice(0, lastSlash) : '';
  const baseName = lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
  const fallbackName = baseName.replace(/\.[^.]+$/, '') || baseName;
  const name = track.label && track.label.trim() ? track.label.trim() : fallbackName;
  return { folder, name };
}

export function groupBgmTracks(tracks: BgmTrack[]): {
  rootTracks: BgmTrack[];
  folderGroups: BgmFolderGroup[];
  hasFolders: boolean;
} {
  const rootTracks: BgmTrack[] = [];
  const byFolder = new Map<string, BgmTrack[]>();

  for (const track of tracks) {
    const { folder } = splitBgmFolderAndLabel(track);
    if (!folder) {
      rootTracks.push(track);
    } else {
      const list = byFolder.get(folder) || [];
      list.push(track);
      byFolder.set(folder, list);
    }
  }

  const cmpTrack = (a: BgmTrack, b: BgmTrack) =>
    splitBgmFolderAndLabel(a).name.localeCompare(splitBgmFolderAndLabel(b).name, 'ja', {
      numeric: true,
    });

  rootTracks.sort(cmpTrack);
  const folderGroups: BgmFolderGroup[] = Array.from(byFolder.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'ja', { numeric: true }))
    .map(([folder, list]) => ({
      folder,
      tracks: [...list].sort(cmpTrack),
    }));

  return {
    rootTracks,
    folderGroups,
    hasFolders: folderGroups.length > 0,
  };
}

export function formatBgmTrackDisplayName(
  filename: string,
  trackByFilename?: Map<string, BgmTrack>
): string {
  const track = trackByFilename?.get(filename);
  const { folder, name } = splitBgmFolderAndLabel(
    track || { filename, label: '' }
  );
  return folder ? `${folder} / ${name}` : name;
}
