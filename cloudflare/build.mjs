// Menyalin HANYA halaman publik ke dist/ untuk Cloudflare Pages. Jalankan: npm run build
import { cpSync, rmSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const dist = new URL('dist/', root)

rmSync(dist, { recursive: true, force: true })
for (const dir of ['kiosk', 'admin', 'download', 'galeri', 'shared']) {
  cpSync(new URL(`${dir}/`, root), new URL(`${dir}/`, dist), {
    recursive: true,
    filter: src => !src.endsWith('.stackdump')
  })
}
for (const file of ['_redirects', '_headers']) {
  cpSync(new URL(file, import.meta.url), new URL(file, dist))
}
