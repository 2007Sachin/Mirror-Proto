import { beforeAll, expect, it } from 'vitest'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { subscriptionProblems, subscriptionSeed } from './subscriptionPack'

let SQL: SqlJsStatic
beforeAll(async () => { SQL = await initSqlJs() })
const expected = [
  [['I01'],['I02'],['I03'],['I04'],['I05'],['I06'],['I07']],
  [['card',3,2],['wallet',4,3]],
  [['control','card',2,1,0.5],['control','wallet',2,1,0.5],['pilot','card',3,1,0.333],['pilot','wallet',2,1,0.5]],
]
it.each(subscriptionProblems.map((question,i) => ({question,i})))('executes $question.title against known outputs', ({question,i}) => {
  const db = new SQL.Database()
  try {
    db.run(subscriptionSeed)
    expect(db.exec(question.solution)[0].values).toEqual(expected[i])
  } finally { db.close() }
})
it('does not treat an additional replay or a successful but immature invoice as an additional recovered invoice', () => {
  const db = new SQL.Database()
  try {
    db.run(subscriptionSeed)
    db.run(`
      INSERT INTO billing_events VALUES (26,'P01','I01','payment_succeeded','2026-11-02 09:00:00');
      INSERT INTO billing_invoices VALUES ('I13','A13','wallet','pilot');
      INSERT INTO billing_events VALUES (27,'F13','I13','payment_failed','2026-11-08 08:00:00'),
                                         (28,'P13','I13','payment_succeeded','2026-11-08 10:00:00');
    `)
    expect(db.exec(subscriptionProblems[2].solution)[0].values).toEqual(expected[2])
  } finally { db.close() }
})
