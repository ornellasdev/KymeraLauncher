import type { AcaoRegistrada } from '../../compartilhado/api'
import { NOMES_DAS_PERMISSOES, PERMISSOES, tem } from '../../compartilhado/permissoes'
import { contar, descreverMinutos } from './formato'
import { t } from '../../compartilhado/idioma'

/** O nome de cada ação, no filtro. */
export const NOMES_DAS_ACOES: Record<string, string> = {
  servidor_mudou: t('Mudou o servidor'),
  imagem_trocada: t('Trocou uma imagem'),
  imagem_tirada: t('Tirou uma imagem'),
  dono_mudou: t('Passou o servidor'),
  canal_criado: t('Criou um canal'),
  canal_mudou: t('Mudou um canal'),
  canal_apagado: t('Apagou um canal'),
  permissoes_do_canal: t('Mudou as permissões de um canal'),
  cargo_criado: t('Criou um cargo'),
  cargo_mudou: t('Mudou um cargo'),
  cargo_apagado: t('Apagou um cargo'),
  cargos_em_ordem: t('Mudou a ordem dos cargos'),
  cargos_do_membro: t('Mudou os cargos de alguém'),
  apelido: t('Mudou um apelido'),
  castigo: t('Pôs de castigo'),
  fim_do_castigo: t('Tirou do castigo'),
  membro_expulso: t('Expulsou'),
  membro_banido: t('Baniu'),
  membro_desbanido: t('Tirou um banimento'),
  convite_criado: t('Criou um convite'),
  convite_cancelado: t('Cancelou um convite'),
  mensagem_apagada: t('Apagou uma mensagem'),
  mensagens_apagadas: t('Apagou várias mensagens'),
  mensagem_fixada: t('Fixou uma mensagem'),
  mensagem_solta: t('Soltou uma mensagem')
}

const CAMPOS: Record<string, string> = {
  nome: t('Nome'),
  simbolo: t('Símbolo'),
  cor: t('Cor'),
  topico: t('Tópico'),
  lento: t('Modo lento'),
  separado: t('Grupo separado'),
  mencionavel: t('Qualquer pessoa pode mencionar'),
  apelido: t('Apelido')
}

/** O que a pessoa fez, depois do nome dela. */
export function descreverAcao({ acao, pessoa, dados }: AcaoRegistrada): string {
  const quem = pessoa?.nome ?? t('alguém que apagou a conta')
  const canal = dados.canal ?? ''
  const cargo = dados.cargo ?? ''
  switch (acao) {
    case 'servidor_mudou':
      return t('mudou o servidor')
    case 'imagem_trocada':
      return dados.qual === 'banner' ? t('trocou o banner do servidor') : t('trocou o ícone do servidor')
    case 'imagem_tirada':
      return dados.qual === 'banner' ? t('tirou o banner do servidor') : t('tirou o ícone do servidor')
    case 'dono_mudou':
      return t('passou o servidor para {quem}', { quem })
    case 'canal_criado':
      return t('criou o canal {canal}', { canal })
    case 'canal_mudou':
      return t('mudou o canal {canal}', { canal })
    case 'canal_apagado':
      return t('apagou o canal {canal}', { canal })
    case 'permissoes_do_canal':
      return t('mudou o que {quem} pode no canal {canal}', { quem: pessoa ? quem : cargo === 'todos' ? t('todo mundo') : t('o cargo {cargo}', { cargo }), canal })
    case 'cargo_criado':
      return t('criou o cargo {cargo}', { cargo })
    case 'cargo_mudou':
      return cargo === 'todos' ? t('mudou as permissões de todo mundo') : t('mudou o cargo {cargo}', { cargo })
    case 'cargo_apagado':
      return t('apagou o cargo {cargo}', { cargo })
    case 'cargos_em_ordem':
      return t('mudou a ordem dos cargos')
    case 'cargos_do_membro':
      return t('mudou os cargos de {quem}', { quem })
    case 'apelido':
      return t('mudou o apelido de {quem}', { quem })
    case 'castigo':
      return t('pôs {quem} de castigo', { quem })
    case 'fim_do_castigo':
      return t('tirou {quem} do castigo', { quem })
    case 'membro_expulso':
      return t('expulsou {quem}', { quem })
    case 'membro_banido':
      return t('baniu {quem}', { quem })
    case 'membro_desbanido':
      return t('tirou o banimento de {quem}', { quem })
    case 'convite_criado':
      return t('criou um convite')
    case 'convite_cancelado':
      return t('cancelou um convite')
    case 'mensagem_apagada':
      return t('apagou uma mensagem de {quem} no canal {canal}', { quem, canal })
    case 'mensagens_apagadas':
      return t('apagou {quantas} no canal {canal}', { quantas: contar(dados.quantas ?? 0, t('mensagem'), t('mensagens')), canal })
    case 'mensagem_fixada':
      return t('fixou uma mensagem de {quem} no canal {canal}', { quem, canal })
    case 'mensagem_solta':
      return t('soltou uma mensagem de {quem} no canal {canal}', { quem, canal })
    default:
      return t('mexeu no servidor')
  }
}

