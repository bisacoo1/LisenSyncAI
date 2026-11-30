# Dr. Hoot — Pharmora AI Mascot

**Character:** Dr. Hoot, the pharmacy-study owl used across Pharmora AI.
**Feature:** study companion, navigation helper, and text-to-speech guide.
**Style:** layered, richly shaded vector illustration with warm plumage and expressive motion.

---

## 1. The idea

Dr. Hoot is a warm brown owl with big amber eyes and clear pharmacy details:

| Element | Why it's there |
| --- | --- |
| **Lab gown, scrubs, Community Rx polo, navy scrubs, cleanroom suit, or barong** | Signals pharmacy practice and can be changed independently |
| **Clipboard, mortar and pestle, pill bottle, flask, transcript stack, iced latte, or Lucky Mongo pencil** | Makes the mascot useful across pharmacy-study contexts |
| **Graduation regalia, RPh medallion, or cleanroom hood** | Adds mix-and-match accessories for study milestones and settings |
| **Four plumage palettes** | Lets learners personalize Dr. Hoot without changing his shape |
| **Animated beak, gesture wing, and sound waves** | Shows when Dr. Hoot is speaking |
| **Chestnut plumage, cream face disks, and amber eyes** | Keeps the character warm, recognizable, and readable at small sizes |

The canonical asset is `src/assets/mascot/dr-hoot.svg`. It keeps clothing, props, stethoscope, plumage, and speaking animation as separate, editable SVG layers.

## 2. Personality

Warm, encouraging, and knowledgeable. Dr. Hoot helps learners practice without acting as a grader or replacing authoritative pharmacy references.
Voice-tone: concise, calm, and supportive.

## 3. Naming

The mascot's name is **Dr. Hoot**. Keep the Pharmora AI product name unchanged.

## 4. Palette

| Role | Hex | Use |
| --- | --- | --- |
| Dark plumage | `#451A03` | Owl outlines and deep feather shadows |
| Chestnut | `#78350F` | Main feather tone |
| Warm brown | `#B45309` | Feather highlights |
| Cream | `#FEF3C7` | Face disks and belly |
| Beak amber | `#FBBF24` | Beak and feet |
| Pharmacy teal | `#0F766E` | Scrubs and selected pharmacy details |

Use the established Pharmora UI palette around the illustration; the mascot's colors belong to its own art layers.

## 5. Asset inventory

```
src/assets/mascot/dr-hoot.svg         canonical, layered mascot used across the app
assets/mascot/
├─ preview/index.html               Dr. Hoot reference sheet using the layered SVG
├─ pharmacy-tts-mascot-*.png        retained flattened legacy art; not used by the app
└─ app/                             retained legacy avatar and favicon exports; not used by the app
```

## 6. Do / Don't

**Do**
- Use `TtsMascot` for app UI so selected clothing and props stay in sync.
- Use the wardrobe controls to select an outfit, held prop, accessories, and plumage palette.
- Respect `prefers-reduced-motion` and the user's animation setting.
- Use the SVG's speaking state for read-aloud feedback.

**Don't**
- Replace the canonical SVG with a flattened image when an outfit or prop needs to change.
- Stretch the mascot or hide its face, beak, or selected prop.
- Let it speak in first person about results; Dr. Hoot supports study while Pharmora assesses.

## 7. States

| State | Art | Trigger |
| --- | --- | --- |
| **Idle** | Layered SVG in the selected outfit and prop | TTS not playing |
| **Speaking** | SVG beak, wing, and sound-wave animation | audio is playing |
| **Loading** | Existing loading status beside the mascot | voice/audio is being prepared |
| **Error** | Existing error toast, no speaking animation | TTS failed / unsupported |

## 8. Usage in code

```tsx
import { TtsMascot, TtsMascotCard, TtsListenButtonContent } from '@/components/ui'

// 1. "Read aloud" button content
<Button onClick={play}>
  <TtsListenButtonContent playing={isPlaying} />
</Button>

// 2. Companion callout in Practice Mode
<TtsMascotCard text="Tap the speaker and I'll walk you through this rationale." size={72} />

// 3. Hero / empty state
<TtsMascot size={320} variant="speaking" label="Dr. Hoot reading a rationale aloud" />

// 4. Speaking indicator next to a passage
<TtsMascot size={40} variant="round" speaking={isPlaying} />
```

`TtsMascot` renders the layered SVG, shares saved outfit and prop settings, animates speech, and honors
`prefers-reduced-motion`. Achievement rewards remain available as additional overlays.

## 9. Reproducing new poses

When prompting for additional poses, always pass the master art as a reference and reuse this anchor paragraph:

> Keep Dr. Hoot's chestnut-brown owl plumage, cream face and belly, large amber eyes, amber beak and feet,
> and softly shaded vector finish. Preserve the character's proportions and facial details. Keep clothes and
> pharmacy props as independent layers that align with the existing SVG; do not flatten them into the base art.
