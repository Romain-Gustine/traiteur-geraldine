import { describe, expect, it } from 'vitest'
import { isPlanningRange, rangeBounds } from './planning'

describe('US5 : plages du planning', () => {
  it('aujourd’hui et demain', () => {
    expect(rangeBounds('today', '2026-11-04')).toEqual({ from: '2026-11-04', to: '2026-11-04' })
    expect(rangeBounds('tomorrow', '2026-11-30')).toEqual({ from: '2026-12-01', to: '2026-12-01' })
  })
  it('la semaine va du lundi au dimanche', () => {
    expect(rangeBounds('week', '2026-11-04')).toEqual({ from: '2026-11-02', to: '2026-11-08' }) // mercredi
    expect(rangeBounds('week', '2026-11-08')).toEqual({ from: '2026-11-02', to: '2026-11-08' }) // dimanche
  })
  it('reconnaît les plages valides', () => {
    expect(isPlanningRange('week')).toBe(true)
    expect(isPlanningRange('hier')).toBe(false)
  })
})
