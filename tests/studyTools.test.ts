import { describe, expect, it } from 'vitest'
import { evaluateBasicExpression, evaluatePrescription, evaluateScientificExpression } from '../src/lib/studyTools'

describe('study tools', () => {
  it('evaluates basic calculator expressions', () => {
    expect(evaluateBasicExpression('(12 + 8) × 2')).toBe(40)
  })

  it('rejects unsupported calculator syntax', () => {
    expect(() => evaluateBasicExpression('Math.sqrt(4)')).toThrow()
  })

  it('evaluates supported scientific calculator expressions', () => {
    expect(evaluateScientificExpression('sqrt(81)')).toBe(9)
    expect(evaluateScientificExpression('2^3')).toBe(8)
    expect(evaluateScientificExpression('25%')).toBe(0.25)
  })

  it('flags missing S2 license and LASA risk', () => {
    const results = evaluatePrescription({
      genericName: 'methadone',
      dangerousDrug: true,
      s2LicensePresent: false,
      displayDrugName: 'Methadone',
      lookAlikeDrug: 'Metoprolol',
      contraindications: [],
      intendedUse: 'analgesia',
    })
    expect(results.map(result => result.id)).toEqual(expect.arrayContaining(['s2', 'lasa']))
  })
})
