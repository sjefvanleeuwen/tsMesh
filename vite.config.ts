import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'raft-backend',
      fileName: (format) => `raft-backend.${format}.js`
    },
    outDir: 'dist',
    minify: false
  },
  test: {
    globals: true,
    environment: 'node'
  }
})
