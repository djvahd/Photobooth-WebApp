// Identitas kiosk hasil pairing (disimpan di perangkat ini saja).
import { api, ApiError } from '../../shared/api.js'
import { PREVIEW, previewApi } from './preview.js'

const TOKEN_KEY = 'pb.kiosk.deviceToken'
const NAME_KEY = 'pb.kiosk.deviceName'

function read(key) {
  try {
    return localStorage.getItem(key)
  } catch (err) {
    return null
  }
}

export function getDevice() {
  if (PREVIEW) return { token: '', name: 'Pratinjau' }
  const token = read(TOKEN_KEY)
  return token ? { token, name: read(NAME_KEY) || 'Kiosk' } : null
}

export function setDevice(token, name) {
  if (PREVIEW) return
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(NAME_KEY, name)
}

export function clearDevice() {
  if (PREVIEW) return
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(NAME_KEY)
}

// panggil API sebagai kiosk ini
export async function kioskApi(action, body = {}, opts) {
  if (PREVIEW) return previewApi(action, body, opts)
  const token = read(TOKEN_KEY) || ''
  try {
    return await api(action, Object.assign({}, body, { deviceToken: token }), opts)
  } catch (err) {
    // di-pairing ulang saat request berjalan: yang ditolak token lama, bukan yang sekarang
    if (err.code === 'unauthorized' && token !== (read(TOKEN_KEY) || '')) {
      throw new ApiError('stale_token', 'Kiosk baru dihubungkan ulang', true)
    }
    throw err
  }
}
