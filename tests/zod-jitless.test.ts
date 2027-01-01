import { afterAll, describe, expect, it } from 'vitest';

// Count `new Function` calls (Zod's eval probe) from before Zod loads.
const RealFunction = globalThis.Function;
let evalCalls = 0;
globalThis.Function = new Proxy(RealFunction, {
  construct(target, args: string[]) {
    evalCalls++;
    return Reflect.construct(target, args) as object;
  },
});
afterAll(() => {
  globalThis.Function = RealFunction;
});

describe('zod setup', () => {
  it('runs jitless, so schemas never probe eval (blocked by the site CSP)', async () => {
    const { z } = await import('../src/zod');
    const { workspaceSchemaV2 } = await import('../src/layout/document');
    expect(z.config().jitless).toBe(true);
    workspaceSchemaV2.safeParse({});
    z.object({ a: z.string() }).parse({ a: 'x' });
    expect(evalCalls).toBe(0);
  });
});
