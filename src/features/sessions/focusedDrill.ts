/** Offer a drill only when the question or quoted evidence identifies one unambiguous SQL skill. */
export function focusedDrill(question: string, quote: string): { id: string; label: string } | null {
  const text = `${question} ${quote}`
  const join = /\b(?:sql\s+joins?|(?:inner|left|right|full|cross)\s+join|join(?:ed|ing|s)?\s+(?:tables?|sessions?|orders?|rows?|data|datasets?))\b/i.test(text)
  const group = /\bgroup(?:ed|ing)?\s+by\b/i.test(text)
  if (join === group) return null
  return join ? { id: 'sql-big-orders', label: 'Practise a related SQL join' } : { id: 'sql-orders-by-status', label: 'Practise a related GROUP BY' }
}
