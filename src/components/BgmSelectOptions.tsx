/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { BgmTrack } from '../types';
import {
  formatBgmTrackDuration,
  groupBgmTracks,
  splitBgmFolderAndLabel,
} from '../utils/bgmGroups';

interface BgmSelectOptionsProps {
  tracks: BgmTrack[];
  emptyLabel: string;
  selectedFilename?: string;
}

export default function BgmSelectOptions({
  tracks,
  emptyLabel,
  selectedFilename,
}: BgmSelectOptionsProps) {
  const { rootTracks, folderGroups, hasFolders } = useMemo(
    () => groupBgmTracks(tracks),
    [tracks]
  );

  const hasSelectedInList = useMemo(
    () => !selectedFilename || tracks.some((t) => t.filename === selectedFilename),
    [tracks, selectedFilename]
  );

  const renderTrackOption = (track: BgmTrack) => {
    const { name } = splitBgmFolderAndLabel(track);
    const dur = formatBgmTrackDuration(track.durationSec);
    return (
      <option key={track.filename} value={track.filename}>
        {name}
        {dur ? ` (${dur})` : ''}
      </option>
    );
  };

  return (
    <>
      <option value="">{emptyLabel}</option>
      {!hasFolders ? (
        rootTracks.map(renderTrackOption)
      ) : (
        <>
          {rootTracks.length > 0 && (
            <optgroup label="ルート（直下）">{rootTracks.map(renderTrackOption)}</optgroup>
          )}
          {folderGroups.map((group) => (
            <optgroup key={group.folder} label={group.folder}>
              {group.tracks.map(renderTrackOption)}
            </optgroup>
          ))}
        </>
      )}
      {selectedFilename && !hasSelectedInList && (
        <option value={selectedFilename}>{selectedFilename}（未同期）</option>
      )}
    </>
  );
}
