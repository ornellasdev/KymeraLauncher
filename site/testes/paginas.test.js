import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const PAGINAS = ['index', 'sobre', 'recursos', 'baixar', 'duvidas']
const publico = new URL('../publico/', import.meta.url)
const ler = (nome) => readFileSync(new URL(nome, publico), 'utf8')
const parte = (html, inicio, fim) => html.slice(html.indexOf(inicio), html.indexOf(fim))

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
      else if (endereco.startsWith('/')) {
        const arquivo = endereco === '/' ? 'index.html' : endereco.slice(1)
        assert.ok([arquivo, `${arquivo}.html`].some((a) => existsSync(new URL(a, publico))), `${nome}: ${endereco}`)
      } else assert.ok(atributo === 'href' && /^(https:\/\/kymera\.ornsoft\.com\.br\/|mailto:kymera@ornsoft\.com\.br$)/.test(endereco), `${nome}: ${endereco}`)
    }
    // A política de segurança das páginas não aceita estilo nem código dentro do HTML.
    assert.doesNotMatch(html, /\sstyle="|\son\w+="|<style|<script(?! src=)/)
  }
})
