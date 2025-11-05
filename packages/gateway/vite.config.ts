import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: './src/index.ts',
      name: 'tsMesh-gateway',
      fileName: (format) => `tsMesh-gateway.${format}.js`
    },
    outDir: 'dist'
  }
})
