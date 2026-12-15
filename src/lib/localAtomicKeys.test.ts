import { describe,it,expect } from 'vitest'
import { withAtomicKey } from './localAtomicKeys'
describe('local atomic operation keys',()=>{
 it('retains only a random key across an unknown outcome and clears after retry succeeds',async()=>{
  const values=new Map<string,string>(); const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)} as unknown as Storage
  let sent='';await expect(withAtomicKey(storage,'turn.synthetic.0',async key=>{sent=key;throw Error('response lost')})).rejects.toThrow('response lost')
  expect([...values.values()]).toEqual([sent]);expect(await withAtomicKey(storage,'turn.synthetic.0',async key=>key)).toBe(sent);expect(values.size).toBe(0)
 })
})
