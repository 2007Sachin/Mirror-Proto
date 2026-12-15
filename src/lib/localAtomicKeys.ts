/** Local experiment only. Stores random operation IDs, never answers or tokens. */
export async function withAtomicKey<T>(storage: Storage, slot: string, send: (key: string) => Promise<T>): Promise<T> {
  const name=`mirror.local-atomic.${slot}`
  let key=storage.getItem(name)
  if (!key) { key=crypto.randomUUID(); storage.setItem(name,key) }
  const result=await send(key)
  // An unknown outcome retains the key; successful responses can be cleared.
  storage.removeItem(name)
  return result
}
