// Minimal ambient types for modules this project uses at runtime but that the pinned @types/node
// version (^20) predates, or that are an optional dependency not always installed.

declare module "node:sqlite" {
  export interface StatementSync {
    run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Record<string, unknown>[];
  }
  export class DatabaseSync {
    constructor(path: string, options?: Record<string, unknown>);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}

// Optional dependency: local embeddings degrade to a deterministic hash-based fallback (see
// lib/localMemory.ts) when this package isn't installed, so it is never a hard requirement.
declare module "@xenova/transformers" {
  export function pipeline(task: string, model: string): Promise<(text: string, opts?: Record<string, unknown>) => Promise<{ data: Float32Array }>>;
}
