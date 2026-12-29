/**
 * As redes sociais do perfil. A conta guarda só o nome de usuário, que ninguém confirmou, e o endereço é montado aqui,
 * para o perfil nunca levar a outro site. O servidor tem a mesma lista em `redes.ts`.
 */
export const REDES = ['twitch', 'youtube', 'instagram', 'x', 'tiktok', 'discord'] as const
export type Rede = (typeof REDES)[number]
export type Redes = Partial<Record<Rede, string>>
/** Quem vê as redes no perfil. `todos` são as pessoas com conta no Kymera, e não a internet. */
export type QuemVeRedes = 'todos' | 'amigos' | 'ninguem'

interface Regra {
  nome: string
  usuario: RegExp
  /** Sites de onde dá para colar o endereço do perfil. */
  sites: string[]
  /** Falta no Discord, que não abre um perfil pelo nome. */
  endereco?: (usuario: string) => string
}

export const REGRAS: Record<Rede, Regra> = {
  twitch: { nome: 'Twitch', usuario: /^[A-Za-z0-9_]{3,25}$/, sites: ['twitch.tv'], endereco: (u) => `https://www.twitch.tv/${u}` },
  youtube: {
    nome: 'YouTube',
    usuario: /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N}_.·-]{3,30}$/u,
    sites: ['youtube.com'],
    endereco: (u) => `https://www.youtube.com/@${encodeURIComponent(u)}`
  },
  instagram: {
    nome: 'Instagram',
    usuario: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{1,30}$/,
    sites: ['instagram.com'],
    endereco: (u) => `https://www.instagram.com/${u}/`
  },
  x: { nome: 'X', usuario: /^[A-Za-z0-9_]{1,15}$/, sites: ['x.com', 'twitter.com'], endereco: (u) => `https://x.com/${u}` },
  tiktok: { nome: 'TikTok', usuario: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{2,24}$/, sites: ['tiktok.com'], endereco: (u) => `https://www.tiktok.com/@${u}` },
  discord: { nome: 'Discord', usuario: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{2,32}$/, sites: [] }
}

/** O nome de usuário no que a pessoa escreveu ou colou: `ana`, `@ana` ou o endereço do perfil. `null` se não servir. */
export function lerUsuario(rede: Rede, escrito: string): string | null {
  const { usuario, sites } = REGRAS[rede]
  let nome = escrito.trim()
  if (nome.includes('/')) {
    let url: URL
    try {
      url = new URL(/^https?:\/\//i.test(nome) ? nome : `https://${nome}`)
      nome = decodeURIComponent(url.pathname.replace(/^\/|\/$/g, ''))
    } catch {
      return null
    }
    if (!sites.some((site) => url.hostname === site || url.hostname.endsWith(`.${site}`))) return null
    // Sem a arroba, o endereço é o de um vídeo ou de um canal antigo.
    if (rede === 'youtube' && !nome.startsWith('@')) return null
  }
  nome = nome.replace(/^@/, '')
  return usuario.test(nome) ? nome : null
}

/** Só o que está na lista e serve, venha de onde vier. */
export const lerRedes = (redes: unknown): Redes =>
  Object.fromEntries(
    REDES.flatMap((rede) => {
      const usuario = (redes as Record<string, unknown> | null | undefined)?.[rede]
      return typeof usuario === 'string' && REGRAS[rede].usuario.test(usuario) ? [[rede, usuario]] : []
    })
  )

/** O perfil na rede, ou `null` se ela não tiver um endereço ou o nome não servir. */
export function enderecoDaRede(rede: unknown, usuario: unknown): string | null {
  if (!REDES.includes(rede as Rede) || typeof usuario !== 'string') return null
  const regra = REGRAS[rede as Rede]
  return (regra.usuario.test(usuario) && regra.endereco?.(usuario)) || null
}
