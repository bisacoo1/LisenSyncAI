import { useEffect, useId, useMemo, useState } from 'react'
import drHootSvg from '@/assets/mascot/dr-hoot.svg?raw'
import outfitBarong from '@/assets/mascot/catalog/outfit_barong.png'
import propRphPin from '@/assets/mascot/catalog/prop_rph_pin.png'
import headSablay from '@/assets/mascot/catalog/head_sablay.png'
import outfitScrubs from '@/assets/mascot/catalog/outfit_scrubs.png'
import outfitCleanroom from '@/assets/mascot/catalog/outfit_cleanroom.png'
import propMongoPencil from '@/assets/mascot/catalog/prop_mongo_pencil.png'
import propTranses from '@/assets/mascot/catalog/prop_transes.png'

const MASCOT_OUTFIT_STORAGE_KEY = 'pharmora-mascot-outfit'
const MASCOT_OUTFIT_CHANGE_EVENT = 'pharmora-mascot-outfit-change'
const MASCOT_LAYERS_STORAGE_KEY = 'pharmora-mascot-layers'
const MASCOT_LAYERS_CHANGE_EVENT = 'pharmora-mascot-layers-change'

export type MascotOutfit = 'lab-gown' | 'scrubs' | 'community-polo' | 'navy-scrubs' | 'bunny-suit' | 'barong' | 'none'
export type MascotProp = 'clipboard' | 'mortar' | 'pill-bottle' | 'flask' | 'transcript' | 'spanish-latte' | 'lucky-pencil' | 'none'
export type MascotPlumage = 'chestnut' | 'dark-umber' | 'tawny' | 'snowy'

export interface MascotLayerSettings {
  outfit: MascotOutfit
  prop: MascotProp
  hasStethoscope: boolean
  hasRegalia: boolean
  hasMedallion: boolean
  hasCleanroomHood: boolean
  plumage: MascotPlumage
}

const DEFAULT_MASCOT_LAYERS: MascotLayerSettings = {
  outfit: 'lab-gown',
  prop: 'clipboard',
  hasStethoscope: true,
  hasRegalia: false,
  hasMedallion: false,
  hasCleanroomHood: false,
  plumage: 'chestnut',
}

function isMascotOutfit(value: unknown): value is MascotOutfit {
  return value === 'lab-gown'
    || value === 'scrubs'
    || value === 'community-polo'
    || value === 'navy-scrubs'
    || value === 'bunny-suit'
    || value === 'barong'
    || value === 'none'
}

function isMascotProp(value: unknown): value is MascotProp {
  return value === 'clipboard'
    || value === 'mortar'
    || value === 'pill-bottle'
    || value === 'flask'
    || value === 'transcript'
    || value === 'spanish-latte'
    || value === 'lucky-pencil'
    || value === 'none'
}

function isMascotPlumage(value: unknown): value is MascotPlumage {
  return value === 'chestnut' || value === 'dark-umber' || value === 'tawny' || value === 'snowy'
}

function normalizeMascotLayerSettings(value: unknown): MascotLayerSettings {
  if (!value || typeof value !== 'object') return DEFAULT_MASCOT_LAYERS
  const settings = value as Partial<MascotLayerSettings>
  if (!isMascotOutfit(settings.outfit) || !isMascotProp(settings.prop) || typeof settings.hasStethoscope !== 'boolean') {
    return DEFAULT_MASCOT_LAYERS
  }
  return {
    outfit: settings.outfit,
    prop: settings.prop,
    hasStethoscope: settings.hasStethoscope,
    hasRegalia: settings.hasRegalia === true,
    hasMedallion: settings.hasMedallion === true,
    hasCleanroomHood: settings.hasCleanroomHood === true,
    plumage: isMascotPlumage(settings.plumage) ? settings.plumage : 'chestnut',
  }
}

