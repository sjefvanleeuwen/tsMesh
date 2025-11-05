import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'tsMesh-transports',
      fileName: (format) => `tsMesh-transports.${format}.js`
    },
    outDir: 'dist'
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts']
  }
})
