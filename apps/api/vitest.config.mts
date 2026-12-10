import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// NestJS 12 se distribuye como ESM; SWC conserva los metadatos de decoradores que requiere la inyección de dependencias.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: { globals: true, environment: 'node', include: ['src/**/*.spec.ts'] },
});