function readMascotLayerSettings(): MascotLayerSettings {
  try {
    const stored = localStorage.getItem(MASCOT_LAYERS_STORAGE_KEY)
    if (!stored) return DEFAULT_MASCOT_LAYERS
    const value: unknown = JSON.parse(stored)
    return normalizeMascotLayerSettings(value)
  } catch {
    return DEFAULT_MASCOT_LAYERS
  }
}

export function setMascotLayerSettings(settings: MascotLayerSettings) {
  try {
    localStorage.setItem(MASCOT_LAYERS_STORAGE_KEY, JSON.stringify(settings))
  } catch (error) {
    console.error('Could not save Dr. Hoot’s outfit settings.', error)
  }
  window.dispatchEvent(new CustomEvent(MASCOT_LAYERS_CHANGE_EVENT, { detail: settings }))
}

export function useMascotLayerSettings() {
  const [settings, setSettings] = useState(readMascotLayerSettings)

  useEffect(() => {
    const syncSettings = () => setSettings(readMascotLayerSettings())
    const onCustomChange = (event: Event) => {
      const value = (event as CustomEvent<unknown>).detail
      setSettings(normalizeMascotLayerSettings(value))
    }

    window.addEventListener('storage', syncSettings)
    window.addEventListener(MASCOT_LAYERS_CHANGE_EVENT, onCustomChange)
    return () => {
      window.removeEventListener('storage', syncSettings)
      window.removeEventListener(MASCOT_LAYERS_CHANGE_EVENT, onCustomChange)
    }
  }, [])

  return settings
}

const EQUIPPED_OUTFIT_IMAGES: Record<string, string> = {
  outfit_barong: outfitBarong,
  prop_rph_pin: propRphPin,
  head_sablay: headSablay,
  outfit_scrubs: outfitScrubs,
  outfit_cleanroom: outfitCleanroom,
  prop_mongo_pencil: propMongoPencil,
  prop_transes: propTranses,
}

export function setEquippedMascotOutfit(outfitId: string) {
  try {
    localStorage.setItem(MASCOT_OUTFIT_STORAGE_KEY, outfitId)
  } catch {
    return
  }
  window.dispatchEvent(new CustomEvent(MASCOT_OUTFIT_CHANGE_EVENT, { detail: outfitId }))
}

export function useEquippedMascotOutfit() {
  const [outfitId, setOutfitId] = useState(() => {
    try {
      return localStorage.getItem(MASCOT_OUTFIT_STORAGE_KEY) || 'none'
    } catch {
      return 'none'
    }
  })

  useEffect(() => {
    const syncOutfit = () => {
      try {
        setOutfitId(localStorage.getItem(MASCOT_OUTFIT_STORAGE_KEY) || 'none')
      } catch {
        setOutfitId('none')
      }
    }
    const onCustomChange = (event: Event) => {
      setOutfitId((event as CustomEvent<string>).detail || 'none')
    }

    window.addEventListener('storage', syncOutfit)
    window.addEventListener(MASCOT_OUTFIT_CHANGE_EVENT, onCustomChange)
    return () => {
      window.removeEventListener('storage', syncOutfit)
      window.removeEventListener(MASCOT_OUTFIT_CHANGE_EVENT, onCustomChange)
    }
  }, [])

  return outfitId
}

export function MascotOutfitOverlay({ className = '' }: { className?: string }) {
  const outfitId = useEquippedMascotOutfit()
  const image = EQUIPPED_OUTFIT_IMAGES[outfitId]
  if (!image) return null

  return (
    <img
      className={`mascot-equipped-outfit mascot-equipped-outfit--${outfitId} ${className}`.trim()}
      src={image}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  )
}

/**
 * Mascot: Dr. Hoot — the Pharmora AI pharmacist owl.
 * The face of the text-to-speech (read-aloud) feature in Practice Mode.
 *
 * Visual rules
 * - Clothing and pharmacy props are separate SVG layers shared across the app.
 * - Speaking uses the SVG's beak, wing, and sound-wave animation.
 * - Decorative unless it is the only label on a control.
 */

export const MASCOT_NAME = 'Dr. Hoot'

export type TtsMascotVariant = 'auto' | 'round' | 'square' | 'speaking' | 'idle'

