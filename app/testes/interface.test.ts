import { sep } from 'node:path'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, net: {}, protocol: {} }))
const { arquivoDaInterface } = await import('../src/main/interface')

it('entrega só o que está na pasta da interface', () => {
  const achar = (endereco: string) => arquivoDaInterface(endereco, `${sep}kymera`)?.replaceAll('\\', '/').replace(/^[A-Z]:/, '')
  expect(achar('kymera-app://app/index.html?idioma=pt')).toBe('/kymera/index.html')
  expect(achar('kymera-app://app/assets/a%20b.js')).toBe('/kymera/assets/a b.js')
  for (const fora of ['kymera-app://app/', 'kymera-app://app/..%2fkymera-fora/a', 'kymera-app://app/%2e%2e%2f%2e%2e%2fetc/passwd', 'kymera-app://outro/index.html', 'kymera-app://app/%', 'nada']) {
    expect(achar(fora), fora).toBeUndefined()
  }
})
