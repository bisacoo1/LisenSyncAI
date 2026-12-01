import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { WorkspacePageHeader } from '@/components/WorkspacePageHeader'
import { Badge, Button, Card, CardContent, CardHeader, Icon, Input, Tabs, useToast } from '@/components/ui'
import { readQuestionAloud, stopMascotVoice } from '@/lib/mascotVoice'
import { evaluateBasicExpression, evaluatePrescription, readStudyBlocks, saveStudyBlocks, type StudyBlock } from '@/lib/studyTools'
import { generateDrugComparisonMatrix, aiConfigured, type GeneratedDrugMatrixRow } from '@/lib/ai'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import type { ReviewMaterial } from '@/types'

const tabs = [
  { value: 'calculator', label: 'Calculator', icon: 'calculator' },
  { value: 'rx', label: 'Rx checker', icon: 'clipboard-check' },
  { value: 'matrix', label: 'Drug matrix', icon: 'list-checks' },
  { value: 'revalida', label: 'Oral revalida', icon: 'volume-2' },
  { value: 'blocks', label: 'Block groups', icon: 'users' },
  { value: 'cheatsheets', label: 'Cheat sheets', icon: 'file-text' },
  { value: 'offline', label: 'Offline pack', icon: 'download' },
] as const

const cheatSheets = [
  { title: 'Common antidotes', icon: 'shield-check' as const, items: ['Paracetamol: N-acetylcysteine', 'Opioids: Naloxone', 'Benzodiazepines: Flumazenil', 'Warfarin: Vitamin K / PCC', 'Heparin: Protamine sulfate'] },
  { title: 'CYP450 inducers', icon: 'activity' as const, items: ['Rifampicin', 'Carbamazepine', 'Phenytoin', 'Phenobarbital', 'St. John’s wort'] },
  { title: 'CYP450 inhibitors', icon: 'shield' as const, items: ['Ketoconazole', 'Clarithromycin', 'Erythromycin', 'Amiodarone', 'Grapefruit juice'] },
  { title: 'Philippine laws', icon: 'book-open' as const, items: ['RA 10918 — Philippine Pharmacy Act', 'RA 9165 — Dangerous Drugs Act', 'RA 9711 — FDA Act', 'RA 6675 — Generics Act', 'RA 9502 — Cheaper Medicines Act'] },
]

