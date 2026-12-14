/* eslint-env browser */
const key = 'orderDraft'

// Keep the address in this tab only and discard the previous unscoped draft.
export function getOrderDraft(owner) {
  try {
    localStorage.removeItem(key)
    const draft = JSON.parse(sessionStorage.getItem(key))
    if (draft && draft.owner === owner && draft.checkoutId && Array.isArray(draft.items) && draft.items.length) {
      return draft
    }
  } catch {
    // A corrupt or inaccessible draft cannot be used for payment.
  }
  return null
}

export function saveOrderDraft(owner, order) {
  const prior = getOrderDraft(owner)
  const unchanged = prior && prior.order_table === order.order_table &&
    prior.order_AdressBill === order.order_AdressBill &&
    JSON.stringify(prior.items) === JSON.stringify(order.items)
  const checkoutId = unchanged ? prior.checkoutId : crypto.randomUUID()
  sessionStorage.setItem(key, JSON.stringify({ ...order, checkoutId, owner }))
}

export function clearOrderDraft(checkoutId) {
  try {
    const draft = sessionStorage.getItem(key)
    if (!checkoutId || (draft && JSON.parse(draft).checkoutId === checkoutId)) sessionStorage.removeItem(key)
    localStorage.removeItem(key)
  } catch {
    // Storage may have been disabled after the order was sent.
  }
}
