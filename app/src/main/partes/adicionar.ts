import { existsSync } from 'node:fs'
import { parse } from 'node:path'
import type { FileFilter } from 'electron'
import {
  CANAIS,
  type ComoAbrir,
  type EmuladorNaTela,
  type ExecutavelEscolhido,
  type PastaDeJogo,
  type Resultado
} from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { procurarProgramas } from '../achados'
import { atender } from '../canais'
import { limparAmbiente, sugerirNome } from '../comando'
import { descreverEmulador, procurarEmuladores } from '../emuladores'
import { escolherNoSistema, type Partes } from './comum'
import { permitirExecutar } from './programas'

const filtros = (): FileFilter[] =>
  process.platform === 'win32' ? [{ name: t('Programas'), extensions: ['exe'] }] : []

const comNome = (caminho: string | null, nomear: (caminho: string) => string): ExecutavelEscolhido | null =>
  caminho ? { caminho, nomeSugerido: nomear(caminho) } : null

/** A janela "Adicionar jogo". */
export function registrarAdicionar({ jogos }: Partes): void {
  /** Só entram na biblioteca arquivos que a pessoa escolheu na janela do sistema ou que a busca do Kymera achou. */
  const escolhidos = new Set<string>()

  const escolherArquivo = async (title: string, filters: FileFilter[] = []): Promise<string | null> => {
    const caminho = await escolherNoSistema({ title, properties: ['openFile'], filters })
    if (caminho) escolhidos.add(caminho)
    return caminho
  }

  atender(CANAIS.escolherExecutavel, async () =>
    comNome(await escolherArquivo(t('Escolher o arquivo do jogo'), filtros()), (c) => sugerirNome(c, process.platform))
  )
  atender(CANAIS.escolherPastaDoJogo, async (): Promise<PastaDeJogo | null> => {
    const pasta = await escolherNoSistema({ title: t('Escolher a pasta do jogo'), properties: ['openDirectory'] })
    if (!pasta) return null
    const achado = await procurarProgramas(pasta, process.platform)
    for (const { caminho } of achado.achados) escolhidos.add(caminho)
    return achado
  })
  atender(CANAIS.escolherRom, async () =>
    comNome(await escolherArquivo(t('Escolher o arquivo do jogo')), (c) => parse(c).name.replace(/_+/g, ' ').trim())
  )
  const lembrarEmulador = (caminho: string): EmuladorNaTela => {
    escolhidos.add(caminho)
    return descreverEmulador(caminho, process.platform)
  }
  atender(CANAIS.verEmuladores, (): EmuladorNaTela[] => {
    const usados = jogos.biblioteca.listar().flatMap(({ emulador }) => (emulador && existsSync(emulador) ? [emulador] : []))
    const instalados = process.platform === 'linux' ? procurarEmuladores(limparAmbiente(process.env)) : []
    return [...new Set([...usados.reverse(), ...instalados.map((e) => e.caminho)])].map(lembrarEmulador)
  })
  atender(CANAIS.escolherEmulador, async (): Promise<EmuladorNaTela | null> => {
    const caminho = await escolherArquivo(t('Escolher o programa'), filtros())
    return caminho ? lembrarEmulador(caminho) : null
  })
  atender(CANAIS.escolherNucleo, () =>
    escolherArquivo(t('Escolher o núcleo do RetroArch'), [{ name: t('Núcleos'), extensions: ['so', 'dll'] }])
  )

  /** Tudo o que será executado precisa ter passado por uma janela do sistema ou pela busca do Kymera. */
  const lerComoAbrir = (pedido: unknown): ComoAbrir | undefined | null => {
    if (pedido === undefined) return undefined
    const { tipo, emulador, nucleo } = Object(pedido) as Record<string, unknown>
    if (tipo !== 'emulador' || typeof emulador !== 'string' || !escolhidos.has(emulador)) return null
    if (!descreverEmulador(emulador, process.platform).pedeNucleo) return { tipo, emulador }
    return typeof nucleo === 'string' && escolhidos.has(nucleo) ? { tipo, emulador, nucleo } : null
  }
  atender(CANAIS.adicionarJogo, (_, nome: unknown, executavel: unknown, pedido: unknown): Resultado => {
    if (typeof nome !== 'string' || typeof executavel !== 'string' || !escolhidos.has(executavel)) {
      return { ok: false, erro: 'Escolha o arquivo do jogo.' }
    }
    const como = lerComoAbrir(pedido)
    if (como === null) return { ok: false, erro: 'Escolha o programa que abre esse jogo.' }
    const adicionado = jogos.eAvisar(jogos.biblioteca.adicionar(nome, executavel, como))
    if (adicionado.ok && como?.tipo !== 'emulador') permitirExecutar(executavel)
    return adicionado
  })
}
