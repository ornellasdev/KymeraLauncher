import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import worker from '../worker.js'

const PAGINAS = ['index', 'sobre', 'recursos', 'baixar', 'duvidas']
const publico = new URL('../publico/', import.meta.url)
const ler = (nome) => readFileSync(new URL(nome, publico), 'utf8')
const parte = (html, inicio, fim) => html.slice(html.indexOf(inicio), html.indexOf(fim))
const original = globalThis.fetch

afterEach(() => {
  globalThis.fetch = original
})

test('o topo e o rodapé são iguais em todas as páginas', () => {
  const [primeira, ...outras] = PAGINAS.map((p) => ler(`${p}.html`).replaceAll(' aria-current="page"', ''))
  for (const outra of outras) {
    assert.equal(parte(outra, '<header', '</header>'), parte(primeira, '<header', '</header>'))
    assert.equal(parte(outra, '<footer', '</footer>'), parte(primeira, '<footer', '</footer>'))
  }
})

test('os endereços internos existem, e nada depende de outro site', () => {
  for (const nome of PAGINAS) {
    const html = ler(`${nome}.html`)
    for (const [, atributo, endereco] of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
      if (endereco.startsWith('#')) assert.ok(html.includes(`id="${endereco.slice(1)}"`), `${nome}: ${endereco}`)
      else if (/^\/baixar\/\w+$/.test(endereco)) assert.match(endereco, /\/(windows|linux|arch|android)$/)
      else if (endereco.startsWith('/')) {
        const arquivo = endereco === '/' ? 'index.html' : endereco.slice(1)
        assert.ok([arquivo, `${arquivo}.html`].some((a) => existsSync(new URL(a, publico))), `${nome}: ${endereco}`)
      } else assert.ok(atributo === 'href' && /^(https:\/\/kymera\.ornsoft\.com\.br\/|mailto:kymera@ornsoft\.com\.br$)/.test(endereco), `${nome}: ${endereco}`)
    }
    // A política de segurança das páginas não aceita estilo nem código dentro do HTML.
    assert.doesNotMatch(html, /\sstyle="|\son\w+="|<style|<script(?! src=)/)
  }
})

const comGitHub = (location) => {
  globalThis.fetch = async () => new Response(null, { status: 302, headers: location ? { Location: location } : {} })
}
const pedir = (caminho, opcoes) => worker.fetch(new Request(`https://kymera.ornsoft.com.br${caminho}`, opcoes))

test('cada botão leva ao arquivo da versão mais nova', async () => {
  comGitHub('https://github.com/ornellasdev/KymeraLauncher/releases/tag/v1.2.3')
  const base = 'https://github.com/ornellasdev/KymeraLauncher/releases/download/v1.2.3/'
  for (const [qual, arquivo] of Object.entries({
    windows: 'Kymera-Launcher-Instalador-1.2.3.exe',
    linux: 'Kymera-Launcher-1.2.3.AppImage',
    arch: 'Kymera-Launcher-1.2.3-x86_64.pkg.tar.zst',
    android: 'Kymera-Launcher-1.2.3.apk'
  })) {
    const resposta = await pedir(`/baixar/${qual}`)
    assert.equal(resposta.status, 302)
    assert.equal(resposta.headers.get('Location'), base + arquivo)
  }
  assert.deepEqual(await (await pedir('/baixar/versao')).json(), { versao: '1.2.3' })
})

test('sem resposta do GitHub, o botão abre a página de versões', async () => {
  globalThis.fetch = async () => {
    throw new Error('sem rede')
  }
  const resposta = await pedir('/baixar/windows')
  assert.equal(resposta.headers.get('Location'), 'https://github.com/ornellasdev/KymeraLauncher/releases/latest')
  assert.deepEqual(await (await pedir('/baixar/versao')).json(), { versao: null })
})

test('download desconhecido não existe, e só GET e HEAD são aceitos', async () => {
  assert.equal((await pedir('/baixar/mac')).status, 404)
  assert.equal((await pedir('/baixar/windows', { method: 'POST' })).status, 405)
})
