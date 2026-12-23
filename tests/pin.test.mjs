// Tes PIN pengaturan kiosk: dari admin (shared/pin.js) lewat backend sampai dicocokkan di kiosk (kiosk/js/pin.js).
import { createRequire } from 'node:module'
const { store, gas, call } = createRequire(import.meta.url)('./gas-mock.js')

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const local = new Map()
globalThis.localStorage = { getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, String(v)), removeItem: k => local.delete(k) }
const realNow = Date.now
let now = realNow()
const useClock = () => { Date.now = () => now }

const { makePin, PIN_PATTERN } = await import('../shared/pin.js')
const { storePin, pinIsSet, checkPin } = await import('../kiosk/js/pin.js')

gas.setup()
store.props.ADMIN_PASSWORD = 'tes'
const adminToken = call('adminLogin', { password: 'tes' }).data.adminToken
const save = settings => call('saveSettings', { adminToken, settings })
const { deviceToken } = call('pairDevice', { code: call('createPairingCode', { adminToken }).data.code }).data
const beat = () => call('heartbeat', { deviceToken, info: {} }).data.config.pin

check('tanpa PIN → pengaturan terbuka', beat() === null && (storePin(beat()), !pinIsSet()) && await checkPin('') === 'ok')
check('bentuk PIN', PIN_PATTERN.test('0042') && !PIN_PATTERN.test('123') && !PIN_PATTERN.test('12a4') && !PIN_PATTERN.test('123456789'))

const pin = await makePin('4821')
const saved = save({ kioskPin: pin })
const seen = JSON.stringify([saved, call('getSettings', { adminToken }), store.logs, store.props])
check('admin hanya tahu PIN terpasang; PIN asli tidak ada di balasan, log, atau penyimpanan', saved.data.kioskPinSet === true && !('kioskPin' in saved.data) && !JSON.stringify(call('getSettings', { adminToken })).includes(pin.hash) && !/"4821"/.test(seen))
check('PIN yang sama menghasilkan acakan berbeda', (await makePin('4821')).hash !== pin.hash)
check('admin versi lama menyimpan pengaturan → PIN tetap', save({ autoPrint: true, autoPrintCopies: 2 }).data.kioskPinSet && beat().hash === pin.hash)
check('PIN mentah ditolak server', save({ kioskPin: { salt: 'x', hash: '4821' } }).error.code === 'invalid_input' && save({ kioskPin: '4821' }).error.code === 'invalid_input' && beat().hash === pin.hash)

storePin(beat())
check('kiosk mencocokkan PIN tanpa server', pinIsSet() && await checkPin('4821') === 'ok' && await checkPin('0000') === 'wrong' && ![...local.values()].join().includes('4821'))
storePin(undefined)
check('backend lama tidak menghapus PIN di kiosk', pinIsSet())

useClock()
await checkPin('4821')
const answers = []
for (let i = 0; i < 5; i++) answers.push(await checkPin('1111'))
check('5 kali salah → terkunci, PIN benar pun menunggu', answers.join() === 'wrong,wrong,wrong,wrong,locked' && await checkPin('4821') === 'locked', answers.join())
now += 61 * 1000
check('setelah 1 menit bisa dicoba lagi', await checkPin('4821') === 'ok')
for (let i = 0; i < 5; i++) await checkPin('1111')
save({ kioskPin: await makePin('77777777') })
storePin(beat())
check('lupa PIN → PIN baru dari admin langsung berlaku', await checkPin('77777777') === 'ok' && await checkPin('4821') === 'wrong')
save({ kioskPin: null })
storePin(beat())
check('PIN dihapus admin → terbuka lagi', !pinIsSet() && await checkPin('') === 'ok' && call('getSettings', { adminToken }).data.kioskPinSet === false)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (pin)`)
process.exit(fails.length ? 1 : 0)
