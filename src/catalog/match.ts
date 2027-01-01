// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { listPieceTypes } from './catalog';
import { listCatalogProducts } from './products';
import type { CatalogProduct, PieceType } from './types';

export interface MatchCandidate {
  productId?: string;
  typeId: string;
  maker?: string;
  name: string;
  itemNumber?: string;
  score: number;
}

export interface MatchResult {
  query: string;
  matched: boolean;
  productId?: string;
  typeId?: string;
  score: number;
  candidates: MatchCandidate[];
}

const STOP = new Set([
  'the',
  'a',
  'an',
  'and',
  'of',
  'track',
  'tracks',
  'piece',
  'pieces',
  'pack',
  'wooden',
  'railway',
  'train',
]);

export function normalizeQuery(value: string): string {
  return value
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/(\d+)\s+(\d+)\s*\/\s*(\d+)/g, (_, whole, num, den) => {
      const frac = Number(num) / Number(den);
      return String(Number(whole) + frac);
    })
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, num, den) => String(Number(num) / Number(den)))
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

function tokens(value: string): string[] {
  return normalizeQuery(value)
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOP.has(token));
}

function jaccard(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const left = new Set(a);
  const right = new Set(b);
  let inter = 0;
  for (const token of left) {
    if (right.has(token)) inter += 1;
  }
  return inter / new Set([...left, ...right]).size;
}

function scoreText(query: string, fields: string[]): number {
  const q = normalizeQuery(query);
  if (!q) return 0;
  let best = 0;
  const qTokens = tokens(query);
  for (const field of fields) {
    const n = normalizeQuery(field);
    if (!n) continue;
    if (n === q) {
      best = Math.max(best, 1);
      continue;
    }
    if (n.length >= 4 && qTokens.includes(n) && /\d/.test(n)) {
      best = Math.max(best, 0.98);
      continue;
    }
    if (n.length >= 8 && (n.includes(q) || q.includes(n))) {
      best = Math.max(best, 0.86);
      continue;
    }
    best = Math.max(best, jaccard(qTokens, tokens(field)));
  }
  return best;
}

function productFields(product: CatalogProduct): string[] {
  return [
    product.id,
    product.name,
    product.itemNumber,
    `${product.maker} ${product.name}`,
    `${product.maker} ${product.itemNumber}`,
    product.wikiUrl ?? '',
    ...(product.aliases ?? []),
  ];
}

function typeFields(piece: PieceType): string[] {
  return [piece.id, piece.name, piece.shortName, piece.aka ?? '', piece.category];
}

export function matchCatalogQuery(query: string, maker?: string): MatchResult {
  const products = listCatalogProducts();
  const types = listPieceTypes();
  const makerNorm = maker ? normalizeQuery(maker) : '';
  const candidates: MatchCandidate[] = [];

  for (const product of products) {
    if (makerNorm && !normalizeQuery(product.maker).includes(makerNorm)) continue;
    let score = scoreText(query, productFields(product));
    if (makerNorm && normalizeQuery(product.maker).includes(makerNorm)) {
      score = Math.min(1, score + 0.04);
    } else if (
      !makerNorm &&
      normalizeQuery(query).includes(normalizeQuery(product.maker))
    ) {
      score = Math.min(1, score + 0.03);
    }
    if (score <= 0) continue;
    candidates.push({
      productId: product.id,
      typeId: product.typeId,
      maker: product.maker,
      name: product.name,
      itemNumber: product.itemNumber,
      score,
    });
  }

  for (const piece of types) {
    const score = scoreText(query, typeFields(piece));
    if (score <= 0) continue;
    candidates.push({
      typeId: piece.id,
      name: piece.name,
      score: score * 0.92,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, 5);
  const best = top[0];
  const second = top[1];
  const uniqueEnough =
    best !== undefined &&
    best.score >= 0.72 &&
    (second === undefined || best.score - second.score >= 0.08 || best.score >= 0.95);

  const result: MatchResult = {
    query,
    matched: Boolean(uniqueEnough && best),
    score: best?.score ?? 0,
    candidates: top,
  };
  if (uniqueEnough && best) {
    result.typeId = best.typeId;
    if (best.productId) result.productId = best.productId;
  }
  return result;
}
