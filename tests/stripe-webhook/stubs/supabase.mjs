// In-memory users table, enough for the webhook's select/update calls
export const db = { users: new Map() }
function table(name) {
  const rows = db[name]
  let filter = null, op = 'select', patch = null
  const q = {
    select() { op = op === 'update' ? op : 'select'; return q },
    update(p) { op = 'update'; patch = p; return q },
    eq(col, val) { filter = [col, val]; if (op === 'update') { const r = rows.get(val); if (r) Object.assign(r, patch); return Promise.resolve({ error: null }) } return q },
    maybeSingle() { const r = rows.get(filter[1]); return Promise.resolve({ data: r ? { ...r } : null, error: null }) },
  }
  return q
}
export const createServiceClient = () => ({ from: table })
