import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './' : 빌드 결과를 어느 경로(아티팩트 포함)에 올려도 상대 경로로 로드되도록
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