export default function StudyToolsPage() {
  const { profile } = useAuth()
  const { addToast } = useToast()
  const [tab, setTab] = useState('calculator')
  const [expression, setExpression] = useState('')
  const [calculation, setCalculation] = useState('')
  const [rx, setRx] = useState({ genericName: '', dangerousDrug: false, s2LicensePresent: false, displayDrugName: '', lookAlikeDrug: '', contraindications: '', intendedUse: '' })
  const [rxResults, setRxResults] = useState<ReturnType<typeof evaluatePrescription>>([])
  const [topic, setTopic] = useState('Beta-Blockers')
  const [matrixHidden, setMatrixHidden] = useState(true)
  const [matrixRows, setMatrixRows] = useState<GeneratedDrugMatrixRow[]>([])
  const [matrixLoading, setMatrixLoading] = useState(false)
  const [materials, setMaterials] = useState<ReviewMaterial[]>([])
  const [matrixMaterialId, setMatrixMaterialId] = useState('')
  const [revalidaTopic, setRevalidaTopic] = useState('RA 10918')
  const [seconds, setSeconds] = useState(120)
  const [revalidaRunning, setRevalidaRunning] = useState(false)
  const [revalidaPrompt, setRevalidaPrompt] = useState('Explain one key principle of your selected topic.')
  const [blocks, setBlocks] = useState<StudyBlock[]>([])
  const [blockName, setBlockName] = useState('')
  const [offlineBusy, setOfflineBusy] = useState(false)
  const [selectedBlockId, setSelectedBlockId] = useState('')
  const [blockReviewerId, setBlockReviewerId] = useState('')

  useEffect(() => setBlocks(readStudyBlocks()), [])
  useEffect(() => {
    if (!profile) return
    let active = true
    void (async () => {
      const [blocksResult, materialsResult] = await Promise.all([
        supabase.from('study_block_members').select('block_id,role,study_blocks(id,name,owner_id,created_at)').eq('user_id', profile.id),
        supabase.from('review_materials').select('*').eq('user_id', profile.id).eq('study_track', profile.track || 'board').order('created_at', { ascending: false }),
      ])
      if (!active) return
      if (!blocksResult.error) {
        const cloudBlocks = (blocksResult.data || []).map((row: any) => ({
          id: row.study_blocks.id,
          name: row.study_blocks.name,
          members: [profile.full_name || 'Me'],
          reviewerTitles: [],
          weeklyPoints: 0,
        }))
        setBlocks(cloudBlocks)
        saveStudyBlocks(cloudBlocks)
      }
      if (!materialsResult.error) setMaterials((materialsResult.data || []) as ReviewMaterial[])
    })()
    return () => { active = false }
  }, [profile?.id])
  useEffect(() => {
    if (!revalidaRunning) return
    if (seconds <= 0) {
      setRevalidaRunning(false)
      return
    }
    const timer = window.setTimeout(() => setSeconds(value => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [revalidaRunning, seconds])
  useEffect(() => () => stopMascotVoice(), [])

  const matrix = useMemo(() => topic.toLowerCase().includes('ceph')
    ? [
      ['1st', 'Cefazolin', 'Inhibits cell-wall synthesis', 'Gram-positive', 'Allergy'],
      ['2nd', 'Cefoxitin', 'Inhibits cell-wall synthesis', 'Gram-positive + anaerobes', 'Allergy / GI effects'],
      ['3rd', 'Ceftriaxone', 'Inhibits cell-wall synthesis', 'Broad gram-negative', 'Biliary sludging'],
      ['4th', 'Cefepime', 'Inhibits cell-wall synthesis', 'Pseudomonas coverage', 'Neurotoxicity'],
    ]
    : [
      ['Selective β1', 'Metoprolol', 'β1 blockade', 'Angina, hypertension, HFrEF', 'Bradycardia / asthma caution'],
      ['Selective β1', 'Atenolol', 'β1 blockade', 'Hypertension', 'Bradycardia / renal adjustment'],
      ['Nonselective', 'Propranolol', 'β1/β2 blockade', 'Anxiety, portal hypertension', 'Asthma / hypoglycemia masking'],
      ['Mixed α/β', 'Carvedilol', 'β1/β2 + α1 blockade', 'HFrEF, hypertension', 'Orthostasis / bronchospasm'],
    ], [topic])

  function press(key: string) {
    setExpression(value => key === 'C' ? '' : key === 'back' ? value.slice(0, -1) : value + key)
  }
  function calculate() {
    try {
      setCalculation(new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(evaluateBasicExpression(expression)))
    } catch (error) {
      setCalculation(error instanceof Error ? error.message : 'Invalid expression')
    }
  }
  function checkRx(event: FormEvent) {
    event.preventDefault()
    setRxResults(evaluatePrescription({
      ...rx,
      contraindications: rx.contraindications.split(',').map(value => value.trim()).filter(Boolean),
    }))
  }
  function readRevalidaPrompt(prompt: string) {
    stopMascotVoice()
    void readQuestionAloud(prompt).catch(error => {
      addToast({ type: 'error', title: 'Dr. Hoot could not speak', message: error instanceof Error ? error.message : 'Speech playback failed.' })
    })
  }
  function startRevalida() {
    setSeconds(120)
    setRevalidaRunning(true)
    const prompt = `For ${revalidaTopic}, explain the main principle and why it matters in practice.`
    setRevalidaPrompt(prompt)
    readRevalidaPrompt(prompt)
  }
  function askWhy() {
    const prompt = `Why is that principle important for ${revalidaTopic}? Give one Philippine pharmacy example.`
    setRevalidaPrompt(prompt)
    readRevalidaPrompt(prompt)
  }
  async function createBlock(event: FormEvent) {
    event.preventDefault()
    const name = blockName.trim()
    if (!name || !profile) return
    const { data, error } = await supabase.from('study_blocks').insert({ owner_id: profile.id, name }).select().single()
    if (error) {
      addToast({ type: 'error', title: 'Could not create block', message: error.message })
      return
    }
    const blockId = data.id as string
    const memberResult = await supabase.from('study_block_members').insert({ block_id: blockId, user_id: profile.id, role: 'owner' })
    if (memberResult.error) {
      addToast({ type: 'error', title: 'Could not join block', message: memberResult.error.message })
      return
    }
    const next = [...blocks, { id: blockId, name, members: [profile.full_name || 'Me'], reviewerTitles: [], weeklyPoints: 0 }]
    setBlocks(next)
    saveStudyBlocks(next)
    setBlockName('')
  }
  async function generateMatrix() {
    const material = materials.find(item => item.id === matrixMaterialId)
    if (!material) {
      addToast({ type: 'warning', title: 'Choose a reviewer', message: 'Select an uploaded reviewer before generating the matrix.' })
      return
    }
    if (!aiConfigured()) {
      addToast({ type: 'error', title: 'AI is not configured', message: 'Set VITE_GEMINI_API_KEY to generate matrices.' })
      return
    }
    setMatrixLoading(true)
    try {
      const source = material.extracted_text
        ? { documentText: material.extracted_text }
        : { storagePath: material.file_uri || undefined, mimeType: material.mime_type || undefined }
      const rows = await generateDrugComparisonMatrix({ ...source, topic, program: profile?.board_program || 'pharmacy' })
      setMatrixRows(rows)
      setMatrixHidden(true)
      if (!rows.length) throw new Error('The AI could not identify supported drug comparisons in this reviewer.')
    } catch (error) {
      addToast({ type: 'error', title: 'Could not generate matrix', message: error instanceof Error ? error.message : 'Please try again.' })
    } finally {
      setMatrixLoading(false)
    }
  }
  async function downloadOfflinePack() {
    if (!profile) return
    setOfflineBusy(true)
    try {
      const [materials, flashcards] = await Promise.all([
        supabase.from('review_materials').select('id,title,subject,extracted_text').eq('user_id', profile.id).eq('study_track', profile.track || 'board'),
        supabase.from('flashcards').select('id,subject,front,back,next_review_at').eq('user_id', profile.id).eq('study_track', profile.track || 'board'),
      ])
      if (materials.error) throw materials.error
      if (flashcards.error) throw flashcards.error
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), materials: materials.data || [], flashcards: flashcards.data || [] }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'pharmora-offline-study-pack.json'
      link.click()
      URL.revokeObjectURL(url)
      addToast({ type: 'success', title: 'Offline pack downloaded', message: 'Import this JSON only as an archive; this build also needs a PWA service worker for app-shell offline use.' })
    } catch (error) {
      addToast({ type: 'error', title: 'Could not create pack', message: error instanceof Error ? error.message : 'Please try again.' })
    } finally {
      setOfflineBusy(false)
    }
  }
  async function mergeReviewerIntoBlock() {
    if (!profile || !selectedBlockId || !blockReviewerId) {
      addToast({ type: 'warning', title: 'Select a block and reviewer', message: 'Both selections are required.' })
      return
    }
    const { error } = await supabase.from('study_block_reviewers').insert({
      block_id: selectedBlockId,
      material_id: blockReviewerId,
      added_by: profile.id,
    })
    if (error) {
      addToast({ type: 'error', title: 'Could not merge reviewer', message: error.message })
      return
    }
    const material = materials.find(item => item.id === blockReviewerId)
    setBlocks(current => current.map(block => block.id === selectedBlockId
      ? { ...block, reviewerTitles: [...block.reviewerTitles, material?.title || 'Reviewer'] }
      : block))
    addToast({ type: 'success', title: 'Reviewer merged', message: 'The reviewer is now shared with this block.' })
  }

  return (
    <div className="container workspace-page study-tools-page">
      <WorkspacePageHeader eyebrow="PRACTICAL STUDY LAB" index="TOOLS" title={<>Pharmacy <em>study tools.</em></>} description="Clinical practice, calculations, prescription checks, recall matrices, and offline review in one workspace." />
      <Tabs tabs={[...tabs]} value={tab} onChange={setTab} variant="scrollable" ariaLabel="Study tools" className="study-tools-tabs" />
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="study-tools-panel">
        {tab === 'calculator' && (
          <Card variant="elevated" className="study-tool-card calculator-card">
            <CardHeader title="Basic clinical calculator" subtitle="Use +, -, ×, ÷, parentheses, and decimal values only." icon="calculator" />
            <CardContent>
              <output className="calculator-display" aria-live="polite"><span>{expression || '0'}</span><strong>{calculation || '—'}</strong></output>
              <div className="calculator-grid">
                {['C','(',')','back','7','8','9','÷','4','5','6','×','1','2','3','-','0','.','=','+'].map(key => (
                  <button key={key} type="button" onClick={() => key === '=' ? calculate() : press(key)} aria-label={key === 'back' ? 'Backspace' : key}>{key === 'back' ? '⌫' : key}</button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
        {tab === 'rx' && (
          <Card variant="elevated" className="study-tool-card">
            <CardHeader title="Prescription check" subtitle="Training aid—not a substitute for clinical judgment or local law review." icon="clipboard-check" />
            <CardContent>
              <form className="study-tools-form" onSubmit={checkRx}>
                <label>Generic name<Input value={rx.genericName} onChange={event => setRx(value => ({ ...value, genericName: event.target.value }))} /></label>
                <label>Display / brand name<Input value={rx.displayDrugName} onChange={event => setRx(value => ({ ...value, displayDrugName: event.target.value }))} /></label>
                <label className="study-tool-check"><input type="checkbox" checked={rx.dangerousDrug} onChange={event => setRx(value => ({ ...value, dangerousDrug: event.target.checked }))} /> Dangerous drug</label>
                <label className="study-tool-check"><input type="checkbox" checked={rx.s2LicensePresent} onChange={event => setRx(value => ({ ...value, s2LicensePresent: event.target.checked }))} /> S2 license present</label>
                <label>Look-alike drug<Input value={rx.lookAlikeDrug} onChange={event => setRx(value => ({ ...value, lookAlikeDrug: event.target.value }))} /></label>
                <label>Contraindications (comma separated)<Input value={rx.contraindications} onChange={event => setRx(value => ({ ...value, contraindications: event.target.value }))} /></label>
                <label>Intended use<Input value={rx.intendedUse} onChange={event => setRx(value => ({ ...value, intendedUse: event.target.value }))} /></label>
                <Button type="submit" leftIcon="check-circle">Check prescription</Button>
              </form>
              {rxResults.length > 0 && <div className="rx-results" aria-live="polite">{rxResults.map(result => <div key={result.id} className={`rx-result rx-result--${result.severity}`}><strong>{result.title}</strong><span>{result.detail}</span></div>)}</div>}
            </CardContent>
          </Card>
        )}
        {tab === 'matrix' && (
          <Card variant="elevated" className="study-tool-card">
            <CardHeader title="Active-recall drug matrix" subtitle="Hide answer cells, then reveal only after recall." icon="list-checks" />
            <CardContent>
              <div className="study-tools-inline"><Input aria-label="Drug topic" value={topic} onChange={event => setTopic(event.target.value)} /><Button variant="secondary" onClick={() => setMatrixHidden(value => !value)}>{matrixHidden ? 'Reveal cells' : 'Hide cells'}</Button></div>
              <div className="study-tools-inline" style={{ marginTop: 12 }}>
                <select className="study-tools-select" aria-label="Saved reviewer" value={matrixMaterialId} onChange={event => setMatrixMaterialId(event.target.value)}>
                  <option value="">Choose a saved reviewer</option>
                  {materials.map(material => <option key={material.id} value={material.id}>{material.title}</option>)}
                </select>
                <Button leftIcon="sparkles" loading={matrixLoading} onClick={() => void generateMatrix()}>Generate from reviewer</Button>
              </div>
              {matrixRows.length > 0 ? (
                <div className="study-tools-table-wrap"><table className="study-tools-table"><thead><tr><th>Class / generation</th><th>Drug</th><th>MOA</th><th>Spectrum / use</th><th>Key side effect</th><th>Contraindication</th></tr></thead><tbody>{matrixRows.map(row => <tr key={`${row.className}-${row.drugName}`}><td>{row.className}</td>{[row.drugName,row.moa,row.spectrum,row.keySideEffect,row.contraindication].map((cell,index) => <td key={index} className={matrixHidden ? 'matrix-hidden' : ''}>{matrixHidden ? '••••••' : cell}</td>)}</tr>)}</tbody></table></div>
              ) : (
                <div className="study-tools-table-wrap"><table className="study-tools-table"><thead><tr><th>Class</th><th>Drug</th><th>MOA</th><th>Spectrum / use</th><th>Key issue</th></tr></thead><tbody>{matrix.map(row => <tr key={row[1]}>{row.map((cell, index) => <td key={index} className={matrixHidden && index > 0 ? 'matrix-hidden' : ''}>{matrixHidden && index > 0 ? '••••••' : cell}</td>)}</tr>)}</tbody></table></div>
              )}
            </CardContent>
          </Card>
        )}
        {tab === 'revalida' && (
          <Card variant="elevated" className="study-tool-card">
            <CardHeader title="2-minute oral revalida" subtitle="Start the timer, answer aloud or in the text prompt, then ask a follow-up." icon="volume-2" />
            <CardContent>
              <div className="revalida-layout">
                <div><label>Reviewer topic<Input value={revalidaTopic} onChange={event => setRevalidaTopic(event.target.value)} /></label><div className="revalida-actions"><Button onClick={startRevalida} leftIcon="volume-2">Start</Button><Button variant="secondary" onClick={askWhy}>Ask “Why?”</Button><Button variant="ghost" onClick={() => { setRevalidaRunning(false); setSeconds(120); stopMascotVoice() }}>Reset</Button></div></div>
                <div className="revalida-clock"><strong>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong><span>{revalidaRunning ? 'Defense in progress' : 'Ready'}</span></div>
              </div>
              <blockquote className="revalida-prompt">{revalidaPrompt}</blockquote>
            </CardContent>
          </Card>
        )}
        {tab === 'blocks' && (
          <Card variant="elevated" className="study-tool-card">
            <CardHeader title="Block groups" subtitle="Create a class block and merge saved reviewers into it." icon="users" />
            <CardContent>
              <form className="study-tools-inline" onSubmit={createBlock}><Input aria-label="Block name" placeholder="e.g. BSPh 3-A" value={blockName} onChange={event => setBlockName(event.target.value)} /><Button type="submit" leftIcon="plus">Create block</Button></form>
              {blocks.length > 0 && <div className="study-tools-inline" style={{ marginTop: 12 }}>
                <select className="study-tools-select" aria-label="Block" value={selectedBlockId} onChange={event => setSelectedBlockId(event.target.value)}>
                  <option value="">Choose block</option>
                  {blocks.map(block => <option key={block.id} value={block.id}>{block.name}</option>)}
                </select>
                <select className="study-tools-select" aria-label="Reviewer" value={blockReviewerId} onChange={event => setBlockReviewerId(event.target.value)}>
                  <option value="">Choose reviewer</option>
                  {materials.map(material => <option key={material.id} value={material.id}>{material.title}</option>)}
                </select>
                <Button variant="secondary" leftIcon="folder-input" onClick={() => void mergeReviewerIntoBlock()}>Merge reviewer</Button>
              </div>}
              {blocks.length === 0 ? <p className="study-tools-empty">No block groups yet.</p> : <div className="block-grid">{blocks.map(block => <article key={block.id}><Badge variant="primary">{block.members.length} member</Badge><h3>{block.name}</h3><p>{block.reviewerTitles.length} merged reviewers</p><strong>{block.weeklyPoints} weekly points</strong></article>)}</div>}
            </CardContent>
          </Card>
        )}
        {tab === 'cheatsheets' && (
          <div className="cheatsheet-grid">{cheatSheets.map(sheet => <Card variant="outlined" key={sheet.title}><CardHeader title={sheet.title} icon={sheet.icon} /><CardContent><ul>{sheet.items.map(item => <li key={item}>{item}</li>)}</ul></CardContent></Card>)}</div>
        )}
        {tab === 'offline' && (
          <Card variant="elevated" className="study-tool-card">
            <CardHeader title="Offline study export" subtitle="This export preserves generated reviewer text and flashcards for later archive use." icon="download" />
            <CardContent><p>Download a JSON study pack, then keep it available on your device. Full app-shell/offline PWA caching requires a service worker and will be added separately.</p><Button leftIcon="download" loading={offlineBusy} onClick={() => void downloadOfflinePack()}>Download offline pack</Button></CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
