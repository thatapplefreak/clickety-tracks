import { matchCatalogQuery, normalizeQuery, type MatchCandidate } from './match';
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
    throw new Error(`Pasted list exceeds ${MAX_PASTE_CHARS} characters`);
  }
  const lines = splitPaste(text);
  if (lines.length > MAX_PASTE_LINES) {
    throw new Error(`Pasted list exceeds ${MAX_PASTE_LINES} lines`);
  }
  const matched: PasteMatch[] = [];
  const unmatched: PasteUnmatched[] = [];
  for (const line of lines) {
    const parsed = parsePasteLine(line);
    const setHit = matchSet(parsed.query, maker);
    const productHit = matchCatalogQuery(parsed.query, maker);
    if (
      setHit &&
      (!productHit.matched || setHit.score >= (productHit.score ?? 0) + 0.02)
    ) {
      matched.push({
        line,
        quantity: parsed.quantity,
        query: parsed.query,
        setId: setHit.set.id,
        score: setHit.score,
      });
      continue;
    }
    if (productHit.matched && productHit.typeId) {
      const row: PasteMatch = {
        line,
        quantity: parsed.quantity,
        query: parsed.query,
        typeId: productHit.typeId,
        score: productHit.score,
      };
      if (productHit.productId) row.productId = productHit.productId;
      matched.push(row);
      continue;
    }
    unmatched.push({
      line,
      quantity: parsed.quantity,
      query: parsed.query,
      reason: 'No unique catalog match',
      candidates: productHit.candidates,
    });
  }
  return { matched, unmatched };
}

export function splitPaste(text: string): string[] {
  return text
    .split(/\r?\n/)
    .flatMap((line) => splitCommaList(line))
    .map((line) => line.replace(/^[\s*•-]+/, '').trim())
    .filter((line) => line.length > 0);
}

export function parsePasteLine(line: string): { quantity: number; query: string } {
  const trimmed = line.trim();
  const prefix = trimmed.match(/^(\d+)\s*[x×*]?\s+(.+)$/i);
  if (prefix?.[1] && prefix[2]) {
    return { quantity: clampQuantity(Number(prefix[1])), query: prefix[2].trim() };
  }
  const suffix = trimmed.match(/^(.+?)\s*[x×*]\s*(\d+)$/i);
  if (suffix?.[1] && suffix[2]) {
    return { quantity: clampQuantity(Number(suffix[2])), query: suffix[1].trim() };
  }
  return { quantity: 1, query: trimmed };
}

function splitCommaList(line: string): string[] {
  if (!line.includes(',')) return [line];
  return line.split(',').map((part) => part.trim());
}

function clampQuantity(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 1;
  return Math.min(999, Math.floor(value));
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
      else if (n.includes(q) || q.includes(n)) score = Math.max(score, 0.88);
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
  if (second > 0 && best.score - second < 0.08 && best.score < 0.95) return undefined;
  return best;
}
