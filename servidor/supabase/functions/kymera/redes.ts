/** As redes que cabem no perfil, com o que cada uma aceita em um nome de usuário. O aplicativo tem a mesma lista. */
const REDES: Record<string, RegExp> = {
  twitch: /^[A-Za-z0-9_]{3,25}$/,
  youtube: /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N}_.·-]{3,30}$/u,
  instagram: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{1,30}$/,
  x: /^[A-Za-z0-9_]{1,15}$/,
  tiktok: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{2,24}$/,
  discord: /^(?=.*[A-Za-z0-9_])[A-Za-z0-9_.]{2,32}$/
}

export const QUEM_VE_REDES = ['todos', 'amigos', 'ninguem'] as const
export type QuemVeRedes = (typeof QUEM_VE_REDES)[number]

/** Só nomes de usuário das redes da lista, nunca um endereço. `null` se algum não servir. */
export function lerRedes(redes: unknown): Record<string, string> | null {
  if (typeof redes !== 'object' || redes === null || Array.isArray(redes)) return null
  const pares = Object.entries(redes)
  const servem = pares.every(([rede, usuario]) => Object.hasOwn(REDES, rede) && typeof usuario === 'string' && REDES[rede]!.test(usuario))
  return servem ? Object.fromEntries(pares) : null
}
