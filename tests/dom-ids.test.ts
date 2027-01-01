// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { isPressable, isTypingTarget } from '../src/editor/dom';
import { newId } from '../src/layout/ids';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('isTypingTarget', () => {
  it.each(['input', 'textarea', 'select'] as const)('returns true for <%s>', (tag) => {
    expect(isTypingTarget(document.createElement(tag))).toBe(true);
  });

  it('returns true for a contenteditable element', () => {
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    expect(isTypingTarget(editable)).toBe(true);

    const nonEditable = document.createElement('div');
    nonEditable.contentEditable = 'false';
    expect(isTypingTarget(nonEditable)).toBe(false);
  });

  it('returns false for a plain div', () => {
    expect(isTypingTarget(document.createElement('div'))).toBe(false);
  });

  it('returns false for null and non-element targets', () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(document)).toBe(false);
    expect(isTypingTarget(window)).toBe(false);
    expect(isTypingTarget(document.createTextNode('text'))).toBe(false);
    expect(isTypingTarget(new EventTarget())).toBe(false);
    expect(
      isTypingTarget(document.createElementNS('http://www.w3.org/2000/svg', 'svg')),
    ).toBe(false);
  });
});

describe('isPressable', () => {
  it.each(['button', 'a', 'summary'] as const)('returns true for <%s>', (tag) => {
    expect(isPressable(document.createElement(tag))).toBe(true);
  });

  it('returns true for a nested element inside a button, link, or summary', () => {
    const button = document.createElement('button');
    const span = document.createElement('span');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    button.append(span, icon);
    expect(isPressable(span)).toBe(true);
    expect(isPressable(icon)).toBe(true);

    const link = document.createElement('a');
    const linkLabel = document.createElement('span');
    link.append(linkLabel);
    expect(isPressable(linkLabel)).toBe(true);

    const summary = document.createElement('summary');
    const summaryLabel = document.createElement('span');
    summary.append(summaryLabel);
    expect(isPressable(summaryLabel)).toBe(true);
  });

  it('returns false for a plain div', () => {
    expect(isPressable(document.createElement('div'))).toBe(false);
  });

  it('returns false for null and non-element targets', () => {
    expect(isPressable(null)).toBe(false);
    expect(isPressable(document)).toBe(false);
    expect(isPressable(window)).toBe(false);
    expect(isPressable(document.createTextNode('label'))).toBe(false);
    expect(isPressable(new EventTarget())).toBe(false);
  });
});

describe('newId', () => {
  it('returns a UUID without a prefix', () => {
    expect(newId()).toMatch(UUID_PATTERN);
    expect(newId('')).toMatch(UUID_PATTERN);
  });

  it('returns prefix_UUID when a prefix is given', () => {
    const id = newId('piece');
    expect(id.startsWith('piece_')).toBe(true);
    expect(id.slice('piece_'.length)).toMatch(UUID_PATTERN);
  });

  it('returns different ids on repeated calls', () => {
    expect(newId()).not.toBe(newId());
    expect(newId('train')).not.toBe(newId('train'));
  });
});
