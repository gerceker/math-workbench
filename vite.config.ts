import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the build works under any folder: https://mathworkbench.scihook.org/ or
  // GitHub Pages' https://<user>.github.io/math-workbench/ (one page; tools are #/… hash routes).
  base: './',
})
