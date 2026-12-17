// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import FunnelLab from './FunnelLab'
import {loadFunnel, type FunnelData} from './funnelData'
vi.mock('./funnelData', async importOriginal => ({...await importOriginal<typeof import('./funnelData')>(),loadFunnel:vi.fn()}))
const fixture: FunnelData = {
  all:[{signups:200,checkouts:75,purchases:40},{signups:400,checkouts:125,purchases:60}],
  paid:[{signups:100,checkouts:25,purchases:10},{signups:300,checkouts:75,purchases:30}],
  organic:[{signups:100,checkouts:50,purchases:30},{signups:100,checkouts:50,purchases:30}],
}
afterEach(() => {cleanup(); vi.resetAllMocks()})
it('lets a candidate inspect the channel, toggle denominators and check the counterfactual', async () => {
  vi.mocked(loadFunnel).mockResolvedValue(fixture)
  render(<FunnelLab />)
  const channel = await screen.findByRole('combobox',{name:'Acquisition channel'})
  expect(screen.getByRole('status').textContent).toContain('20% bought in week 1; 15% in week 2')
  fireEvent.change(channel,{target:{value:'paid'}})
  expect(screen.getByRole('status').textContent).toContain('10% bought in week 1; 10% in week 2')
  const cells = () => within(screen.getByRole('row',{name:/Started checkout/i})).getAllByRole('cell').map(cell=>cell.textContent)
  expect(cells()).toEqual(['25','75'])
  fireEvent.change(screen.getByRole('combobox',{name:'Show stages as'}),{target:{value:'rate'}})
  expect(cells()).toEqual(['25%','25%'])
  fireEvent.click(screen.getByRole('button',{name:/what if the channel mix/i}))
  expect(screen.getByRole('button',{name:'Hide comparison'}).getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('20%',{selector:'strong'})).toBeTruthy()
})
it('recovers from a failed local engine without changing the rest of practice', async () => {
  vi.mocked(loadFunnel).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(fixture)
  render(<FunnelLab />)
  fireEvent.click(await screen.findByRole('button',{name:'Try loading again'}))
  expect(await screen.findByRole('table',{name:/All channels/})).toBeTruthy()
  expect(loadFunnel).toHaveBeenCalledTimes(2)
})
