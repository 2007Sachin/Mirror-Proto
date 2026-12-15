import { describe,it,expect } from 'vitest'
import { validStagingLocation } from './neonStagingAuth'
describe('staging client origin',()=>{
 it('requires an explicit matching HTTPS origin for hosted auth',()=>{
  const loc={hostname:'stage.example.invalid',protocol:'https:',origin:'https://stage.example.invalid'}
  expect(validStagingLocation('neon-hosted-staging',loc.origin,loc)).toBe(true)
  expect(validStagingLocation('neon-hosted-staging','https://other.invalid',loc)).toBe(false)
  expect(validStagingLocation('neon-hosted-staging',loc.origin,{...loc,protocol:'http:'})).toBe(false)
  expect(validStagingLocation(undefined,loc.origin,loc)).toBe(false)
 })
})
