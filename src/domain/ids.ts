/** 32-bit FNV-1a, enough to keep slugified ids from colliding. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** Deterministic record id for an endpoint, so rescans update the same row. */
export function findingIdFor(endpointKey: string): string {
  const key = endpointKey.toLowerCase()
  const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
  return `ep-${slug}-${fnv1a(key)}`
}
