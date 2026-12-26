import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
const api = 'http://127.0.0.1:8787'
export default defineConfig({ plugins: [react(), tailwind()], build: { outDir: 'dist', emptyOutDir: true }, server: { proxy: { '/api': api, '/ws': { target: api, ws: true } } } })
