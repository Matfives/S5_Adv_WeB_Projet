
const STORAGE_KEY = 'orderDraft'

export function getOrderDraft() {
  const saved = localStorage.getItem(STORAGE_KEY)

  return saved ? JSON.parse(saved) : null
}

export function saveOrderDraft(draft) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
}

export function clearOrderDraft() {
  localStorage.removeItem(STORAGE_KEY)
}
