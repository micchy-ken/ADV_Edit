/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CharacterConfig, ItemConfig, ScenarioConfig } from '../types';
import {
  formatCrossAssetToken,
  parseCrossAssetToken,
  parseScriptBlocks,
  resolveCharacterWithSource,
} from './scriptLines';

const SOLID_SCENE_NAMES = new Set(['黒', '白']);
const NO_CAST_TOKENS = new Set(['なし', '無し']);
const NON_DIALOGUE_PREFIXES = new Set(['シーン', '背景', '場面', 'scene', 'http', 'https']);

const TITLE_TAG_RE =
  /^\s*(?:\*\*\*|【|［|\[)\s*(?:タイトル|Title|title|TITLE)\s*(?:\*\*\*|】|］|\])\s*$/;
const BRACKET_LINE_RE =
  /^(\s*(?:\*\*\*|【|［|\[)\s*)([^\*\n【】［］\[\]]+?)(\s*(?:\*\*\*|】|］|\])\s*)$/;
const CAST_LINE_RE = /^(\s*(?:【|\[|［)登場人物(?:】|\]|］)[：:\s]*)(.*)$/;
const SPOTLIGHT_LINE_RE = /^(\s*(?:【|\[|［)\s*スポット\s*(?:】|\]|］)[：:\s]*)(.*)$/;
const SPOTLIGHT_END_RE = /^\s*(?:【|\[|［)\s*スポット終了\s*(?:】|\]|］)\s*$/;
const ITEM_LINE_RE = /^(\s*(?:【|\[|［)\s*アイテム\s*(?:】|\]|］)[：:\s]*)(.*)$/;
const SCENE_BRACKET_RE = /^(\s*(?:【|\[|［)\s*シーン\s*(?:】|\]|］)[：:\s]*)(.*)$/;
const SCENE_COLON_RE = /^(\s*(?:シーン|背景|場面)\s*[：:]\s*)(.*)$/;
const DIALOGUE_LINE_RE = /^([^：:\s]{1,25})(\s*[：:]\s*)(.*)$/;

function findCharInScenario(
  scenario: ScenarioConfig | undefined,
  name: string
): CharacterConfig | null {
  if (!scenario || !name) return null;
  if (scenario.characters[name]) return scenario.characters[name];
  return Object.values(scenario.characters).find((c) => c.displayName === name) ?? null;
}

function findItemInScenario(
  scenario: ScenarioConfig | undefined,
  name: string
): ItemConfig | null {
  if (!scenario?.items || !name) return null;
  if (scenario.items[name]) return scenario.items[name];
  return (
    Object.values(scenario.items).find((it) => it.key === name || it.name === name) ?? null
  );
}

function matchScenarioId(
  baseTag: string,
  scenarios: Record<string, ScenarioConfig>
): string | null {
  const clean = baseTag.trim();
  if (!clean) return null;
  if (scenarios[clean]) return scenarios[clean].id;
  const keys = Object.keys(scenarios).sort((a, b) => b.length - a.length);
  const partial = keys.find((k) => clean.includes(k) || k.includes(clean));
  return partial ? scenarios[partial].id : null;
}

function isEndTag(tag: string): boolean {
  const lower = tag.toLowerCase();
  return (
    lower.startsWith('end') ||
    tag === 'おわり' ||
    tag === '終了' ||
    tag === '終了タグ'
  );
}

function splitSceneWithTelop(rawValue: string): { sceneToken: string; telopSuffix: string } {
  const trimmed = rawValue.trim();
  const match = trimmed.match(/^(.*?)(\s*「[^」]*」\s*)$/);
  if (match) {
    return {
      sceneToken: match[1].trim(),
      telopSuffix: match[2],
    };
  }
  return {
    sceneToken: trimmed,
    telopSuffix: '',
  };
}

export interface DetectedScriptCharacter {
  name: string;
  count: number;
  resolvedChar: CharacterConfig | null;
}

/**
 * Collect every unique character name currently referenced in the script
 * (dialogue speakers, 【登場人物】, 【スポット】) in order of appearance.
 * Explicit guest references to a third-party asset (`（別アセット）名前`) are excluded
 * when they don't belong to `fromAssetId`.
 */
