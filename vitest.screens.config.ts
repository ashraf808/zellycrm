// The tests that need a browser. They start the whole product once, with npm start.
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/spec/8-r*.test.ts', 'tests/screens/**/*.test.ts'], globalSetup: ['tests/screens/start.ts'], testTimeout: 45_000, hookTimeout: 90_000, maxWorkers: 3 } });
