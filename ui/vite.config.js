import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' so the built bundle works when hosted from any sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
  },
})
