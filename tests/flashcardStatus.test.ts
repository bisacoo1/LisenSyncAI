import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const file = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

describe('new and due flashcard surfaces', () => {
  it('excludes unreviewed cards from dashboard counts and due navigation', () => {
    const dashboard = file('src/pages/DashboardPage.tsx')
    expect(dashboard.match(/\.not\('last_reviewed_at', 'is', null\)\.lte\('next_review_at'/g)).toHaveLength(2)
    expect(dashboard).toContain(".is('last_reviewed_at', null).limit(1)")
    expect(dashboard).toContain('${newCards} new flashcard')
    expect(dashboard).toContain("newCards > 0 ? 'Study new cards'")
    expect(dashboard).toContain('locked: dueCards > 0')
  })

  it('only gates practice on reviewed due cards and labels unreviewed cards New', () => {
    const practice = file('src/pages/PracticePage.tsx')
    const gate = practice.slice(practice.indexOf("void supabase.from('flashcards').select('subject')"), practice.indexOf('}, [profile?.id, profile?.track, mode'))
    expect(gate).toContain(".not('last_reviewed_at', 'is', null)")
    expect(gate).toContain(".lte('next_review_at', new Date().toISOString())")
    expect(practice).toContain('!currentCard.last_reviewed_at ? (')
    expect(practice).toContain('>New</Badge>')
  })

  it('loads due reviews before other cards so new cards cannot hide them behind the session limit', () => {
    const practice = file('src/pages/PracticePage.tsx')
    expect(practice).toContain("cardQuery().not('last_reviewed_at', 'is', null)")
    expect(practice).toContain('last_reviewed_at.is.null,next_review_at.gt.${now}')
    expect(practice).toContain('[...due, ...((otherResult?.data as Flashcard[]) || [])]')
  })
})