const nomes = (permissoes: number) => PERMISSOES.filter((p) => tem(permissoes, p)).map((p) => NOMES_DAS_PERMISSOES[p].nome).join(', ')
/** As permissões de um número que o outro não tem. */
const aMais = (em: number, fora: number) => PERMISSOES.reduce((soma, p, i) => soma + (tem(em, p) && !tem(fora, p) ? 2 ** i : 0), 0)

const valor = (campo: string, v: unknown): string => {
  if (campo === 'lento') return v ? t('{quantos} s', { quantos: Number(v) }) : t('desligado')
  if (typeof v === 'boolean') return v ? t('sim') : t('não')
  return v === null || v === '' ? t('nenhum') : String(v)
}

/** Uma linha para cada coisa que mudou. */
export function detalharAcao({ acao, dados, motivo }: Pick<AcaoRegistrada, 'acao' | 'dados' | 'motivo'>): string[] {
  const linhas: string[] = []
  const permissoes = (texto: (quais: string) => string, numero: number) => numero > 0 && linhas.push(texto(nomes(numero)))
  for (const [campo, [antes, depois]] of Object.entries(dados.mudou ?? {})) {
    if (campo === 'permissoes') {
      permissoes((quais) => t('Ligou: {quais}', { quais }), aMais(Number(depois), Number(antes)))
      permissoes((quais) => t('Desligou: {quais}', { quais }), aMais(Number(antes), Number(depois)))
    } else if (CAMPOS[campo]) {
      linhas.push(t('{campo}: de {antes} para {depois}', { campo: CAMPOS[campo], antes: valor(campo, antes), depois: valor(campo, depois) }))
    }
  }
  if (dados.permite && dados.nega) {
    const { permite, nega } = dados
    permissoes((quais) => t('Permitiu: {quais}', { quais }), aMais(permite[1], permite[0]))
    permissoes((quais) => t('Negou: {quais}', { quais }), aMais(nega[1], nega[0]))
    const antes = permite[0] + nega[0]
    permissoes((quais) => t('Voltou a seguir o servidor: {quais}', { quais }), aMais(antes, permite[1] + nega[1]))
  }
  if (dados.ganhou?.length) linhas.push(t('Ganhou: {quais}', { quais: dados.ganhou.join(', ') }))
  if (dados.perdeu?.length) linhas.push(t('Perdeu: {quais}', { quais: dados.perdeu.join(', ') }))
  if (dados.minutos) linhas.push(t('Por {quanto}', { quanto: descreverMinutos(dados.minutos) }))
  if (dados.horas) {
    const quanto = descreverMinutos(dados.horas * 60)
    linhas.push(acao === 'convite_criado' ? t('Vale por {quanto}', { quanto }) : t('Apagou as mensagens de {quanto}', { quanto }))
  }
  if (motivo) linhas.push(t('Motivo: {motivo}', { motivo }))
  return linhas
}
