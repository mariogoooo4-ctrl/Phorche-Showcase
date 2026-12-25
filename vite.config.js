import { defineConfig } from 'vite';
export default defineConfig({ base: './', // The default CSS minifier folds font-stretch into an invalid `font` shorthand, which drops the typeface.
  build: { cssMinify: false, chunkSizeWarningLimit: 1200 } });