export function extractScriptCharacters(
  content: string,
  scenarios: Record<string, ScenarioConfig>,
  fromAssetId: string
): DetectedScriptCharacter[] {
  const blocks = parseScriptBlocks(content, scenarios, fromAssetId);
  const counts = new Map<string, number>();
  const order: string[] = [];

  const recordName = (rawToken: string) => {
    const trimmed = rawToken.trim();
    if (!trimmed || NO_CAST_TOKENS.has(trimmed)) return;
    const parsed = parseCrossAssetToken(trimmed);
    if (parsed.assetId && parsed.assetId !== fromAssetId) {
      return;
    }
    const bare = parsed.name.trim();
    if (!bare || NO_CAST_TOKENS.has(bare)) return;
    if (!counts.has(bare)) {
      order.push(bare);
      counts.set(bare, 1);
    } else {
      counts.set(bare, (counts.get(bare) || 0) + 1);
    }
  };

  for (const blk of blocks) {
    if (blk.kind === 'cast' && blk.characters) {
      for (const c of blk.characters) {
        recordName(c);
      }
    } else if (blk.kind === 'spotlight' && blk.speaker) {
      for (const c of blk.speaker.split(/[、,，・\s\u3000]+/)) {
        recordName(c);
      }
    } else if (blk.kind === 'dialogue' && blk.speaker) {
      if (NON_DIALOGUE_PREFIXES.has(blk.speaker.toLowerCase())) continue;
      for (const c of blk.speaker.split(/[、,，・]+/)) {
        recordName(c);
      }
    }
  }

  const fromScenario = scenarios[fromAssetId];
  return order.map((name) => ({
    name,
    count: counts.get(name) || 0,
    resolvedChar:
      findCharInScenario(fromScenario, name) ??
      resolveCharacterWithSource(name, fromAssetId, scenarios)?.char ??
      null,
  }));
}

/**
 * Replace mapped character names (and optionally `【fromAssetId】` tags) across the entire script.
 * Safe for simultaneous swaps (e.g. A <-> B) because every token is mapped in a single pass.
 */
export function applyAssetSwitchRemap(params: {
  content: string;
  fromAssetId: string;
  toAssetId: string;
  characterMap: Record<string, string>;
  replaceAssetTags: boolean;
}): { nextContent: string; replacedCharacterCount: number; replacedAssetTagCount: number } {
  const { content, fromAssetId, toAssetId, characterMap, replaceAssetTags } = params;
  const lines = content.split(/\r?\n/);
  let replacedCharacterCount = 0;
  let replacedAssetTagCount = 0;

  const mapToken = (rawToken: string, isDialogueSpeaker: boolean): string => {
    const trimmed = rawToken.trim();
    if (!trimmed || NO_CAST_TOKENS.has(trimmed)) return rawToken;

    const parsed = parseCrossAssetToken(trimmed);
    // Keep explicit guest tags targeting a third asset untouched
    if (parsed.assetId && parsed.assetId !== fromAssetId) {
      return rawToken;
    }

    const mapped = characterMap[parsed.name];
    if (!mapped || !mapped.trim()) {
      return rawToken;
    }

    const targetParsed = parseCrossAssetToken(mapped);
    const nextToken = isDialogueSpeaker ? targetParsed.name : mapped.trim();
    if (nextToken !== trimmed) {
      replacedCharacterCount++;
    }
    return nextToken;
  };

  const replaceDelimited = (
    segment: string,
    splitRegex: RegExp,
    isDialogueSpeaker: boolean
  ): string => {
    const parts = segment.split(splitRegex);
    return parts
      .map((part, idx) => (idx % 2 === 1 ? part : mapToken(part, isDialogueSpeaker)))
      .join('');
  };

  let skipNextNonEmptyLine = false;

  const nextLines = lines.map((line) => {
    const trimmed = line.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!trimmed) return line;

    if (skipNextNonEmptyLine) {
      skipNextNonEmptyLine = false;
      return line;
    }

    if (TITLE_TAG_RE.test(trimmed)) {
      skipNextNonEmptyLine = true;
      return line;
    }

    if (SPOTLIGHT_END_RE.test(trimmed) || ITEM_LINE_RE.test(line)) {
      return line;
    }

    if (SCENE_BRACKET_RE.test(line) || SCENE_COLON_RE.test(line)) {
      return line;
    }

    const castMatch = line.match(CAST_LINE_RE);
    if (castMatch) {
      const nextBody = replaceDelimited(castMatch[2], /([、,，・\s\u3000]+)/g, false);
      return `${castMatch[1]}${nextBody}`;
    }

    const spotMatch = line.match(SPOTLIGHT_LINE_RE);
    if (spotMatch && spotMatch[2].trim()) {
      const nextBody = replaceDelimited(spotMatch[2], /([、,，・\s\u3000]+)/g, false);
      return `${spotMatch[1]}${nextBody}`;
    }

    const bracketMatch = line.match(BRACKET_LINE_RE);
    if (bracketMatch && !trimmed.includes('：') && !trimmed.includes(':')) {
      const tag = bracketMatch[2].trim();
      if (tag === '続く' || tag.includes('続く')) {
        skipNextNonEmptyLine = true;
        return line;
      }
      if (isEndTag(tag)) {
        return line;
      }
      if (replaceAssetTags && fromAssetId && toAssetId && fromAssetId !== toAssetId) {
        const subMatch = tag.match(/^(.*?)(「.*」)$/);
        const baseTag = (subMatch ? subMatch[1] : tag).trim();
        const subTitle = subMatch ? subMatch[2] : '';
        if (baseTag === fromAssetId) {
          replacedAssetTagCount++;
          return `${bracketMatch[1]}${toAssetId}${subTitle}${bracketMatch[3]}`;
        }
      }
      return line;
    }

    const dlgMatch = line.match(DIALOGUE_LINE_RE);
    if (dlgMatch) {
      const speakerRaw = dlgMatch[1];
      if (!NON_DIALOGUE_PREFIXES.has(speakerRaw.toLowerCase())) {
        const nextSpeaker = replaceDelimited(speakerRaw, /([、,，・]+)/g, true);
        return `${nextSpeaker}${dlgMatch[2]}${dlgMatch[3]}`;
      }
    }

    return line;
  });

  return {
    nextContent: nextLines.join('\n'),
    replacedCharacterCount,
    replacedAssetTagCount,
  };
}

