import { useState, type ReactNode } from 'react'
import type { CanalNaTela, MembroNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { pode, podeSobre } from '../../../compartilhado/permissoes'
import { COMANDO_DA_ENQUETE, COMANDO_DE_LIMPAR, criarComando, separarPessoa, type Comando } from '../comandos'
import { DialogoDaPunicao, type AcaoNoMembro } from './MenuDoMembro'

const falhou = (erro: string) => Promise.resolve({ ok: false as const, erro })

/** Os comandos que a pessoa pode usar em um canal, e a pergunta que um deles abriu. */
export function useComandosDoCanal(servidor: ServidorNaTela, canal: CanalNaTela, membros: MembroNaTela[] | null): { comandos: Comando[]; dialogo: ReactNode } {
  const [punindo, setPunindo] = useState<{ acao: AcaoNoMembro; membro: MembroNaTela; motivo: string } | null>(null)
  const eu = membros?.find((m) => m.eu)
  const comPessoa = (fazer: (membro: MembroNaTela, resto: string) => ReturnType<NonNullable<Comando['fazer']>>) => (escrito: string) => {
    const pessoa = separarPessoa(escrito)
    const membro = pessoa && membros?.find((m) => m.id === pessoa.id)
    return membro ? fazer(membro, pessoa.resto) : falhou(t('Depois do comando, escreva @ e escolha a pessoa na lista.'))
  }
  const punir = (acao: AcaoNoMembro, permissao: 'castigar' | 'expulsar' | 'banir', portugues: string, ingles: string, descricao: string) =>
    pode(servidor, permissao)
      ? [
          criarComando(portugues, ingles, {
            descricao,
            depois: t('@pessoa motivo'),
            precisa: true,
            fazer: comPessoa((membro, motivo) => {
              if (!podeSobre(servidor, membro, permissao)) return falhou(t('O seu cargo não permite fazer isso com {nome}.', { nome: membro.nome }))
              setPunindo({ acao, membro, motivo })
            })
          })
        ]
      : []
  const comandos = [
    ...(pode(servidor, 'criar_enquetes', canal) ? [COMANDO_DA_ENQUETE] : []),
    ...(eu?.cargos !== undefined && (pode(servidor, 'mudar_apelido') || pode(servidor, 'gerenciar_apelidos'))
      ? [
          criarComando('apelido', 'nick', {
            descricao: t('Muda o seu nome neste servidor'),
            depois: t('novo apelido, ou nada para tirar'),
            fazer: async (escrito) => {
              const resultado = await window.kymera.servidores.mudarApelido(servidor.id, eu.id, escrito.slice(0, 32))
              return resultado.ok ? { ok: true, recado: escrito ? t('Agora você aparece como {nome} neste servidor.', { nome: escrito.slice(0, 32) }) : t('O seu apelido foi tirado.') } : resultado
            }
          })
        ]
      : []),
    criarComando('msg', 'msg', {
      descricao: t('Manda uma mensagem particular para um amigo'),
      depois: t('@pessoa mensagem'),
      precisa: true,
      fazer: comPessoa(async (membro, texto) => {
        if (!texto) return falhou(t('Escreva a mensagem depois do nome.'))
        const resultado = await window.kymera.enviarMensagem(membro.id, { texto }, crypto.randomUUID())
        return resultado.ok ? { ok: true, recado: t('Mensagem enviada para {nome}.', { nome: membro.nome }) } : resultado
      })
    }),
    ...(pode(servidor, 'gerenciar_mensagens', canal) ? [COMANDO_DE_LIMPAR] : []),
    ...punir('castigo', 'castigar', 'castigo', 'timeout', t('Deixa a pessoa só lendo por um tempo')),
    ...punir('expulsar', 'expulsar', 'expulsar', 'kick', t('Tira a pessoa do servidor')),
    ...punir('banir', 'banir', 'banir', 'ban', t('Tira a pessoa do servidor e não deixa voltar'))
  ]
  return {
    comandos,
    dialogo: punindo && <DialogoDaPunicao {...punindo} servidor={servidor} aoFechar={() => setPunindo(null)} />
  }
}
