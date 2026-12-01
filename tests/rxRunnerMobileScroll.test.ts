import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

const source = readFileSync('src/components/RxRunner.tsx', 'utf8')
const css = source.match(/const GAME_CSS = `([\s\S]*?)`;/)![1]
const markup = source.match(/const GAME_MARKUP = `([\s\S]*?)`;/)![1]

function runnerDocument() {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div class="rx-runner-shell"><div class="runner-root"></div></div></body></html>')
  const document = dom.window.document
  document.querySelector('.runner-root')!.innerHTML = markup
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  const rules = Array.from(style.sheet!.cssRules).filter(rule => 'selectorText' in rule) as CSSStyleRule[]
  function declared(element: Element, property: string) {
    return rules.filter(rule => !rule.selectorText.includes('::') && rule.style.getPropertyValue(property) && element.matches(rule.selectorText))
      .map(rule => rule.style.getPropertyValue(property)).filter(Boolean).at(-1)
  }
  return { dom, document, rules, declared }
}

describe('Rx Runner mobile setup scrolling', () => {
  it('does not disable touch scrolling on the setup panel, its contents, or ancestors', () => {
    const { dom, document, declared } = runnerDocument()
    const startButton = document.querySelector('#start-modal button[onclick="startGame()"]')!
    for (let node: Element | null = startButton; node; node = node.parentElement) {
      expect(declared(node, 'touch-action'), `${node.tagName}#${node.id} blocks scrolling`).not.toBe('none')
    }
    expect(declared(document.getElementById('start-modal')!, 'touch-action')).toBe('pan-y')
    dom.window.close()
  })

  it('keeps the setup scroll container viewport-bounded with safe-area padding', () => {
    const { dom, document, declared } = runnerDocument()
    const panel = document.querySelector('#start-modal > .start-panel')!
    expect(declared(panel, 'overflow-y')).toBe('auto')
    expect(declared(panel, 'min-height')).toBe('0')
    expect(declared(panel, 'max-height')).toBe('calc(100dvh - var(--runner-modal-top-gap) - var(--runner-modal-bottom-gap))')
    expect(declared(panel, 'overscroll-behavior-y')).toBe('contain')
    expect(declared(panel, '-webkit-overflow-scrolling')).toBe('touch')
    const overlay = document.getElementById('start-modal')!
    expect(declared(overlay, '--runner-modal-top-gap')).toContain('safe-area-inset-top')
    expect(declared(overlay, '--runner-modal-bottom-gap')).toContain('safe-area-inset-bottom')
    // Both the Start run action and upload form remain inside the same scroller.
    expect(panel.querySelector('#runner-upload-section')).not.toBeNull()
    expect(panel.querySelector('button[onclick="startGame()"]')?.textContent).toBe('Start run')
    dom.window.close()
  })

  it('preserves swipe capture on the playfield, but not on dialog scroll areas', () => {
    const { dom, document, rules, declared } = runnerDocument()
    expect(declared(document.getElementById('game-canvas')!, 'touch-action')).toBe('none')
    const blockingRules = rules.filter(rule => rule.style.getPropertyValue('touch-action') === 'none')
    expect(blockingRules.map(rule => rule.selectorText)).toEqual(['#game-canvas'])
    for (const id of ['pause-modal', 'deck-modal', 'gameover-modal']) {
      expect(declared(document.getElementById(id)!, 'touch-action')).toBe('pan-y')
    }
    dom.window.close()
  })
})
