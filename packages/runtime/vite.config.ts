import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'tsMesh-runtime',
      fileName: (format) => `tsMesh-runtime.${format}.js`
    },
    outDir: 'dist'
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts']
  }
})
