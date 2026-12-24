import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// One self-contained HTML file: open it from disk, no server needed.
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { target: 'es2022', chunkSizeWarningLimit: 3000, assetsInlineLimit: 1e8 } });
