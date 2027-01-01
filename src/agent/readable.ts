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
