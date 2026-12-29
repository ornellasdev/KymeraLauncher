import { spawn, type ChildProcess } from 'node:child_process'
import { accessSync, chmodSync, constants, existsSync, statSync } from 'node:fs'
import type { Jogo } from '../../compartilhado/api'
import { limparAmbiente, montarComando, type Comando } from '../comando'
import { comRom } from '../emuladores'
import { ehDeWindows, montarComandoLinux, procurarFerramentas } from '../linux'

function comandoDoPrograma(executavel: string, mangohud: string | null): Comando {
  if (process.platform !== 'linux') return montarComando(executavel, process.platform)
  // O modo de desempenho abre qualquer arquivo sem avisar da falha, então a permissão é vista antes.
  if (!ehDeWindows(executavel)) accessSync(executavel, constants.X_OK)
  return montarComandoLinux(executavel, procurarFerramentas(limparAmbiente(process.env)), mangohud)
}

export function abrirJogoAdicionado({ executavel, emulador, nucleo }: Jogo, mangohud: string | null): ChildProcess {
  const conferir = (arquivo: string, code: string) => {
    if (!existsSync(arquivo)) throw Object.assign(new Error('Arquivo ausente'), { code })
  }
  conferir(executavel, 'ENOENT')
  if (!emulador) return iniciarProcesso(comandoDoPrograma(executavel, mangohud))
  conferir(emulador, 'SEM_EMULADOR')
  return iniciarProcesso(
    comRom(comandoDoPrograma(emulador, mangohud), { emulador, rom: executavel, nucleo }, process.platform)
  )
}

/** O que vem de um arquivo compactado pode perder a permissão de ser executado. */
export function permitirExecutar(executavel: string): void {
  if (process.platform !== 'linux' || ehDeWindows(executavel)) return
  try {
    accessSync(executavel, constants.X_OK)
  } catch {
    try {
      chmodSync(executavel, statSync(executavel).mode | 0o100)
    } catch (erro) {
      console.error('Não foi possível dar a permissão ao jogo:', erro)
    }
  }
}

export function iniciarProcesso({ programa, argumentos, pasta, literal, ambiente }: Comando): ChildProcess {
  const processo = spawn(programa, argumentos, {
    cwd: pasta,
    env: { ...limparAmbiente(process.env), ...ambiente },
    detached: true,
    windowsVerbatimArguments: literal ?? false,
    stdio: 'ignore'
  })
  processo.unref()
  if (programa === 'wine') {
    processo.prependOnceListener('error', (erro: NodeJS.ErrnoException) => {
      if (erro.code === 'ENOENT') erro.code = 'SEM_WINE'
    })
  }
  return processo
}