type Props = {
  size?: number
  variant?: TtsMascotVariant
  /** Visually indicates TTS is currently playing (adds a cyan pulse ring). */
  speaking?: boolean
  reaction?: 'laughing'
  outfit?: MascotOutfit
  prop?: MascotProp
  hasStethoscope?: boolean
  hasRegalia?: boolean
  hasMedallion?: boolean
  hasCleanroomHood?: boolean
  plumage?: MascotPlumage
  /** Explicitly overrides the system reduced-motion preference when provided. */
  motionEnabled?: boolean
  /** Accessible label; omit for purely decorative placements. */
  label?: string
  className?: string
  style?: React.CSSProperties
}

export function TtsMascot({
  size = 96,
  variant = 'auto',
  speaking: isSpeaking = false,
  reaction,
  outfit,
  prop,
  hasStethoscope,
  hasRegalia,
  hasMedallion,
  hasCleanroomHood,
  plumage,
  motionEnabled,
  label,
  className,
  style,
}: Props) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const layerSettings = useMascotLayerSettings()
  const resolved: TtsMascotVariant =
    variant === 'auto' ? (size <= 160 ? 'round' : 'speaking') : variant
  const width =
    resolved === 'speaking' ? size * 1.25 : size
  const shouldAnimate = motionEnabled ?? true
  const isLaughing = reaction === 'laughing' && !isSpeaking
  const selectedOutfit = outfit ?? layerSettings.outfit
  const selectedProp = prop ?? layerSettings.prop
  const selectedStethoscope = hasStethoscope ?? layerSettings.hasStethoscope
  const selectedRegalia = hasRegalia ?? layerSettings.hasRegalia
  const selectedMedallion = hasMedallion ?? layerSettings.hasMedallion
  const selectedCleanroomHood = hasCleanroomHood ?? layerSettings.hasCleanroomHood
  const selectedPlumage = plumage ?? layerSettings.plumage
  const svgMarkup = useMemo(() => {
    const viewBox = resolved === 'round' ? '72 0 256 260' : '0 0 400 420'
    const root = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" class="owl-svg${isSpeaking ? ' is-speaking' : ''}${shouldAnimate ? '' : ' no-motion'}" data-outfit="${selectedOutfit}" data-prop="${selectedProp}" data-stethoscope="${selectedStethoscope}" data-regalia="${selectedRegalia}" data-medallion="${selectedMedallion}" data-cleanroom-hood="${selectedCleanroomHood}" data-plumage="${selectedPlumage}" aria-hidden="true" focusable="false">`

    return drHootSvg
      .replace(/\bid="([^"]+)"/g, `id="dr-hoot-${instanceId}-$1"`)
      .replace(/url\(#([^)]+)\)/g, `url(#dr-hoot-${instanceId}-$1)`)
      .replace(/<svg\b[^>]*>/, root)
  }, [instanceId, isSpeaking, resolved, selectedOutfit, selectedProp, selectedStethoscope, selectedRegalia, selectedMedallion, selectedCleanroomHood, selectedPlumage, shouldAnimate])

  return (
    <span
      className={[
        'tts-mascot',
        `tts-mascot--${resolved}`,
        isSpeaking ? 'is-speaking' : '',
        isLaughing ? 'is-laughing' : '',
        shouldAnimate ? 'is-motion-enabled' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ width, ...style }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className="dr-hoot-mascot" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
      <MascotOutfitOverlay />
    </span>
  )
}

/**
 * Drop-in button label for a "Read aloud" / "Listen" control.
 * Use inside an existing <Button> or as the trigger for practice-mode TTS.
 */
export function TtsListenButtonContent({
  playing = false,
  idleText = 'Read aloud',
  playingText = 'Reading aloud…',
}: {
  playing?: boolean
  idleText?: string
  playingText?: string
}) {
  return (
    <>
      <TtsMascot size={24} variant="round" speaking={playing} />
      <span>{playing ? playingText : idleText}</span>
    </>
  )
}
