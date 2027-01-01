// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  matchCatalogQuery,
  normalizeQuery,
  type MatchCandidate,
  type MatchResult,
} from './match';
import { listCatalogSets } from './products';
import type { CatalogSet } from './types';

export interface PasteMatch {
  line: string;
  quantity: number;
  query: string;
  typeId?: string;
  productId?: string;
  setId?: string;
  score: number;
}

export interface PasteUnmatched {
  line: string;
  quantity: number;
  query: string;
  reason: string;
  candidates: MatchCandidate[];
}

export interface PasteImportResult {
  matched: PasteMatch[];
  unmatched: PasteUnmatched[];
}

const MAX_PASTE_CHARS = 20_000;
const MAX_PASTE_LINES = 200;

/**
 * Turn a pasted inventory list into matched catalog rows.
 *
 * Accepts lines such as `4x large curve`, `2 brio switch`, `BRIO 33342 x8`,
 * and comma-separated lists. Unmatched lines are returned with candidates.
 */
export function parseCollectionPaste(text: string, maker?: string): PasteImportResult {
  if (text.length > MAX_PASTE_CHARS) {
    throw new Error(
      `That pasted list is too long: it can be up to ${MAX_PASTE_CHARS.toLocaleString('en-US')} characters.`,
    );
  }
  const lines = splitPaste(text);
  if (lines.length > MAX_PASTE_LINES) {
    throw new Error(
      `That pasted list has too many lines: it can have up to ${MAX_PASTE_LINES.toLocaleString('en-US')} lines.`,
    );
  }
  const matched: PasteMatch[] = [];
  const unmatched: PasteUnmatched[] = [];
  for (const line of lines) {
    const row = resolvePasteLine(line, maker);
    const base = { line, quantity: row.quantity, query: row.query };
    if (row.set) {
      matched.push({ ...base, setId: row.set.id, score: row.score });
    } else if (row.match.matched && row.match.typeId) {
      matched.push({
        ...base,
        typeId: row.match.typeId,
        score: row.score,
        ...(row.match.productId ? { productId: row.match.productId } : {}),
      });
    } else {
      unmatched.push({
        ...base,
        reason: 'No unique catalog match',
        candidates: row.match.candidates,
      });
    }
  }
  return { matched, unmatched };
}

/** One entry per line or comma-separated part. Lines starting with # are notes. */
export function splitPaste(text: string): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .flatMap((line) => line.split(','))
    .map((line) => line.replace(/^[\s*•-]+/, '').trim())
    .filter((line) => line.length > 0);
}

export interface ResolvedPasteLine {
  line: string;
  quantity: number;
  query: string;
  /** Set when the line names a boxed set, which takes priority over `match`. */
  set?: CatalogSet;
  match: MatchResult;
  score: number;
}

/** Split one line into a quantity and the catalog entry it names. */
export function resolvePasteLine(line: string, maker?: string): ResolvedPasteLine {
  const times =
    line.match(/^(?<count>\d{1,3})\s*[x×*]\s+(?<query>.+)$/i) ??
    line.match(/^(?<query>.+?)(?:\s+x|(?<=\d)x|\s*[×*])\s*(?<count>\d{1,3})$/i);
  if (times?.groups) {
    return lookUp(line, Number(times.groups.count), times.groups.query!.trim(), maker);
  }
  const whole = lookUp(line, 1, line, maker);
  const leading = line.match(/^(\d{1,3})\s+(.+)$/);
  if (!leading) return whole;
  const counted = lookUp(line, Number(leading[1]), leading[2]!.trim(), maker);
  if (!isHit(whole)) return counted;
  // The number belongs to the name ("8 inch straight") only when keeping it gives
  // the closer match; "3 BRIO 33341" scores the same either way and means three.
  if (whole.score > counted.score) return whole;
  if (isHit(counted)) return counted;
  return { ...whole, quantity: counted.quantity, query: counted.query };
}

function isHit(row: ResolvedPasteLine): boolean {
  return row.set !== undefined || row.match.matched;
}

function lookUp(
  line: string,
  quantity: number,
  query: string,
  maker?: string,
): ResolvedPasteLine {
  const match = matchCatalogQuery(query, maker);
  const hit = matchSet(query, maker);
  if (hit && (!match.matched || hit.score >= match.score + 0.02)) {
    return { line, quantity, query, set: hit.set, match, score: hit.score };
  }
  return { line, quantity, query, match, score: match.score };
}

/**
 * True when one name appears whole inside the other. A lone ordinary word such as
 * "curve" or "bridge" is not enough to mean a whole boxed set.
 */
function namesSet(query: string, field: string): boolean {
  const [short, long] = query.length <= field.length ? [query, field] : [field, query];
  if (!` ${long} `.includes(` ${short} `)) return false;
  return short.includes(' ') || /\d{4}/.test(short);
}

function matchSet(
  query: string,
  maker?: string,
): { set: CatalogSet; score: number } | undefined {
  const makerNorm = maker ? normalizeQuery(maker) : '';
  let best: { set: CatalogSet; score: number } | undefined;
  let second = 0;
  for (const set of listCatalogSets()) {
    if (makerNorm && !normalizeQuery(set.maker).includes(makerNorm)) continue;
    const fields = [
      set.id,
      set.name,
      set.itemNumber,
      `${set.maker} ${set.name}`,
      `${set.maker} ${set.itemNumber}`,
      ...(set.aliases ?? []),
    ];
    const q = normalizeQuery(query);
    let score = 0;
    for (const field of fields) {
      const n = normalizeQuery(field);
      if (!n) continue;
      if (n === q) score = Math.max(score, 1);
      else if (namesSet(q, n)) score = Math.max(score, 0.88);
    }
    if (score <= 0) continue;
    if (!best || score > best.score) {
      second = best?.score ?? 0;
      best = { set, score };
    } else if (score > second) {
      second = score;
    }
  }
  if (!best || best.score < 0.86) return undefined;
  // Two makers can sell a set under one name, so an exact tie names neither.
  if (second === best.score) return undefined;
  if (second > 0 && best.score - second < 0.08 && best.score < 0.95) return undefined;
  return best;
}
