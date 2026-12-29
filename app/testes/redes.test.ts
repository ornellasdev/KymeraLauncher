import { expect, it } from 'vitest'
import { enderecoDaRede, lerRedes, lerUsuario } from '../src/compartilhado/redes'

it('acha o nome de usuário no que a pessoa escreveu ou colou', () => {
  expect(lerUsuario('twitch', ' ana_luz ')).toBe('ana_luz')
  expect(lerUsuario('x', '@ana')).toBe('ana')
  expect(lerUsuario('x', 'https://twitter.com/ana?s=20')).toBe('ana')
  expect(lerUsuario('instagram', 'instagram.com/ana.luz/')).toBe('ana.luz')
  expect(lerUsuario('tiktok', 'https://www.tiktok.com/@ana.luz')).toBe('ana.luz')
  expect(lerUsuario('youtube', 'https://youtube.com/@mar%C3%A9.alta')).toBe('maré.alta')
  expect(lerUsuario('discord', '@ana.luz')).toBe('ana.luz')
})

it('recusa outro site, outra página e o que não é um nome', () => {
  for (const ruim of ['https://golpe.exemplo/ana', 'https://twitch.tv.golpe.exemplo/ana', 'https://golpetwitch.tv/ana', 'javascript:alert(1)//ana', 'https://twitch.tv/ana/clip', 'https://twitch.tv/', 'ana luz', '']) {
    expect(lerUsuario('twitch', ruim), ruim).toBeNull()
  }
  expect(lerUsuario('youtube', 'https://youtube.com/watch?v=1')).toBeNull()
  expect(lerUsuario('youtube', 'https://youtube.com/%E0%A4%A')).toBeNull()
  expect(lerUsuario('discord', 'https://discord.gg/abc')).toBeNull()
  expect(lerUsuario('instagram', '..')).toBeNull()
})

it('só monta endereços das redes da lista', () => {
  expect(enderecoDaRede('youtube', 'maré.alta')).toBe('https://www.youtube.com/@mar%C3%A9.alta')
  expect(enderecoDaRede('x', 'ana')).toBe('https://x.com/ana')
  expect(enderecoDaRede('discord', 'ana')).toBeNull()
  for (const [rede, usuario] of [['facebook', 'ana'], ['constructor', 'ana'], ['x', 'ana/../b'], ['x', 7], [null, 'ana']]) expect(enderecoDaRede(rede, usuario)).toBeNull()
})

it('ignora do servidor o que não serve', () => {
  expect(lerRedes({ twitch: 'ana', x: 'a/b', facebook: 'ana', discord: 7 })).toEqual({ twitch: 'ana' })
  expect(lerRedes(undefined)).toEqual({})
  expect(lerRedes(null)).toEqual({})
})
