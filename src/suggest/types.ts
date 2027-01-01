// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { Collection, Layout, TableSize, WorkspaceDocument } from '../layout/types';

/** Piece counts keyed by catalog type id. */
export type Inventory = Record<string, number>;

export type CollectionInput =
  Collection | Inventory | { typeId: string; quantity: number }[];

export interface GoalWeights {
  /** Closed running loops. */
  loops: number;
  /** Figure-eight circuits that share a crossing. */
  figure8s: number;
  /** Multi-level hills built from ramp pairs. */
  hills: number;
  /** Spurs that end in a buffer stop. */
  destinations: number;
  /** Switches and branch routes. */
  switches: number;
  /** Prefer layouts that consume more of the owned collection. */
  pieceUsage: number;
  /** Prefer fewer pieces and simpler topology. */
  simplicity: number;
}

export interface SuggestConstraints {
  table?: TableSize;
  seed?: number;
  maxResults?: number;
  goals?: Partial<GoalWeights>;
  /** Soft cap so a browser worker can stop generating more variants. */
  timeBudgetMs?: number;
  /** When false, skip official-style templates and only emit generated layouts. */
  includeTemplates?: boolean;
}

export interface ScoreBreakdown {
  loops: number;
  figure8s: number;
  hills: number;
  destinations: number;
  switches: number;
  pieceUsage: number;
  simplicity: number;
  total: number;
}

export interface LayoutFeatures {
  loops: number;
  figure8s: number;
  hills: number;
  destinations: number;
  switches: number;
  pieceCount: number;
  closed: boolean;
}

export interface LayoutSuggestion {
  id: string;
  name: string;
  templateId?: string;
  layout: Layout;
  /** Set only for a layout that copies one pictured by the maker. */
  official?: OfficialCredit;
  /** Full v2 workspace so the editor can import or replace the active layout. */
  workspace: WorkspaceDocument;
  score: number;
  breakdown: ScoreBreakdown;
  used: Inventory;
  features: LayoutFeatures;
}

/** Which boxed set a layout copies, and the page that shows it. */
export interface OfficialCredit {
  setName: string;
  url: string;
  /** Date the page was last read, as YYYY-MM-DD. */
  checked: string;
  /** What is not clear in the source. Only on unconfirmed layouts. */
  unconfirmed?: string;
}

export interface UnlockAdd {
  typeId: string;
  quantity: number;
}

export interface UnlockSuggestion {
  add: UnlockAdd[];
  reason: string;
  scoreGain: number;
  preview: LayoutSuggestion;
}

export interface TableNote {
  code: 'table-too-small';
  message: string;
  needed: TableSize;
  layoutName: string;
}

export interface ClassicSetReport {
  id: string;
  name: string;
  description: string;
  brandLabels: string[];
  missing: { typeId: string; quantity: number }[];
  buildable: boolean;
}

export interface SuggestResult {
  seed: number;
  layouts: LayoutSuggestion[];
  /** Official set layouts that can be built but did not rank high enough for `layouts`. */
  setLayouts: LayoutSuggestion[];
  unlocks: UnlockSuggestion[];
  classicSets: ClassicSetReport[];
  tableNotes: TableNote[];
}

export interface LayoutIssue {
  code:
    | 'inventory'
    | 'gender'
    | 'flex'
    | 'open'
    | 'bounds'
    | 'overlap'
    | 'unsupported'
    | 'empty'
    | 'connection';
  message: string;
}

export const DEFAULT_TABLE: TableSize = { widthMm: 1200, depthMm: 800 };

export const DEFAULT_GOALS: GoalWeights = {
  loops: 1,
  figure8s: 1,
  hills: 1,
  destinations: 1,
  switches: 1,
  pieceUsage: 1,
  simplicity: 0.45,
};
