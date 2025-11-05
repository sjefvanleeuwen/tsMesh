import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'tsMesh',
      fileName: (format) => `tsMesh.${format}.js`
    },
    outDir: 'dist',
    minify: false
  },
  test: {
    globals: true,
    environment: 'node'
  }
})
