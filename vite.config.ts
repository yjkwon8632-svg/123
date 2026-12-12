import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 사용자 엑셀 양식(src/templates/*.xlsx, 저장소에는 없음)을 base64 문자열 모듈로 묶음.
 * import('virtual:tpl/results') → { default: base64 | null }  (xlsx 파일은 아티팩트에 따로 올릴 수 없어서)
 */
function excelTemplates(): Plugin {
  const P = 'virtual:tpl/'
  return {
    name: 'excel-templates',
    resolveId: (id) => (id.startsWith(P) ? '\0' + id : null),
    load(id) {
      if (!id.startsWith('\0' + P)) return null
      const f = resolve(__dirname, 'src/templates', id.slice(P.length + 1) + '.xlsx')
      return `export default ${existsSync(f) ? JSON.stringify(readFileSync(f).toString('base64')) : 'null'};`
    },
  }
}

// base './' : 빌드 결과를 어느 경로(아티팩트 포함)에 올려도 상대 경로로 로드되도록
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), excelTemplates()],
})
