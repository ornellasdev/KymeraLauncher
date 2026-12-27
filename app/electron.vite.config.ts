import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// As licenças do que vai dentro do código acompanham o aplicativo.
const build = { license: { fileName: 'licencas.md' } }
const testeAtualizacoes = process.env.KYMERA_TESTE_ATUALIZACOES === '1'
/** A janela do Kymera e as do overlay, que fica por cima do jogo. */
const entradas = (pasta: string, fim: string) => ({ index: resolve(pasta, `index.${fim}`), overlay: resolve(pasta, `overlay.${fim}`) })

export default defineConfig({
  main: {
    build,
    define: { __KYMERA_TESTE_ATUALIZACOES__: JSON.stringify(testeAtualizacoes) }
  },
  preload: { build: { rollupOptions: { input: entradas('src/preload', 'ts') } } },
  renderer: {
    root: resolve('src/renderer'),
    build: { ...build, minify: true, rollupOptions: { input: entradas('src/renderer', 'html') } },
    plugins: [react()]
  }
})
