import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'raft-gateway',
      fileName: (format) => `raft-gateway.${format}.js`
    },
    outDir: 'dist'
  }
})
