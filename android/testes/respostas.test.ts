import { afterEach, expect, it, vi } from 'vitest'
import { definirIdioma } from '@app/compartilhado/idioma'
import { traduzirRespostas } from '../src/motor/respostas'

afterEach(() => definirIdioma('pt'))

it('traduz erros enviados por callbacks de saves e RetroAchievements', () => {
  definirIdioma('en')
  const callbacks = new Map<string, (resposta: unknown) => void>()
  const motor = traduzirRespostas({
    aoMudarSaves: (avisar: (resposta: unknown) => void) => (callbacks.set('saves', avisar), () => {}),
    aoMudarRetro: (avisar: (resposta: unknown) => void) => (callbacks.set('retro', avisar), () => {})
  })
  const saves = vi.fn()
  const retro = vi.fn()
  motor.aoMudarSaves(saves)
  motor.aoMudarRetro(retro)

  callbacks.get('saves')!({ erro: 'Ligue o Google Drive primeiro.' })
  callbacks.get('retro')!({ erro: 'Algo deu errado com o RetroAchievements. Tente de novo.' })

  expect(saves).toHaveBeenCalledWith({ erro: 'Connect Google Drive first.' })
  expect(retro).toHaveBeenCalledWith({ erro: 'Something went wrong with RetroAchievements. Try again.' })
})
