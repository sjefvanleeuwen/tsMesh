import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'raft-transports',
      fileName: (format) => `raft-transports.${format}.js`
    },
    outDir: 'dist'
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts']
  }
})
