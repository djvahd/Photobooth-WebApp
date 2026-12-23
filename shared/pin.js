// PIN pengaturan kiosk. Yang dikirim dan disimpan hanya hasil acakannya: admin menghitungnya di browser,
// dan kiosk mencocokkannya sendiri supaya tetap berlaku saat offline.
const ITERATIONS = 300000 // sengaja lambat, supaya PIN pendek tidak mudah ditebak dari hasil acakannya

export const PIN_PATTERN = /^\d{4,8}$/

const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')

export async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITERATIONS }, key, 256)
  return toHex(new Uint8Array(bits))
}

// → { salt, hash } untuk saveSettings
export async function makePin(pin) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)))
  return { salt, hash: await hashPin(pin, salt) }
}
