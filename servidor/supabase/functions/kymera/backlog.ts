import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, limparTexto, UUID, type Variaveis } from './contas.ts'
import { NUMERO } from './conversas.ts'

const SITUACOES = ['quero', 'jogando', 'zerei', 'platinei', 'pausei', 'larguei']
const LETRAS_NO_BACKLOG = 2000
const DIA_MS = 24 * 60 * 60_000

/** Um dia que existe, de 1970 até amanhã, porque o dia já pode ter virado onde a pessoa está. */
function lerDia(valor: unknown): string | null {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null
  const dia = new Date(`${valor}T00:00:00Z`)
  if (Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== valor) return null
  return dia.getTime() >= 0 && dia.getTime() <= Date.now() + DIA_MS ? valor : null
}

/** O backlog de jogos do perfil: o que cada pessoa registra e o que os amigos dela leem. */
export function rotasDoBacklog(banco: Banco) {
  const app = new Hono<{ Variables: Variaveis }>()

  const ver = async (eu: string, dono: string, { situacao, pular }: Record<string, string | undefined>) =>
    banco('ver_backlog', {
      p_eu: eu,
      p_dono: dono,
      p_situacao: SITUACOES.includes(situacao ?? '') ? situacao : null,
      p_pular: /^\d{1,6}$/.test(pular ?? '') ? Number(pular) : 0
    })

  app.get('/backlog', async (c) => {
    const eu = (await c.get('conta')()).id
    return c.json(await ver(eu, eu, c.req.query()))
  })

  app.get('/amigos/:id/backlog', async (c) => {
    const id = c.req.param('id')
    const eu = (await c.get('conta')()).id
    if (!UUID.test(id)) return c.json({ erro: 'Esse perfil só aparece para amigos.' }, 404)
    return c.json(await ver(eu, id, c.req.query()))
  })

  app.on(['POST', 'PUT'], ['/backlog', '/backlog/:id'], async (c) => {
    const id = c.req.param('id')
    if ((c.req.method === 'PUT') !== (id !== undefined && NUMERO.test(id))) return c.json({ erro: 'Esse registro não existe mais.' }, 404)
    const corpo: any = await c.req.json().catch(() => null)
    const jogo = limpar(corpo?.jogo, 120)
    if (!jogo) return c.json({ erro: 'Escolha um jogo.' }, 400)
    if (!SITUACOES.includes(corpo.situacao)) return c.json({ erro: 'Escolha a situação do jogo.' }, 400)
    const dia = lerDia(corpo.dia)
    if (!dia) return c.json({ erro: 'Escolha um dia até hoje.' }, 400)
    const recusa = await banco('escrever_no_backlog', {
      p_eu: (await c.get('conta')()).id,
      p_id: id ?? null,
      p_jogo: jogo,
      p_steam: typeof corpo.appId === 'string' && /^[1-9]\d{0,9}$/.test(corpo.appId) ? corpo.appId : null,
      p_situacao: corpo.situacao,
      p_texto: limparTexto(corpo.texto, LETRAS_NO_BACKLOG),
      p_spoiler: corpo.spoiler === true,
      p_dia: dia
    })
    if (recusa === 'limite') return c.json({ erro: 'O backlog chegou ao limite de 5.000 registros.' }, 400)
    if (recusa) return c.json({ erro: 'Esse registro não existe mais.' }, 404)
    return c.json({ ok: true })
  })

  app.delete('/backlog/:id', async (c) => {
    const id = c.req.param('id')
    const apagado = NUMERO.test(id) && (await banco('apagar_do_backlog', { p_eu: (await c.get('conta')()).id, p_id: id }))
    return apagado ? c.json({ ok: true }) : c.json({ erro: 'Esse registro não existe mais.' }, 404)
  })

  return app
}