export type AssignmentIssueKind = 'character' | 'scene' | 'item' | 'asset';

export interface AssignmentIssue {
  kind: AssignmentIssueKind;
  /** Where the issue occurred */
  source: 'cast' | 'spotlight' | 'dialogue' | 'scene' | 'item' | 'asset';
  /** 0-based line index */
  lineIndex: number;
  /** Full raw line text */
  lineText: string;
  /** Active asset ID in scope at this line */
  contextAssetId: string;
  /** Exact unresolved token as written in the script */
  rawToken: string;
  /** Display name (bare name or raw token) */
  unknownName: string;
  /** Stable key for skipping this unresolved token during the current scan */
  issueKey: string;
}

/**
 * Scan the script from line 1 (index 0) and return the first character, scene, item,
 * or asset tag that is not assigned in the active asset at that point in the script.
 */
export function findNextAssignmentIssue(params: {
  content: string;
  scenarios: Record<string, ScenarioConfig>;
  defaultAssetId: string;
  skippedKeys?: ReadonlySet<string>;
}): AssignmentIssue | null {
  const { content, scenarios, defaultAssetId, skippedKeys } = params;
  const lines = content.split(/\r?\n/);

  let currentAssetId = defaultAssetId;
  const registeredGuestChars = new Set<string>();

  const isSkipped = (key: string) => Boolean(skippedKeys && skippedKeys.has(key));

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!trimmed) continue;

    // 1. 【タイトル】 + next non-empty line
    if (TITLE_TAG_RE.test(trimmed)) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && !BRACKET_LINE_RE.test(lines[j].trim())) {
        i = j;
      }
      continue;
    }

    // 2. 【登場人物】...
    const castMatch = raw.match(CAST_LINE_RE);
    if (castMatch) {
      registeredGuestChars.clear();
      const tokens = castMatch[2]
        .split(/[、,，・\s\u3000]+/g)
        .map((n) => n.trim())
        .filter(Boolean);

      for (const token of tokens) {
        if (NO_CAST_TOKENS.has(token)) continue;
        const parsed = parseCrossAssetToken(token);
        if (parsed.assetId) {
          const guestScenario = scenarios[parsed.assetId];
          const found = findCharInScenario(guestScenario, parsed.name);
          if (found) {
            registeredGuestChars.add(found.key);
            if (found.displayName) registeredGuestChars.add(found.displayName);
            registeredGuestChars.add(parsed.name);
            continue;
          }
        } else {
          const found = findCharInScenario(scenarios[currentAssetId], parsed.name);
          if (found) continue;
        }

        const issueKey = `character::${currentAssetId}::${token}`;
        if (!isSkipped(issueKey)) {
          return {
            kind: 'character',
            source: 'cast',
            lineIndex: i,
            lineText: raw,
            contextAssetId: currentAssetId,
            rawToken: token,
            unknownName: token,
            issueKey,
          };
        }
      }
      continue;
    }

    // 3. 【スポット終了】
    if (SPOTLIGHT_END_RE.test(trimmed)) {
      continue;
    }

    // 4. 【スポット】...
    const spotMatch = raw.match(SPOTLIGHT_LINE_RE);
    if (spotMatch && spotMatch[2].trim()) {
      const tokens = spotMatch[2]
        .split(/[、,，・\s\u3000]+/g)
        .map((n) => n.trim())
        .filter(Boolean);

      for (const token of tokens) {
        const parsed = parseCrossAssetToken(token);
        const valid = parsed.assetId
          ? Boolean(findCharInScenario(scenarios[parsed.assetId], parsed.name))
          : Boolean(findCharInScenario(scenarios[currentAssetId], parsed.name)) ||
            registeredGuestChars.has(parsed.name);
        if (valid) continue;

        const issueKey = `character::${currentAssetId}::${token}`;
        if (!isSkipped(issueKey)) {
          return {
            kind: 'character',
            source: 'spotlight',
            lineIndex: i,
            lineText: raw,
            contextAssetId: currentAssetId,
            rawToken: token,
            unknownName: token,
            issueKey,
          };
        }
      }
      continue;
    }

    // 5. 【アイテム】...
    const itemMatch = raw.match(ITEM_LINE_RE);
    if (itemMatch && itemMatch[2].trim()) {
      const token = itemMatch[2].trim();
      const parsed = parseCrossAssetToken(token);
      const valid = parsed.assetId
        ? Boolean(findItemInScenario(scenarios[parsed.assetId], parsed.name))
        : Boolean(findItemInScenario(scenarios[currentAssetId], parsed.name));
      if (!valid) {
        const issueKey = `item::${currentAssetId}::${token}`;
        if (!isSkipped(issueKey)) {
          return {
            kind: 'item',
            source: 'item',
            lineIndex: i,
            lineText: raw,
            contextAssetId: currentAssetId,
            rawToken: token,
            unknownName: token,
            issueKey,
          };
        }
      }
      continue;
    }

    // 6. 【シーン】... or シーン: ...
    const sceneBracket = raw.match(SCENE_BRACKET_RE);
    const sceneColon = !sceneBracket ? raw.match(SCENE_COLON_RE) : null;
    const sceneRaw = sceneBracket?.[2] ?? sceneColon?.[2];
    if (sceneRaw && sceneRaw.trim()) {
      const { sceneToken } = splitSceneWithTelop(sceneRaw);
      if (sceneToken && !SOLID_SCENE_NAMES.has(sceneToken)) {
        const parsed = parseCrossAssetToken(sceneToken);
        const valid = parsed.assetId
          ? Boolean(scenarios[parsed.assetId]?.scenes?.[parsed.name])
          : Boolean(scenarios[currentAssetId]?.scenes?.[parsed.name]);
        if (!valid) {
          const issueKey = `scene::${currentAssetId}::${sceneToken}`;
          if (!isSkipped(issueKey)) {
            return {
              kind: 'scene',
              source: 'scene',
              lineIndex: i,
              lineText: raw,
              contextAssetId: currentAssetId,
              rawToken: sceneToken,
              unknownName: sceneToken,
              issueKey,
            };
          }
        }
      }
      continue;
    }

    // 7. Bracket tags: 【おわり】, 【続く】, 【アセット名】
    const bracketMatch = raw.match(BRACKET_LINE_RE);
    if (bracketMatch && !trimmed.includes('：') && !trimmed.includes(':')) {
      const tag = bracketMatch[2].trim();
      if (isEndTag(tag)) continue;
      if (tag === '続く' || tag.includes('続く')) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && /^https?:\/\//i.test(lines[j].trim())) {
          i = j;
        }
        continue;
      }

      const baseTag = tag.replace(/「.*」$/, '').trim();
      const matched = matchScenarioId(baseTag, scenarios);
      if (matched) {
        currentAssetId = matched;
        registeredGuestChars.clear();
      } else {
        const issueKey = `asset::${baseTag}`;
        if (!isSkipped(issueKey)) {
          return {
            kind: 'asset',
            source: 'asset',
            lineIndex: i,
            lineText: raw,
            contextAssetId: currentAssetId,
            rawToken: baseTag,
            unknownName: baseTag,
            issueKey,
          };
        }
      }
      continue;
    }

    // 8. Dialogue line: `役名: セリフ`
    const dlgMatch = raw.match(DIALOGUE_LINE_RE);
    if (dlgMatch) {
      const speakerPart = dlgMatch[1].trim();
      if (NON_DIALOGUE_PREFIXES.has(speakerPart.toLowerCase())) continue;

      const speakers = speakerPart
        .split(/[、,，・]+/g)
        .map((s) => s.trim())
        .filter(Boolean);

      for (const sp of speakers) {
        const parsed = parseCrossAssetToken(sp);
        const valid = parsed.assetId
          ? Boolean(findCharInScenario(scenarios[parsed.assetId], parsed.name))
          : Boolean(findCharInScenario(scenarios[currentAssetId], parsed.name)) ||
            registeredGuestChars.has(parsed.name);
        if (valid) continue;

        const issueKey = `character::${currentAssetId}::${sp}`;
        if (!isSkipped(issueKey)) {
          return {
            kind: 'character',
            source: 'dialogue',
            lineIndex: i,
            lineText: raw,
            contextAssetId: currentAssetId,
            rawToken: sp,
            unknownName: sp,
            issueKey,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Replace an unresolved character / scene / item / asset token starting from `issue.lineIndex`
 * through the rest of the script (leaving all lines before `issue.lineIndex` untouched).
 */
export function replaceIssueFromLineOnward(params: {
  content: string;
  issue: AssignmentIssue;
  /** Target asset ID of the replacement (equals issue.contextAssetId for native, another ID for guest) */
  targetAssetId: string;
  /** Target key / name (e.g. character key, scene key, item name, or asset ID) */
  targetName: string;
}): { nextContent: string; replacedCount: number } {
  const { content, issue, targetAssetId, targetName } = params;
  const lines = content.split(/\r?\n/);
  let replacedCount = 0;

  const targetBare = targetName.trim();
  const targetCastOrSceneToken =
    issue.kind === 'scene' && SOLID_SCENE_NAMES.has(targetBare)
      ? targetBare
      : issue.kind === 'asset'
        ? targetBare
        : formatCrossAssetToken(targetAssetId, targetBare, issue.contextAssetId);

  const issueParsed = parseCrossAssetToken(issue.rawToken);
  const matchesTargetToken = (candidate: string): boolean => {
    const clean = candidate.trim();
    if (!clean) return false;
    if (clean === issue.rawToken) return true;
    // Also match bare name when the unresolved token had a broken cross-asset prefix or vice versa
    const candParsed = parseCrossAssetToken(clean);
    if (!issueParsed.assetId && !candParsed.assetId && candParsed.name === issueParsed.name) {
      return true;
    }
    return false;
  };

  let skipNextNonEmptyLine = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!trimmed) continue;

    if (skipNextNonEmptyLine) {
      skipNextNonEmptyLine = false;
      continue;
    }

    if (TITLE_TAG_RE.test(trimmed)) {
      skipNextNonEmptyLine = true;
      continue;
    }

    if (i < issue.lineIndex) {
      const brk = line.match(BRACKET_LINE_RE);
      if (brk && !trimmed.includes('：') && !trimmed.includes(':')) {
        const tag = brk[2].trim();
        if (tag === '続く' || tag.includes('続く')) {
          skipNextNonEmptyLine = true;
        }
      }
      continue;
    }

    if (issue.kind === 'character') {
      const castMatch = line.match(CAST_LINE_RE);
      if (castMatch) {
        const parts = castMatch[2].split(/([、,，・\s\u3000]+)/g);
        let lineChanged = false;
        const nextParts = parts.map((part, idx) => {
          if (idx % 2 === 1) return part;
          if (matchesTargetToken(part)) {
            lineChanged = true;
            replacedCount++;
            return targetCastOrSceneToken;
          }
          return part;
        });
        if (lineChanged) {
          lines[i] = `${castMatch[1]}${nextParts.join('')}`;
        }
        continue;
      }

      const spotMatch = line.match(SPOTLIGHT_LINE_RE);
      if (spotMatch && spotMatch[2].trim()) {
        const parts = spotMatch[2].split(/([、,，・\s\u3000]+)/g);
        let lineChanged = false;
        const nextParts = parts.map((part, idx) => {
          if (idx % 2 === 1) return part;
          if (matchesTargetToken(part)) {
            lineChanged = true;
            replacedCount++;
            return targetCastOrSceneToken;
          }
          return part;
        });
        if (lineChanged) {
          lines[i] = `${spotMatch[1]}${nextParts.join('')}`;
        }
        continue;
      }

      if (
        SPOTLIGHT_END_RE.test(trimmed) ||
        ITEM_LINE_RE.test(line) ||
        SCENE_BRACKET_RE.test(line) ||
        SCENE_COLON_RE.test(line)
      ) {
        continue;
      }

      const brk = line.match(BRACKET_LINE_RE);
      if (brk && !trimmed.includes('：') && !trimmed.includes(':')) {
        const tag = brk[2].trim();
        if (tag === '続く' || tag.includes('続く')) skipNextNonEmptyLine = true;
        continue;
      }

      const dlgMatch = line.match(DIALOGUE_LINE_RE);
      if (dlgMatch && !NON_DIALOGUE_PREFIXES.has(dlgMatch[1].trim().toLowerCase())) {
        const parts = dlgMatch[1].split(/([、,，・]+)/g);
        let lineChanged = false;
        const nextParts = parts.map((part, idx) => {
          if (idx % 2 === 1) return part;
          if (matchesTargetToken(part) || part.trim() === issueParsed.name) {
            lineChanged = true;
            replacedCount++;
            return targetBare;
          }
          return part;
        });
        if (lineChanged) {
          lines[i] = `${nextParts.join('')}${dlgMatch[2]}${dlgMatch[3]}`;
        }
      }
      continue;
    }

    if (issue.kind === 'scene') {
      const sceneBracket = line.match(SCENE_BRACKET_RE);
      const sceneColon = !sceneBracket ? line.match(SCENE_COLON_RE) : null;
      const prefix = sceneBracket?.[1] ?? sceneColon?.[1];
      const rawVal = sceneBracket?.[2] ?? sceneColon?.[2];
      if (prefix && rawVal) {
        const { sceneToken, telopSuffix } = splitSceneWithTelop(rawVal);
        if (matchesTargetToken(sceneToken)) {
          lines[i] = `${prefix}${targetCastOrSceneToken}${telopSuffix}`;
          replacedCount++;
        }
      }
      continue;
    }

    if (issue.kind === 'item') {
      const itemMatch = line.match(ITEM_LINE_RE);
      if (itemMatch && matchesTargetToken(itemMatch[2])) {
        lines[i] = `${itemMatch[1]}${targetCastOrSceneToken}`;
        replacedCount++;
      }
      continue;
    }

    if (issue.kind === 'asset') {
      const brk = line.match(BRACKET_LINE_RE);
      if (brk && !trimmed.includes('：') && !trimmed.includes(':')) {
        const tag = brk[2].trim();
        if (tag === '続く' || tag.includes('続く')) {
          skipNextNonEmptyLine = true;
          continue;
        }
        if (isEndTag(tag)) continue;
        const subMatch = tag.match(/^(.*?)(「.*」)$/);
        const baseTag = (subMatch ? subMatch[1] : tag).trim();
        const subTitle = subMatch ? subMatch[2] : '';
        if (baseTag === issue.rawToken) {
          lines[i] = `${brk[1]}${targetBare}${subTitle}${brk[3]}`;
          replacedCount++;
        }
      }
    }
  }

  return {
    nextContent: lines.join('\n'),
    replacedCount,
  };
}
