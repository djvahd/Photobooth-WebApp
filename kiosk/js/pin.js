// PIN pengaturan kiosk: diterima lewat heartbeat, disimpan di perangkat, dicocokkan tanpa server.
import { hashPin } from '../../shared/pin.js'

const PIN_KEY = 'pb.kiosk.pin'         // { salt, hash }
const TRIES_KEY = 'pb.kiosk.pinTries'  // { count, until }; disimpan supaya refresh tidak mengulang jatah
const MAX_TRIES = 5
const LOCK_MS = 60 * 1000

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch (err) {
    return null
  }
}

// undefined = backend lama yang belum mengenal PIN: jangan ubah apa pun
export function storePin(pin) {
  if (pin === undefined) return
  const old = read(PIN_KEY)
  if (!pin) localStorage.removeItem(PIN_KEY)
  else localStorage.setItem(PIN_KEY, JSON.stringify(pin))
  // PIN diganti atau dihapus admin: jatah percobaan mulai dari awal
  if ((old && old.hash) !== (pin ? pin.hash : null)) localStorage.removeItem(TRIES_KEY)
}

export const pinIsSet = () => !!read(PIN_KEY)

// → 'ok' | 'wrong' | 'locked'
export async function checkPin(text) {
  const pin = read(PIN_KEY)
  if (!pin) return 'ok' // baru saja dihapus admin
  const tries = read(TRIES_KEY) || { count: 0, until: 0 }
  const left = tries.until - Date.now()
  if (left > 0 && left <= LOCK_MS) return 'locked'

  if (await hashPin(text, pin.salt) === pin.hash) {
    localStorage.removeItem(TRIES_KEY)
    return 'ok'
  }
  const locked = tries.count + 1 >= MAX_TRIES
  localStorage.setItem(TRIES_KEY, JSON.stringify(locked ? { count: 0, until: Date.now() + LOCK_MS } : { count: tries.count + 1, until: 0 }))
  return locked ? 'locked' : 'wrong'
}
