import { expect, it } from 'vitest'
import { focusedDrill } from './focusedDrill'
it('offers only a specifically identified and unambiguous skill', () => {
  expect(focusedDrill('How did you join sessions to orders?', 'I joined sessions to orders.')).toMatchObject({ id: 'sql-big-orders' })
  expect(focusedDrill('How did you use GROUP BY?', 'I grouped by status.')).toMatchObject({ id: 'sql-orders-by-status' })
  expect(focusedDrill('How did you use SQL?', 'I wrote a query.')).toBeNull()
  expect(focusedDrill('How did you join the team?', 'I joined the team.')).toBeNull()
  expect(focusedDrill('How did you join tables and GROUP BY status?', 'I joined tables.')).toBeNull()
})
