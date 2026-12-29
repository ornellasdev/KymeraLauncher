import { app, shell } from 'electron'
import { ACOES_DA_PAGINA, ACOES_DOS_MODS, CANAIS } from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { Mods } from '../mods/mods'
import { Pagina } from '../pagina'
import { atenderAcoes, escolherNoSistema, type Partes } from './comum'

/** A página de um jogo e os mods dele. */
export function registrarPagina({ conta, loja, jogos, abertos, saves, imagens }: Partes): void {
  const pagina = new Pagina({
    loja,
    pedir: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo),
    achar: (id) => {
      const jogo = jogos.listar().find((j) => j.id === id)
      if (!jogo) return null
      const daqui = jogos.instaladosAqui().find((j) => j.id === id)
      return { nome: jogo.nome, appId: jogos.buscarSteam(id)?.appId ?? (daqui ? saves.catalogo.naSteam(daqui) : null) }
    },
    abrir: (endereco) => shell.openExternal(endereco),
    noProgramaDaSteam: () => jogos.raizSteam !== null,
    midia: imagens.midia,
    doSave: (id, buscar) => saves.doSave(id, buscar),
    foto: imagens.foto
  })
  // Sem conta, nada é buscado na internet.
  atenderAcoes(CANAIS.pagina, ACOES_DA_PAGINA, pagina, () =>
    conta.conectada ? null : { ok: false, erro: 'Entre na sua conta para ver a página do jogo.' }
  )

  const mods = new Mods({
    dados: app.getPath('userData'),
    // Em um jogo de emulador, a pasta seria a do emulador, que vale para todos os jogos dele.
    pastaDoJogo: (id) => jogos.instaladosAqui().find((j) => j.id === id && j.origem !== 'emulador')?.pasta ?? null,
    rodando: (id) => abertos.rodandoAgora(id),
    escolherZip: () =>
      escolherNoSistema({
        title: t('Escolher o .zip do mod'),
        properties: ['openFile'],
        filters: [{ name: t('Arquivos .zip'), extensions: ['zip'] }]
      }),
    escolherPasta: (title, defaultPath) => escolherNoSistema({ title, defaultPath, properties: ['openDirectory'] })
  })
  atenderAcoes(CANAIS.mods, ACOES_DOS_MODS, mods)
}
