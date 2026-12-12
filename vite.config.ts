import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 상대 경로 base: GitHub Pages 하위 경로, itch.io, 정적 호스팅 어디서나 그대로 동작
  base: './',
  build: { outDir: 'dist', sourcemap: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
