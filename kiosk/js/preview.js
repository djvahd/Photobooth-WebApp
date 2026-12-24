// Mode pratinjau: admin membuka /kiosk/?pratinjau=<id tema> untuk melihat tema yang belum diaktifkan di layar kiosk
// yang sebenarnya. Terpisah penuh dari kiosk yang mungkin dipakai tamu di browser yang sama: tidak memakai identitas
// kiosk, databasenya sendiri (db.js), tidak mengirim laporan, dan tidak menyimpan atau mengupload foto.
import { api } from '../../shared/api.js'

export const PREVIEW = new URLSearchParams(globalThis.location?.search || '').get('pratinjau') || ''

const ADMIN_TOKEN_KEY = 'pb.admin.token' // sama dengan admin/js/auth.js
const READ_ONLY = ['listThemes', 'listTemplates', 'getFrame', 'getThemeLogo', 'getSettings']

// pengganti panggilan kiosk: hanya membaca, dengan login admin di browser ini
export async function previewApi(action, body, opts) {
  if (!READ_ONLY.includes(action)) throw new Error(`Pratinjau tidak boleh memanggil ${action}`)
  const data = await api(action, Object.assign({}, body, { adminToken: localStorage.getItem(ADMIN_TOKEN_KEY) || '' }), opts)
  return action === 'listTemplates' ? data.filter(t => t.active) : data // admin juga menerima frame nonaktif
}

// → { theme, logo } dari tema yang diminta, atau null kalau temanya sudah tidak ada
export async function previewTheme() {
  const theme = (await previewApi('listThemes', {})).items.find(t => t.id === PREVIEW)
  if (!theme) return null
  const logo = theme.logoId && (await previewApi('getThemeLogo', { themeId: theme.id }).catch(() => ({}))).dataUrl
  return { theme, logo: logo || null }
}
