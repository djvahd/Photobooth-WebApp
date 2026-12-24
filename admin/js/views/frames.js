// views/frames.js — daftar template frame: pratinjau, aktif/nonaktif, edit, hapus.
import { adminApi } from '../auth.js'
import { composeImage } from '../../../kiosk/js/compose.js'
import { el, toast, badge, emptyState, errorState, confirmDialog, skeletons } from '../ui.js'
import { openEditor } from './frame-editor.js'

const frameCache = new Map() // "id@version" → data URL

export async function loadFrameSrc(template) {
  if (!template.hasFrame) return null
  const key = `${template.id}@${template.version}`
  if (!frameCache.has(key)) {
    const frame = await adminApi('getFrame', { templateId: template.id }, { timeoutMs: 120000 })
    frameCache.set(key, frame.dataUrl)
  }
  return frameCache.get(key)
}

export function mount(root) {
  const grid = el('div', { class: 'frame-grid fade-swap' }, skeletons(4, { media: 260 }))

  root.append(
    el('header', { class: 'view-head' },
      el('div', {},
        el('h1', { text: 'Frame' }),
        el('p', { class: 'muted', text: 'Frame aktif muncul sebagai pilihan di kiosk. Kalau tidak ada yang aktif, kiosk memakai frame bawaan.' })
      ),
      el('button', { class: 'btn btn-primary', type: 'button', icon: 'plus', text: 'Tambah frame', onclick: () => openEditor(null, null, load) })
    ),
    grid
  )

  let list = []
  let activeTheme = null

  async function load() {
    try {
      const [templates, themes] = await Promise.all([
        adminApi('listTemplates'),
        adminApi('listThemes').catch(() => null) // backend lama atau gagal dimuat: daftar frame tetap tampil
      ])
      list = templates
      activeTheme = (themes && themes.items.find(t => t.id === themes.activeId)) || null
    } catch (err) {
      if (err.code !== 'unauthorized') grid.replaceChildren(errorState(err, load))
      return
    }
    grid.replaceChildren(...(list.length ? list.map(card) : [emptyState('Belum ada frame. Klik "Tambah frame" untuk mengupload PNG frame pertama.')]))
  }

  // akibatnya bagi kiosk kalau frame milik tema aktif dimatikan atau dihapus; '' = tidak ada
  function themeEffect(t) {
    if (!t.active || !activeTheme || !activeTheme.templateIds.includes(t.id)) return ''
    const styles = activeTheme.options ? activeTheme.options.styles.length : 0
    const others = list.some(x => x.active && x.id !== t.id && activeTheme.templateIds.includes(x.id))
    return `Frame ini dipakai tema aktif "${activeTheme.name}". ` + (styles || others
      ? 'Tamu tidak bisa memilihnya lagi.'
      : 'Tema itu tidak punya frame lain, jadi kiosk akan memakai semua frame aktif, atau frame bawaan.')
  }

  function card(t) {
    const img = el('img', { alt: '' })
    const thumb = el('div', { class: 'frame-thumb is-waiting' }, img)

    loadFrameSrc(t)
      .then(src => composeImage(t, [], src, { width: 260, placeholders: true, type: 'image/png' }))
      .then(dataUrl => { img.src = dataUrl })
      .catch(() => thumb.replaceChildren(el('span', { class: 'muted small', text: 'Pratinjau gagal dimuat' })))
      .finally(() => thumb.classList.remove('is-waiting'))

    return el('article', { class: `card frame-card${t.active ? '' : ' is-inactive'}` },
      thumb,
      el('div', { class: 'frame-info' },
        el('h3', { text: t.name }),
        el('div', { class: 'badges' },
          badge(`${t.config.slots.length} foto`, 'neutral'),
          t.active ? badge('Aktif', 'ok') : badge('Nonaktif', 'neutral')
        )
      ),
      el('div', { class: 'row' },
        el('button', {
          class: 'btn btn-sm btn-primary', type: 'button', icon: 'pencil-simple', text: 'Edit',
          onclick: async () => {
            try {
              openEditor(t, await loadFrameSrc(t), load, themeEffect(t))
            } catch (err) {
              toast(err.message, 'bad')
            }
          }
        }),
        el('button', { class: 'btn btn-sm btn-outline', type: 'button', text: t.active ? 'Nonaktifkan' : 'Aktifkan', onclick: () => toggle(t) }),
        el('button', { class: 'btn btn-sm btn-ghost', type: 'button', icon: 'trash', text: 'Hapus', onclick: () => remove(t) })
      )
    )
  }

  async function toggle(t) {
    const effect = themeEffect(t)
    if (effect && !await confirmDialog(`${effect} Nonaktifkan "${t.name}"?`, { okText: 'Nonaktifkan', danger: true })) return
    try {
      await adminApi('saveTemplate', { id: t.id, name: t.name, config: t.config, sortOrder: t.sortOrder, active: !t.active, baseVersion: t.version })
      toast(t.active ? 'Frame dinonaktifkan' : 'Frame diaktifkan', 'ok')
      load()
    } catch (err) {
      if (err.code === 'conflict') {
        toast('Frame ini baru saja diubah admin lain. Daftar dimuat ulang, silakan coba lagi.', 'bad')
        return load()
      }
      toast(err.message, 'bad')
    }
  }

  async function remove(t) {
    if (!await confirmDialog(`${themeEffect(t)} Hapus frame "${t.name}"? Sesi lama yang memakai frame ini tidak terpengaruh.`, { okText: 'Hapus', danger: true })) return
    try {
      await adminApi('deleteTemplate', { templateId: t.id })
      toast('Frame dihapus', 'ok')
      load()
    } catch (err) {
      toast(err.message, 'bad')
    }
  }

  load()
  return { destroy() {} }
}
