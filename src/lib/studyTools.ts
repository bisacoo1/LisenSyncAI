export interface RxCheckResult {
  id: string
  severity: 'danger' | 'warning' | 'ok'
  title: string
  detail: string
}

export function evaluatePrescription(input: {
  genericName: string
  dangerousDrug: boolean
  s2LicensePresent: boolean
  displayDrugName: string
  lookAlikeDrug?: string
  contraindications: string[]
  intendedUse: string
}): RxCheckResult[] {
  const results: RxCheckResult[] = []
  if (!input.genericName.trim()) {
    results.push({ id: 'generic', severity: 'warning', title: 'Generic name missing', detail: 'Complete generic prescribing is required by the Generics Act.' })
  }
  if (input.dangerousDrug && !input.s2LicensePresent) {
    results.push({ id: 's2', severity: 'danger', title: 'S2 license missing', detail: 'A valid S2 license is required before dispensing dangerous drugs under RA 9165.' })
  }
  if (input.lookAlikeDrug?.trim()) {
    results.push({ id: 'lasa', severity: 'warning', title: 'LASA confirmation needed', detail: `Verify ${input.displayDrugName || input.genericName} against ${input.lookAlikeDrug}; use tall-man lettering and confirm the prescriber.'` })
  }
  for (const contraindication of input.contraindications.filter(Boolean)) {
    results.push({ id: `contra-${contraindication}`, severity: 'danger', title: 'Contraindication reported', detail: `${contraindication} conflicts with ${input.intendedUse || 'the proposed therapy'}; refer to the prescriber before dispensing.` })
  }
  if (results.length === 0) {
    results.push({ id: 'clear', severity: 'ok', title: 'No prompt-level flags', detail: 'Complete final pharmacist verification and counseling.' })
  }
  return results
}

export function evaluateBasicExpression(expression: string): number {
  const sanitized = expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s/g, '')
  if (!/^[-+*/().0-9]+$/.test(sanitized)) throw new Error('Use numbers and +, -, ×, ÷, (, ) only.')
  // ponytail: calculator-only arithmetic, no function parsing; upgrade to a parser if scientific functions are added
  const fn = Function(`"use strict"; return (${sanitized})`) as () => number
  const value = fn()
  if (!Number.isFinite(value)) throw new Error('The result is not finite.')
  return value
}

export function evaluateScientificExpression(expression: string): number {
  let sanitized = expression
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi')
    .replace(/\^/g, '**')
    .replace(/%/g, '/100')
    .replace(/\s/g, '')

  if (!/^[a-zA-Z0-9+\-*/().]+$/.test(sanitized)) {
    throw new Error('Use only supported calculator keys.')
  }

  sanitized = sanitized
    .replace(/\bpi\b/g, 'Math.PI')
    .replace(/\be\b/g, 'Math.E')
    .replace(/\bsqrt\b/g, 'Math.sqrt')
    .replace(/\bsin\b/g, 'Math.sin')
    .replace(/\bcos\b/g, 'Math.cos')
    .replace(/\btan\b/g, 'Math.tan')
    .replace(/\blog\b/g, 'Math.log10')
    .replace(/\bln\b/g, 'Math.log')
    .replace(/\babs\b/g, 'Math.abs')
    .replace(/\bexp\b/g, 'Math.exp')

  const executableParts = sanitized.replace(/Math\.(?:PI|E|sqrt|sin|cos|tan|log10|log|abs|exp)/g, '')
  if (!/^[-+*/().0-9\s]+$/.test(executableParts)) {
    throw new Error('Use only supported calculator keys.')
  }

  const value = Function(`"use strict"; return (${sanitized})`) as () => number
  const result = value()
  if (!Number.isFinite(result)) throw new Error('The result is not finite.')
  return result
}

export interface StudyBlock {
  id: string
  name: string
  members: string[]
  reviewerTitles: string[]
  weeklyPoints: number
}

export function readStudyBlocks(): StudyBlock[] {
  try {
    const value = JSON.parse(localStorage.getItem('pharmora-study-blocks') || '[]')
    return Array.isArray(value) ? value as StudyBlock[] : []
  } catch {
    return []
  }
}

export function saveStudyBlocks(blocks: StudyBlock[]) {
  localStorage.setItem('pharmora-study-blocks', JSON.stringify(blocks))
}
