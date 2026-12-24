import { configDefaults, defineConfig } from 'vitest/config';
// tests/services needs real servers, and the tests of the screens need a browser. They have settings and commands of their own: check:services and check:screens.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], exclude: [...configDefaults.exclude, 'tests/services/**', 'tests/screens/**', 'tests/spec/8-r*.test.ts'], testTimeout: 30_000, hookTimeout: 30_000 } });
