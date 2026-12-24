// Types for the tests that use this file.
export function cut(words: string): string[];
export function typeOf(word: string): Record<string, unknown>;
export function shape(fields: Record<string, string>): Record<string, unknown>;
export const TYPES: Record<string, Record<string, unknown>>;
export const SHARED: Record<string, Record<string, unknown>>;
