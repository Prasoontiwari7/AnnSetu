const CLOSE_ANIMATION_MS = 200

export function openModal(ref) {
  const dlg = ref.current
  if (!dlg || dlg.open) return
  dlg.classList.remove('is-closing')
  dlg.showModal()
}

export function closeModal(ref, onClosed) {
  const dlg = ref.current
  if (!dlg || !dlg.open || dlg.classList.contains('is-closing')) return
  dlg.classList.add('is-closing')
  window.setTimeout(() => {
    dlg.classList.remove('is-closing')
    if (dlg.open) dlg.close()
    onClosed?.()
  }, CLOSE_ANIMATION_MS)
}