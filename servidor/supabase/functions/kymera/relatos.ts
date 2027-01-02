import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, limparTexto, type Variaveis } from './contas.ts'
import { NUMERO } from './conversas.ts'
import { CRITICIDADES, SemIA, type Triagem } from './triagem.ts'

const LETRAS = 2000
const SITUACOES = ['novo', 'confirmado', 'corrigido', 'descartado']
/** As mesmas de `TELAS_DO_RELATO`, no aplicativo. Uma que o servidor não conhece vira `outra`. */
const TELAS = [
  'inicio', 'biblioteca', 'jogo', 'social', 'conversa', 'partidas', 'servidores', 'chamada', 'conquistas', 'saves', 'perfil',
  'backlog', 'guard', 'configuracoes', 'ajuda', 'administracao', 'overlay', 'outra'
]
const SEM_PROBLEMA = 'Esse problema não existe mais, ou foi juntado a outro. Atualize a lista.'
/** O Supabase para a função depois de 150 segundos. O que sobrar fica para o próximo relato ou para quem abrir a lista. */
const TEMPO_DA_FILA_MS = 60_000

/** Relatos de bugs de quem está na sessão, e a lista deles para quem administra. */
export function rotasDeRelatos(banco: Banco, triagem: Triagem | null, depois: (trabalho: Promise<void>) => void) {
  const app = new Hono<{ Variables: Variaveis }>()

  /** Um relato por vez, do mais antigo para o mais novo, até acabar a fila ou a IA parar de atender. */
  const triar = async (): Promise<void> => {
    if (!triagem) return
    const fim = Date.now() + TEMPO_DA_FILA_MS
    while (Date.now() < fim) {
      const relato = await banco('pegar_relato', {})
      if (!relato) return
      const { numero, vez } = relato
      try {
        const { titulo, criticidade, igualA } = await triagem(relato)
        await banco('guardar_analise', { p_numero: numero, p_vez: vez, p_titulo: titulo, p_criticidade: criticidade, p_igual_a: igualA })
      } catch (erro) {
        console.error('Triagem:', erro)
        await banco('adiar_analise', { p_numero: numero, p_vez: vez, p_conta: !(erro instanceof SemIA) })
        if (erro instanceof SemIA) return
      }
    }
  }
  const comecarTriagem = () => depois(triar().catch((erro) => console.error('Triagem:', erro)))

  app.post('/relatos', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const texto = limparTexto(corpo?.texto, LETRAS)
    if (!texto) return c.json({ erro: 'Conte o que aconteceu.' }, 400)
    const { numero, recusa } = await banco('relatar', {
      p_eu: (await c.get('conta')()).id,
      p_tela: TELAS.includes(corpo.tela) ? corpo.tela : 'outra',
      p_texto: texto,
      p_versao: limpar(corpo.versao, 20),
      p_sistema: limpar(corpo.sistema, 80)
    })
    if (recusa) return c.json({ erro: 'Você já fez 10 relatos hoje, que é o limite. Tente de novo amanhã.' }, 400)
    comecarTriagem()
    return c.json({ numero })
  })

  // `/admin/*` já passou pela conferência do papel, em `administracao.ts`.
  app.get('/admin/bugs', async (c) => {
    const criticidade = c.req.query('criticidade')
    const lista = await banco('admin_problemas', {
      p_fechados: c.req.query('fechados') === '1',
      p_criticidade: criticidade && CRITICIDADES.includes(criticidade) ? criticidade : null
    })
    comecarTriagem()
    return c.json({ ...lista, ia: triagem !== null })
  })

  app.use('/admin/bugs/:numero/*', async (c, next) => {
    if (!NUMERO.test(c.req.param('numero'))) return c.json({ erro: SEM_PROBLEMA }, 404)
    await next()
  })

  app.get('/admin/bugs/:numero/relatos', async (c) => {
    const relatos = await banco('admin_problema', { p_numero: c.req.param('numero') })
    return relatos ? c.json({ relatos }) : c.json({ erro: SEM_PROBLEMA }, 404)
  })

  /** Sem `criticidade`, ela continua como está. */
  app.put('/admin/bugs/:numero/situacao', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const criticidade = corpo?.criticidade ?? null
    if (!SITUACOES.includes(corpo?.situacao) || (criticidade !== null && !CRITICIDADES.includes(criticidade))) {
      return c.json({ erro: 'Situação inválida.' }, 400)
    }
    const mudado = await banco('admin_mudar_problema', { p_numero: c.req.param('numero'), p_situacao: corpo.situacao, p_criticidade: criticidade })
    return mudado ? c.json({ ok: true }) : c.json({ erro: SEM_PROBLEMA }, 404)
  })

  /** Passa o problema inteiro para dentro de outro. */
  app.put('/admin/bugs/:numero/igual', async (c) => {
    const corpo: any = await c.req.json().catch(() => null)
    const com = String(corpo?.com ?? '')
    const juntado = NUMERO.test(com) && (await banco('juntar_problemas', { p_numero: c.req.param('numero'), p_com: com }))
    return juntado ? c.json({ ok: true }) : c.json({ erro: 'Só dá para juntar dois problemas abertos. Atualize a lista.' }, 409)
  })

  app.delete('/admin/bugs/:numero/igual', async (c) => {
    const separado = await banco('admin_separar_relato', { p_numero: c.req.param('numero') })
    return separado ? c.json({ ok: true }) : c.json({ erro: SEM_PROBLEMA }, 404)
  })

  app.post('/admin/bugs/:numero/analise', async (c) => {
    if (!(await banco('admin_analisar_relato', { p_numero: c.req.param('numero') }))) return c.json({ erro: SEM_PROBLEMA }, 404)
    comecarTriagem()
    return c.json({ ok: true })
  })

  return app
}
