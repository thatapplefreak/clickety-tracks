// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as z from 'zod/v4';

// Zod probes for JIT support with `new Function` the first time an object
// schema is built. The site CSP blocks eval, so browsers report that probe as
// a security policy violation. Jitless mode skips the probe. Browser code
// imports Zod from here so this runs before any schema is created.
z.config({ jitless: true });

export { z };
