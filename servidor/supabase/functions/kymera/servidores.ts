import { createHmac, randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { lerFoto, limpar, limparTexto, sortearCodigo, type Variaveis } from './contas.ts'
import {
  canalDaPessoa,
  IMAGEM_PERDIDA,
  lerEdicao,
  lerMensagem,
  lerReacao,
  lerResposta,
  MENSAGEM_VAZIA,
  NUMERO,
  RECUSAS_DAS_REACOES,
  UUID,
  type Aviso,
  type Campainha
} from './conversas.ts'
import { acordarPessoas, type Despertador } from './despertador.ts'
import type { Album } from './imagens.ts'
import type { Faxina } from './voz.ts'

const NOME_MAXIMO = 40
const BUSCA_MAXIMA = 100
const PALAVRA = /^[a-z]{1,20}$/
const PAPEIS = ['dono', 'moderador', 'membro']
const APELIDO_MAXIMO = 32
const TOPICO_MAXIMO = 1024
const MOTIVO_MAXIMO = 300
/** Os maiores prazos do Discord: 7 dias de mensagens apagadas, 28 dias de castigo e 6 horas de modo lento. */
const HORAS_APAGADAS = 7 * 24
const MINUTOS_DE_CASTIGO = 28 * 24 * 60
const LENTO_MAXIMO = 6 * 60 * 60
/** Como no Discord: até 100 mensagens apagadas de uma vez, e enquetes de até duas semanas. */
const APAGADAS_DE_UMA_VEZ = 100
const LETRAS_NA_PERGUNTA = 300
const LETRAS_NA_OPCAO = 55
const OPCOES_NA_ENQUETE = 10
const HORAS_DA_ENQUETE = 14 * 24
/** O ícone é do tamanho das fotos das pessoas, e o banner tem 960 por 540 pixels. */
const BYTES_DAS_IMAGENS = { icone: 80 * 1024, banner: 200 * 1024 }
const COR = /^#[0-9a-f]{6}$/
const ACAO = /^[a-z_]{1,30}$/
/** Uma hora, um dia e uma semana. */
const HORAS_DOS_LINKS = [1, 24, 168]

const RECUSAS: Record<string, string> = {
  convite: 'Esse convite não existe, venceu ou foi cancelado. Peça outro.',
  lotado: 'Esse servidor já tem 250 pessoas, que é o limite.',
  muitos_servidores: 'Você já está em 50 servidores, que é o limite.',
  muitos_canais: 'O servidor já tem 30 canais, que é o limite.',
  permissao: 'Você não tem permissão para fazer isso.',
  sumiu: 'Essa pessoa não está mais no servidor.',
  dono: 'O dono precisa passar o servidor para outra pessoa antes de sair.',
  amigo: 'Só dá para convidar os seus amigos.',
  ja_esta: 'Essa pessoa já está no servidor.',
  muitos_links: 'O servidor já tem 50 convites valendo, que é o limite. Cancele algum.',
  canal: 'Esse canal não existe mais.',
  banido: 'Você foi banido desse servidor.',
  amigo_banido: 'Essa pessoa foi banida do servidor. Tire o banimento antes de convidar.',
  castigo: 'Você está de castigo nesse servidor e, por enquanto, só pode ler.',
  nao_envia: 'Você não tem permissão para enviar mensagens nesse canal.',
  nao_anexa: 'Você não tem permissão para enviar imagens e GIFs nesse canal.',
  lento: 'Esse canal está no modo lento. Espere um pouco para enviar outra mensagem.',
  nao_tem: 'Você só pode dar ou tirar permissões que também tem.',
  administrador: 'Quem é administrador não pode ficar de castigo.',
  muitos_cargos: 'O servidor já tem 250 cargos, que é o limite.',
  cargos_mudaram: 'Os cargos mudaram enquanto você mexia neles. Confira e tente de novo.',
  limite: 'Você enviou mensagens demais. Espere um minuto.',
  muitas_fixadas: 'O canal já tem 50 mensagens fixadas, que é o limite. Solte alguma.',
  imagem: IMAGEM_PERDIDA,
  vazia: MENSAGEM_VAZIA,
  enquete: 'Uma enquete não pode ser editada. Apague e faça outra.',
  enquete_acabou: 'Essa enquete já acabou.',
  nao_faz_enquete: 'Você não tem permissão para fazer enquetes nesse canal.',
  ...RECUSAS_DAS_REACOES
}
const SEM_ACESSO = 'Esse servidor não existe mais, ou você não está nele.'

/** O que mudou, para cada aplicativo decidir o que buscar. O texto das mensagens nunca vai no aviso. */
type Novidade =
  | { tipo: 'mensagem'; canal: number; id: number; de: string; mencoes?: string[] }
  | { tipo: 'apagada'; canal: number }
  /** Uma reação, um voto, ou uma mensagem fixada ou editada. */
  | { tipo: 'mudou'; canal: number }
  | { tipo: 'servidor' }

/** Um canal por servidor, para um aviso chegar a todos os membros de uma vez. */
export const canalDoServidor = (segredo: string, servidor: string, giro: number) =>
  createHmac('sha256', segredo).update(`servidor:${servidor.toLowerCase()}:${giro}`).digest('base64url')

/** Onde algo de um canal aconteceu, como o banco responde. */
export interface LugarDoCanal {
  canal: number
  servidor: string
  giro: number
  /** Alguém do servidor não vê este canal. */
  privado?: boolean
}

/** Os avisos de um canal privado vão por um caminho só dele, para os outros nem saberem que alguém escreveu. */
export const avisosDoCanal = (segredo: string, { canal, servidor, giro, privado }: LugarDoCanal) =>
  privado
    ? createHmac('sha256', segredo).update(`canal:${canal}:${giro}`).digest('base64url')
    : canalDoServidor(segredo, servidor, giro)

/** A enquete de uma mensagem, `undefined` se não houver uma ou `null` se ela não servir. */
function lerEnquete(corpo: any): { opcoes: { texto: string; emoji: string | null }[]; varias: boolean; horas: number } | null | undefined {
  const { enquete } = corpo ?? {}
  if (enquete === undefined || enquete === null) return undefined
  const { opcoes, varias, horas } = enquete
  if (!Array.isArray(opcoes) || opcoes.length < 2 || opcoes.length > OPCOES_NA_ENQUETE) return null
  if (!Number.isInteger(horas) || horas < 1 || horas > HORAS_DA_ENQUETE) return null
  const lidas = opcoes.map((o) => ({
    texto: limpar(o?.texto, LETRAS_NA_OPCAO),
    emoji: lerReacao({ emoji: o?.emoji })?.p_emoji ?? null
  }))
  return lidas.every((o) => o.texto) ? { opcoes: lidas, varias: varias === true, horas } : null
}

/** Servidores com canais. Todas as rotas valem para quem está na sessão. */
export function rotasDeServidores({ banco, segredo, enderecoPublico, campainha, despertador, voz, album }: {
  banco: Banco
  segredo: string
  /** Endereço em que a internet vê este servidor, sem barra no fim. */
  enderecoPublico: string
  campainha: Campainha | null
  despertador: Despertador | null
  voz: { faxina: Faxina; disponivel: boolean }
  album: Album
}) {
  const app = new Hono<{ Variables: Variaveis }>()

  /** No banco ficam só os ids. */
  const comImagens = <S extends object>(servidor: S & { icone?: string | null; banner?: string | null }) => ({
    ...servidor,
    icone: servidor.icone ? `${enderecoPublico}/foto/${servidor.icone}` : null,
    banner: servidor.banner ? `${enderecoPublico}/foto/${servidor.banner}` : null
  })
  const canal = (servidor: string, giro: number) => canalDoServidor(segredo, servidor, giro)
  const tocar = (...avisos: Aviso[]) =>
    // Sem o aviso, a novidade aparece na próxima busca do aplicativo.
    campainha?.tocar(avisos).catch((erro) => console.error('Campainha:', erro))
  const avisar = (servidor: string, giro: number, dados: Novidade) =>
    tocar({ canal: canal(servidor, giro), dados: { servidor, ...dados } })
  const avisarNoCanal = (lugar: LugarDoCanal, dados: Novidade) =>
    tocar({ canal: avisosDoCanal(segredo, lugar), dados: { servidor: lugar.servidor, ...dados } })
  const avisarPessoa = (...pessoas: string[]) =>
    tocar(...pessoas.map((p) => ({ canal: canalDaPessoa(segredo, p), dados: { tipo: 'servidores' } })))

  const listar = async (eu: string): Promise<{ id: string; giro: number; papel: string; canais: { id: number; privado?: boolean }[] }[]> =>
    banco('listar_servidores', { p_eu: eu })
  /** Diz a todos que o nome, os canais ou as pessoas do servidor mudaram. */
  const mudou = async (eu: string, servidor: string) => {
    const giro = (await listar(eu)).find((s) => s.id === servidor.toLowerCase())?.giro
    if (giro !== undefined) await avisar(servidor, giro, { tipo: 'servidor' })
  }

  const lerServidor = (corpo: any) => {
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    const valido = nome && typeof corpo.simbolo === 'string' && PALAVRA.test(corpo.simbolo) && typeof corpo.cor === 'string' && PALAVRA.test(corpo.cor)
    return valido ? { p_nome: nome, p_simbolo: corpo.simbolo as string, p_cor: corpo.cor as string } : null
  }

  app.get('/servidores', async (c) => {
    const eu = (await c.get('conta')()).id
    // Todo aplicativo aberto passa por aqui, então ninguém fica preso em uma sala.
    await voz.faxina()
    const [lista, chamadas, bloqueios] = await Promise.all([
      listar(eu),
      banco('chamadas_de_amigos', { p_eu: eu }),
      banco('listar_bloqueios', { p_eu: eu })
    ])
    // Com os ids, o aplicativo não conta como nova uma mensagem de quem a pessoa bloqueou.
    const bloqueadas = bloqueios.map((b: { id: string }) => b.id)
    return c.json({ eu, voz: voz.disponivel, chamadas, bloqueadas, servidores: lista.map(({ giro, canais, ...s }) => ({
      ...comImagens(s),
      avisos: canal(s.id, giro),
      canais: canais.map((k) => (k.privado ? { ...k, avisos: avisosDoCanal(segredo, { canal: k.id, servidor: s.id, giro, privado: true }) } : k))
    })) })
  })

  app.post('/servidores', async (c) => {
    const dados = lerServidor(await c.req.json().catch(() => null))
    if (!dados) return c.json({ erro: 'Digite um nome para o servidor.' }, 400)
    const eu = (await c.get('conta')()).id
    const { id, recusa } = await banco('criar_servidor', { p_eu: eu, ...dados })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisarPessoa(eu)
    return c.json({ id })
  })

  const lerCodigo = (valor: unknown) => String(valor ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

  /** O servidor de um convite, para a pessoa ver antes de aceitar. */
  app.get('/convites/:convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_convite: lerCodigo(c.req.param('convite')) }
    const convite = await banco('espiar_convite', pedido)
    return convite ? c.json({ convite: comImagens(convite) }) : c.json({ erro: RECUSAS.convite }, 404)
  })

  app.post('/convites', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const { id, giro, recusa } = await banco('aceitar_convite', { p_eu: eu, p_convite: lerCodigo(corpo?.convite) })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await tocar(
      { canal: canal(id, giro), dados: { servidor: id, tipo: 'servidor' } },
      { canal: canalDaPessoa(segredo, eu), dados: { tipo: 'servidores' } }
    )
    return c.json({ id })
  })

  // Vale também para o endereço sem nada depois do servidor.
  app.use('/servidores/:servidor/*', async (c, next) => {
    if (!UUID.test(c.req.param('servidor'))) return c.json({ erro: SEM_ACESSO }, 404)
    await next()
  })

  app.put('/servidores/:servidor', async (c) => {
    const dados = lerServidor(await c.req.json().catch(() => null))
    if (!dados) return c.json({ erro: 'Digite um nome para o servidor.' }, 400)
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    if (!(await banco('mudar_servidor', { p_eu: eu, p_servidor: servidor, ...dados }))) {
      return c.json({ erro: RECUSAS.permissao }, 403)
    }
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  /** JPEG em base64, ou `null` para tirar. */
  app.put('/servidores/:servidor/:qual{icone|banner}', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor, qual } = c.req.param() as { servidor: string; qual: 'icone' | 'banner' }
    const imagem = corpo?.imagem === null ? null : lerFoto(corpo?.imagem, BYTES_DAS_IMAGENS[qual])
    if (!imagem && corpo?.imagem !== null) return c.json({ erro: 'Não deu para usar essa imagem. Escolha outra.' }, 400)
    const eu = (await c.get('conta')()).id
    const pedido = { p_eu: eu, p_servidor: servidor, p_qual: qual, p_id: imagem && randomUUID(), p_imagem: imagem }
    if (!(await banco('mudar_imagem_do_servidor', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.delete('/servidores/:servidor', async (c) => {
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    const giro = (await listar(eu)).find((s) => s.id === servidor.toLowerCase())?.giro
    if (giro === undefined) return c.json({ erro: SEM_ACESSO }, 404)
    if (!(await banco('apagar_servidor', { p_eu: eu, p_servidor: servidor }))) {
      return c.json({ erro: RECUSAS.permissao }, 403)
    }
    await avisar(servidor, giro, { tipo: 'servidor' })
    return c.json({ ok: true })
  })

  app.get('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor'), p_novo: null }
    const resposta = await banco('ver_convite', pedido)
    return resposta ? c.json(resposta) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  app.post('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor'), p_novo: sortearCodigo() }
    const resposta = await banco('ver_convite', pedido)
    return resposta ? c.json(resposta) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  app.delete('/servidores/:servidor/convite', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor') }
    if (!(await banco('cancelar_convite', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    return c.json({ ok: true })
  })

  /** Um convite com prazo, para quem tiver o link ou só para um amigo. */
  app.post('/servidores/:servidor/links', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const para = corpo?.para ?? null
    if (!HORAS_DOS_LINKS.includes(corpo?.horas) || (para !== null && (typeof para !== 'string' || !UUID.test(para)))) return c.json({ erro: 'Convite inválido.' }, 400)
    const { recusa, ...link } = await banco('criar_link', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor'),
      p_codigo: sortearCodigo(),
      p_horas: corpo.horas,
      p_para: para
    })
    return recusa ? c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400) : c.json(link)
  })

  app.delete('/servidores/:servidor/links/:codigo', async (c) => {
    const pedido = {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor'),
      p_codigo: lerCodigo(c.req.param('codigo'))
    }
    if (!(await banco('cancelar_link', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    return c.json({ ok: true })
  })

  app.get('/servidores/:servidor/membros', async (c) => {
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor') }
    // Juntos, para a cor e o grupo de cada pessoa não gastarem outro pedido.
    const [membros, cargos] = await Promise.all([banco('listar_membros', pedido), banco('listar_cargos', pedido)])
    return membros ? c.json({ membros, cargos }) : c.json({ erro: SEM_ACESSO }, 404)
  })

  app.put('/servidores/:servidor/membros/:pessoa', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!PAPEIS.includes(corpo?.papel)) return c.json({ erro: 'Papel inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const { servidor, pessoa } = c.req.param()
    // Tirar o papel troca o canal de avisos, e todos ainda estão ouvindo o de antes.
    const giro = (await listar(eu)).find((s) => s.id === servidor.toLowerCase())?.giro
    const mudado =
      giro !== undefined &&
      UUID.test(pessoa) &&
      (await banco('mudar_papel', { p_eu: eu, p_servidor: servidor, p_pessoa: pessoa, p_papel: corpo.papel }))
    if (!mudado) return c.json({ erro: RECUSAS.permissao }, 403)
    await Promise.all([avisar(servidor, giro, { tipo: 'servidor' }), voz.faxina()])
    return c.json({ ok: true })
  })

  /** Remove alguém. Com `eu` no lugar da pessoa, sai do servidor. */
  app.delete('/servidores/:servidor/membros/:pessoa', async (c) => {
    const eu = (await c.get('conta')()).id
    const { servidor } = c.req.param()
    const pessoa = c.req.param('pessoa') === 'eu' ? eu : c.req.param('pessoa')
    if (!UUID.test(pessoa)) return c.json({ erro: RECUSAS.sumiu }, 404)
    const { giro, recusa } = await banco('remover_membro', {
      p_eu: eu,
      p_servidor: servidor,
      p_pessoa: pessoa,
      p_convites: c.req.query('convites') !== 'manter',
      p_motivo: limpar(c.req.query('motivo'), MOTIVO_MAXIMO)
    })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    // Quem saiu também ouve este, o último do canal antigo.
    await avisar(servidor, giro, { tipo: 'servidor' })
    return c.json({ ok: true })
  })

  /** Para o que muda quem pode o quê. A faxina avisa as salas de voz de onde alguém foi tirado. */
  const responder = async (servidor: string, { recusa, giro }: { recusa?: string; giro: number }) => {
    if (recusa) return Response.json({ erro: RECUSAS[recusa] }, { status: recusa === 'permissao' ? 403 : 400 })
    await Promise.all([avisar(servidor, giro, { tipo: 'servidor' }), voz.faxina()])
    return Response.json({ ok: true })
  }
  const inteiro = (valor: unknown, maximo: number): valor is number => Number.isSafeInteger(valor) && Number(valor) >= 0 && Number(valor) <= maximo
  const numeros = (valor: unknown): valor is number[] => Array.isArray(valor) && valor.length <= 250 && valor.every((n) => inteiro(n, Number.MAX_SAFE_INTEGER))

  app.get('/servidores/:servidor/cargos', async (c) => {
    const cargos = await banco('listar_cargos', { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor') })
    return cargos ? c.json({ cargos }) : c.json({ erro: SEM_ACESSO }, 404)
  })

  app.post('/servidores/:servidor/cargos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome) return c.json({ erro: 'Digite um nome para o cargo.' }, 400)
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    const { id, recusa } = await banco('criar_cargo', { p_eu: eu, p_servidor: servidor, p_nome: nome })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400)
    await mudou(eu, servidor)
    return c.json({ id })
  })

  // Antes da rota de um cargo só, que também aceitaria este endereço.
  app.put('/servidores/:servidor/cargos/ordem', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!numeros(corpo?.cargos)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const servidor = c.req.param('servidor')
    return responder(servidor, await banco('ordenar_cargos', { p_eu: (await c.get('conta')()).id, p_servidor: servidor, p_ordem: corpo.cargos }))
  })

  app.put('/servidores/:servidor/cargos/:cargo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor, cargo } = c.req.param()
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome) return c.json({ erro: 'Digite um nome para o cargo.' }, 400)
    const corValida = corpo.cor === null || (typeof corpo.cor === 'string' && COR.test(corpo.cor))
    if (!NUMERO.test(cargo) || !corValida || !inteiro(corpo.permissoes, Number.MAX_SAFE_INTEGER)) return c.json({ erro: 'Pedido inválido.' }, 400)
    return responder(servidor, await banco('mudar_cargo', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: servidor,
      p_cargo: cargo,
      p_nome: nome,
      p_cor: corpo.cor,
      p_permissoes: corpo.permissoes,
      p_separado: corpo.separado === true,
      // Falta nos aplicativos até a 0.58.0, e o cargo fica como estava.
      p_mencionavel: typeof corpo.mencionavel === 'boolean' ? corpo.mencionavel : null
    }))
  })

  app.delete('/servidores/:servidor/cargos/:cargo', async (c) => {
    const { servidor, cargo } = c.req.param()
    if (!NUMERO.test(cargo)) return c.json({ erro: 'Pedido inválido.' }, 400)
    return responder(servidor, await banco('apagar_cargo', { p_eu: (await c.get('conta')()).id, p_servidor: servidor, p_cargo: cargo }))
  })

  app.use('/servidores/:servidor/:lista{membros|banidos}/:pessoa/*', async (c, next) => {
    const pessoa = c.req.param('pessoa')
    if (pessoa !== 'eu' && !UUID.test(pessoa)) return c.json({ erro: RECUSAS.sumiu }, 404)
    await next()
  })

  /** Recebe todos os cargos com que a pessoa fica. */
  app.put('/servidores/:servidor/membros/:pessoa/cargos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor } = c.req.param()
    if (!numeros(corpo?.cargos)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const pessoa = c.req.param('pessoa') === 'eu' ? eu : c.req.param('pessoa')
    return responder(servidor, await banco('dar_cargos', { p_eu: eu, p_servidor: servidor, p_pessoa: pessoa, p_cargos: corpo.cargos }))
  })

  app.put('/servidores/:servidor/membros/:pessoa/apelido', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor } = c.req.param()
    const eu = (await c.get('conta')()).id
    const pessoa = c.req.param('pessoa') === 'eu' ? eu : c.req.param('pessoa')
    const pedido = { p_eu: eu, p_servidor: servidor, p_pessoa: pessoa, p_apelido: limpar(corpo?.apelido, APELIDO_MAXIMO) || null }
    const recusa = await banco('mudar_apelido', pedido)
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.put('/servidores/:servidor/membros/:pessoa/castigo', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor, pessoa } = c.req.param()
    if (pessoa === 'eu' || !inteiro(corpo?.minutos, MINUTOS_DE_CASTIGO)) return c.json({ erro: 'Pedido inválido.' }, 400)
    return responder(servidor, await banco('castigar', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: servidor,
      p_pessoa: pessoa,
      p_minutos: corpo.minutos,
      p_motivo: limpar(corpo.motivo, MOTIVO_MAXIMO)
    }))
  })

  app.get('/servidores/:servidor/banidos', async (c) => {
    const banidos = await banco('listar_banidos', { p_eu: (await c.get('conta')()).id, p_servidor: c.req.param('servidor') })
    return banidos ? c.json({ banidos }) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  /** Em `horas`, quanto das mensagens da pessoa some junto. */
  app.put('/servidores/:servidor/banidos/:pessoa', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { servidor, pessoa } = c.req.param()
    if (!UUID.test(pessoa) || !inteiro(corpo?.horas, HORAS_APAGADAS)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const resposta = await banco('banir_membro', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: servidor,
      p_pessoa: pessoa,
      p_motivo: limpar(corpo.motivo, MOTIVO_MAXIMO),
      p_horas: corpo.horas
    })
    if (!resposta.recusa && corpo.horas > 0) await album.faxina()
    return responder(servidor, resposta)
  })

  app.delete('/servidores/:servidor/banidos/:pessoa', async (c) => {
    const { servidor, pessoa } = c.req.param()
    const pedido = { p_eu: (await c.get('conta')()).id, p_servidor: servidor, p_pessoa: pessoa }
    if (!UUID.test(pessoa) || !(await banco('desbanir', pedido))) return c.json({ erro: RECUSAS.permissao }, 403)
    return c.json({ ok: true })
  })

  /** O registro de auditoria, 50 por vez. */
  app.get('/servidores/:servidor/registro', async (c) => {
    const { antes = '', quem = '', acao = '' } = c.req.query()
    const registro = await banco('ver_registro', {
      p_eu: (await c.get('conta')()).id,
      p_servidor: c.req.param('servidor'),
      p_antes: NUMERO.test(antes) ? antes : null,
      p_quem: UUID.test(quem) ? quem : null,
      p_acao: ACAO.test(acao) ? acao : null
    })
    return registro ? c.json({ registro }) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  app.post('/servidores/:servidor/canais', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome || !['texto', 'voz'].includes(corpo.tipo)) return c.json({ erro: 'Digite um nome para o canal.' }, 400)
    const eu = (await c.get('conta')()).id
    const servidor = c.req.param('servidor')
    const { id, recusa } = await banco('criar_canal', { p_eu: eu, p_servidor: servidor, p_tipo: corpo.tipo, p_nome: nome })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await mudou(eu, servidor)
    return c.json({ id })
  })

  app.use('/canais/:canal/*', async (c, next) => {
    if (!NUMERO.test(c.req.param('canal'))) return c.json({ erro: RECUSAS.canal }, 404)
    await next()
  })

  app.put('/canais/:canal', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const nome = limpar(corpo?.nome, NOME_MAXIMO)
    if (!nome) return c.json({ erro: 'Digite um nome para o canal.' }, 400)
    // Os aplicativos até a 0.57.0 só mandam o nome.
    const lento = corpo.lento ?? null
    if (lento !== null && !inteiro(lento, LENTO_MAXIMO)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const eu = (await c.get('conta')()).id
    const id = c.req.param('canal')
    const topico = typeof corpo.topico === 'string' ? limparTexto(corpo.topico, TOPICO_MAXIMO) : null
    const servidor = await banco('mudar_canal', { p_eu: eu, p_canal: id, p_nome: nome, p_topico: topico, p_lento: lento })
    if (!servidor) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.delete('/canais/:canal', async (c) => {
    const eu = (await c.get('conta')()).id
    const id = c.req.param('canal')
    const servidor = await banco('apagar_canal', { p_eu: eu, p_canal: id })
    if (!servidor) return c.json({ erro: RECUSAS.permissao }, 403)
    await mudou(eu, servidor)
    return c.json({ ok: true })
  })

  app.get('/canais/:canal/permissoes', async (c) => {
    const permissoes = await banco('ver_permissoes_do_canal', { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal') })
    return permissoes ? c.json({ permissoes }) : c.json({ erro: RECUSAS.permissao }, 403)
  })

  /** O que muda no canal para um cargo ou uma pessoa. Com os dois números em zero, ele volta a seguir o servidor. */
  app.put('/canais/:canal/permissoes', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { cargo = null, pessoa = null, permite, nega } = corpo ?? {}
    const umSo = cargo === null ? typeof pessoa === 'string' && UUID.test(pessoa) : pessoa === null && inteiro(cargo, Number.MAX_SAFE_INTEGER)
    if (!umSo || !inteiro(permite, Number.MAX_SAFE_INTEGER) || !inteiro(nega, Number.MAX_SAFE_INTEGER)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const { servidor, ...resposta } = await banco('mudar_permissoes_do_canal', {
      p_eu: (await c.get('conta')()).id,
      p_canal: c.req.param('canal'),
      p_cargo: cargo,
      p_pessoa: pessoa,
      p_permite: permite,
      p_nega: nega
    })
    return responder(servidor, resposta)
  })

  app.get('/canais/:canal/mensagens', async (c) => {
    const antes = c.req.query('antes') ?? ''
    const lido = await banco('ler_canal', {
      p_eu: (await c.get('conta')()).id,
      p_canal: c.req.param('canal'),
      p_antes: NUMERO.test(antes) ? antes : null
    })
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  app.get('/canais/:canal/fixadas', async (c) => {
    const lido = await banco('ver_fixadas', { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal') })
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  app.get('/canais/:canal/busca', async (c) => {
    const busca = limpar(c.req.query('texto'), BUSCA_MAXIMA)
    if (!busca) return c.json({ erro: 'Digite o que procurar.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal'), p_busca: busca }
    const lido = await banco('buscar_no_canal', pedido)
    return lido ? c.json(await album.completar(lido)) : c.json({ erro: RECUSAS.canal }, 404)
  })

  /** Vale só para quem pediu, em todos os aparelhos dela. */
  app.put('/canais/:canal/silenciado', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const pedido = { p_eu: eu, p_canal: c.req.param('canal'), p_silenciado: corpo?.silenciado === true }
    if (!(await banco('silenciar_canal', pedido))) return c.json({ erro: RECUSAS.canal }, 404)
    await avisarPessoa(eu)
    return c.json({ ok: true })
  })

  /** As menções que a pessoa não quer receber neste servidor. Vale em todos os aparelhos dela. */
  app.put('/servidores/:id/avisos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const eu = (await c.get('conta')()).id
    const pedido = { p_eu: eu, p_servidor: c.req.param('id'), p_todos: corpo?.semTodos === true, p_cargos: corpo?.semCargos === true }
    if (!(await banco('silenciar_mencoes', pedido))) return c.json({ erro: RECUSAS.servidor }, 404)
    await avisarPessoa(eu)
    return c.json({ ok: true })
  })

  app.post('/canais/:canal/mensagens', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const mensagem = lerMensagem(corpo)
    if ('erro' in mensagem) return c.json(mensagem, 400)
    const enquete = lerEnquete(corpo)
    const soTexto = mensagem.p_imagens.length === 0 && !mensagem.p_gif && mensagem.p_texto !== ''
    if (enquete === null || (enquete && (!soTexto || [...mensagem.p_texto].length > LETRAS_NA_PERGUNTA))) {
      return c.json({ erro: 'Confira a pergunta e as respostas da enquete.' }, 400)
    }
    const eu = (await c.get('conta')()).id
    const onde = c.req.param('canal')
    const { id, servidor, giro, privado, mencoes, acordar, recusa } = await banco('enviar_no_canal', {
      p_eu: eu,
      p_canal: onde,
      ...mensagem,
      p_resposta: lerResposta(corpo),
      p_ao_respondido: corpo.avisar !== false,
      p_enquete: enquete ?? null
    })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    const lugar = { canal: Number(onde), servidor, giro, privado }
    await Promise.all([
      avisarNoCanal(lugar, { tipo: 'mensagem', canal: lugar.canal, id, de: eu, ...(mencoes.length > 0 && { mencoes }) }),
      acordarPessoas(banco, despertador, acordar, 'mencao')
    ])
    return c.json({ id })
  })

  app.put('/canais/:canal/lida', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!Number.isSafeInteger(corpo?.ate)) return c.json({ erro: 'Mensagem inválida.' }, 400)
    const eu = (await c.get('conta')()).id
    await banco('marcar_canal_lido', { p_eu: eu, p_canal: c.req.param('canal'), p_ate: corpo.ate })
    // Os outros aparelhos da pessoa também zeram a contagem.
    const dados = { tipo: 'lida', canal: Number(c.req.param('canal')), ate: corpo.ate }
    await tocar({ canal: canalDaPessoa(segredo, eu), dados })
    return c.json({ ok: true })
  })

  /** Reagir e fixar mudam uma mensagem que já existe, e quem está com o canal aberto busca de novo. */
  app.put('/canais/:canal/mensagens/:id/:mudanca{reacao|fixada}', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const { id, mudanca } = c.req.param()
    const reacao = mudanca === 'reacao' ? lerReacao(corpo) : null
    if (!NUMERO.test(id) || (mudanca === 'reacao' && !reacao)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_id: id }
    const { recusa, ...lugar } = reacao
      ? await banco('reagir_no_canal', { ...pedido, ...reacao })
      : await banco('fixar_no_canal', { ...pedido, p_fixar: corpo?.fixada === true })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisarNoCanal(lugar, { tipo: 'mudou', canal: lugar.canal })
    return c.json({ ok: true })
  })

  /** O texto novo. Só quem escreveu edita. */
  app.put('/canais/:canal/mensagens/:id', async (c) => {
    const texto = lerEdicao(await c.req.json().catch(() => null))
    const id = c.req.param('id')
    if (texto === null || !NUMERO.test(id)) return c.json({ erro: MENSAGEM_VAZIA }, 400)
    const { recusa, ...lugar } = await banco('editar_no_canal', { p_eu: (await c.get('conta')()).id, p_id: id, p_texto: texto })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisarNoCanal(lugar, { tipo: 'mudou', canal: lugar.canal })
    return c.json({ ok: true })
  })

  app.post('/canais/:canal/mensagens/apagar', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    if (!numeros(corpo?.ids) || corpo.ids.length === 0 || corpo.ids.length > APAGADAS_DE_UMA_VEZ) return c.json({ erro: 'Pedido inválido.' }, 400)
    const pedido = { p_eu: (await c.get('conta')()).id, p_canal: c.req.param('canal'), p_ids: corpo.ids }
    const { recusa, quantas, ...lugar } = await banco('apagar_varias', pedido)
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400)
    if (quantas > 0) await Promise.all([avisarNoCanal(lugar, { tipo: 'apagada', canal: lugar.canal }), album.faxina()])
    return c.json({ quantas })
  })

  /** Recebe todas as opções em que a pessoa vota. Sem nenhuma, tira o voto. */
  app.put('/canais/:canal/mensagens/:id/voto', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const id = c.req.param('id')
    if (!NUMERO.test(id) || !numeros(corpo?.opcoes) || corpo.opcoes.length > OPCOES_NA_ENQUETE) return c.json({ erro: 'Pedido inválido.' }, 400)
    const { recusa, ...lugar } = await banco('votar', { p_eu: (await c.get('conta')()).id, p_id: id, p_opcoes: corpo.opcoes.map((n: number) => Math.min(n, OPCOES_NA_ENQUETE)) })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    await avisarNoCanal(lugar, { tipo: 'mudou', canal: lugar.canal })
    return c.json({ ok: true })
  })

  app.get('/canais/:canal/mensagens/:id/votos/:opcao{[0-9]}', async (c) => {
    const { id, opcao } = c.req.param()
    const pessoas = NUMERO.test(id) && (await banco('ver_votos', { p_eu: (await c.get('conta')()).id, p_id: id, p_opcao: Number(opcao) }))
    return pessoas ? c.json({ pessoas }) : c.json({ erro: RECUSAS.mensagem }, 404)
  })

  app.put('/canais/:canal/mensagens/:id/encerrada', async (c) => {
    const id = c.req.param('id')
    if (!NUMERO.test(id)) return c.json({ erro: 'Pedido inválido.' }, 400)
    const { recusa, ...lugar } = await banco('encerrar_enquete', { p_eu: (await c.get('conta')()).id, p_id: id })
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, recusa === 'permissao' ? 403 : 400)
    await avisarNoCanal(lugar, { tipo: 'mudou', canal: lugar.canal })
    return c.json({ ok: true })
  })

  /** As mensagens não lidas que chamaram a pessoa, para as notificações. */
  app.get('/mencoes', async (c) => c.json({ mencoes: await banco('ver_mencoes', { p_eu: (await c.get('conta')()).id }) }))

  app.delete('/canais/:canal/mensagens/:id', async (c) => {
    const id = c.req.param('id')
    const apagada = NUMERO.test(id) && (await banco('apagar_do_canal', { p_eu: (await c.get('conta')()).id, p_id: id }))
    if (apagada) await avisarNoCanal(apagada, { tipo: 'apagada', canal: apagada.canal })
    return c.json({ ok: true })
  })

  return app
}
