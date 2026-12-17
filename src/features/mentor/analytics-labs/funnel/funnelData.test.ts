import { beforeAll, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { runFunnel, share, standardisedW2, type FunnelData } from './funnelData'

let data: FunnelData
beforeAll(async () => {
  const wasm = decodeURIComponent(new URL('../../../../../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '')
  data = runFunnel(await initSqlJs({ locateFile: () => wasm }))
})

it('aggregates all 600 individual signups once at each nested stage', () => {
  expect(data.all).toEqual([{signups:200,checkouts:75,purchases:40},{signups:400,checkouts:125,purchases:60}])
  for (const key of ['signups', 'checkouts', 'purchases'] as const) {
    for (const i of [0, 1]) expect(data.paid[i][key]+data.organic[i][key]).toBe(data.all[i][key])
  }
})
it('exposes changing mix without a within-channel drop', () => {
  const rate = (key: keyof FunnelData) => data[key].map(row => share(row.purchases,row.signups))
  expect(rate('all')).toEqual([20,15]); expect(rate('organic')).toEqual([30,30]); expect(rate('paid')).toEqual([10,10])
  expect(data.paid.map((row,i) => share(row.signups,data.all[i].signups))).toEqual([50,75])
  expect(standardisedW2(data)).toBe(20)
})
