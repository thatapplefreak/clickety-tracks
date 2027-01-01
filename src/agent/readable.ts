// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { z } from '../zod';

/** A schema error as one line that names the field. Other errors pass through. */
export function readable(error: unknown): Error {
  // parseWorkspace words schema errors for files; the AI dialog names the field itself.
  if (error instanceof Error && error.cause instanceof z.ZodError) error = error.cause;
  if (!(error instanceof z.ZodError)) {
    return error instanceof Error ? error : new Error('Something went wrong');
  }
  const [issue] = error.issues;
  const path = (issue?.path ?? [])
    .map((part) => (typeof part === 'number' ? `[${part}]` : `.${String(part)}`))
    .join('')
    // A pasted layout is checked as the only one of a workspace.
    .replace(/^\.layouts\[0\]/, '')
    .replace(/^\./, '');
  const more = error.issues.length > 1 ? ` (and ${error.issues.length - 1} more)` : '';
  return new Error(`${path || 'Input'}: ${issue?.message ?? 'invalid'}${more}`, {
    cause: error,
  });
}

// The dialog shows this text directly. Keep the field paths in tool responses.
export function pasteError(error: unknown, workspace: boolean): Error {
  // parseWorkspace wraps a schema error in its plain file message; read the schema error.
  if (error instanceof Error && error.cause instanceof z.ZodError) error = error.cause;
  if (!(error instanceof z.ZodError)) {
    const message = readable(error).message;
    if (message === 'This file names an open layout that it does not contain.') {
      return new Error('The selected layout is missing from this workspace.', {
        cause: error,
      });
    }
    return new Error(message.endsWith('.') ? message : message + '.', { cause: error });
  }

  const issue = error.issues[0];
  const path = issue?.path ?? [];
  // A single layout is wrapped in a temporary workspace for validation.
  const fields = workspace ? path : path.slice(2);
  const labels: Record<string, string> = {
    typeId: 'track type',
    activeLayoutId: 'selected layout',
    id: 'identifier',
    x: 'x position',
    y: 'y position',
    z: 'height',
    widthMm: 'width',
    depthMm: 'depth',
    geometry: 'track shape',
    flipped: 'flip setting',
  };
  const parts: string[] = [];
  for (const field of fields) {
    if (typeof field === 'number') {
      const list = parts.pop() ?? 'items';
      parts.push(`${list.replace(/s$/, '')} ${field + 1}`);
    } else {
      const key = String(field);
      parts.push(labels[key] ?? key.replace(/[A-Z]/g, ' $&').toLowerCase());
    }
  }
  if (issue?.code === 'invalid_type' && issue.expected === 'array') {
    const items = parts.pop() ?? 'items';
    parts.push(`list of ${items}`);
  }
  const name = parts.join('’s ') || 'layout';
  const subject = name.charAt(0).toUpperCase() + name.slice(1);
  let problem = 'is missing or invalid';
  if (issue?.code === 'invalid_type') {
    // A missing field is an invalid type in Zod, with "received undefined".
    if (/received undefined$/.test(issue.message)) problem = 'is missing';
    else if (issue.expected === 'number') problem = 'must be a number';
    else if (issue.expected === 'string') problem = 'must be text';
  } else if (issue?.code === 'too_big' && issue.origin === 'array') {
    return new Error(`Use at most ${issue.maximum} ${parts.at(-1) ?? 'items'}.`, {
      cause: error,
    });
  } else if (issue?.code === 'too_small' && issue.origin === 'number') {
    problem = `must be ${issue.inclusive ? 'at least' : 'greater than'} ${issue.minimum}`;
  }
  return new Error(`${subject} ${problem}.`, { cause: error });
}
