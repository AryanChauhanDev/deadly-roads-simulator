import type { Plugin } from 'vite';

export function rewriteHavokWasmUrl(code: string): string | null;
export function singleHavokWasmPlugin(): Plugin;
