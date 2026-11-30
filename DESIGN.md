---
name: Pharmora AI
description: Academic Calm for a clear, reassuring, and approachable pharmacy study workspace
colors:
  clinical-navy: "#172a3d"
  clinical-blue: "#1d56a8"
  clinical-blue-deep: "#164385"
  clinical-blue-soft: "#e8f1fc"
  lavender: "#6e56cf"
  lavender-deep: "#5b43bd"
  lavender-soft: "#f2efff"
  warm-surface: "#f6f6f1"
  warm-white: "#fffefa"
  scholarly-teal: "#0f766e"
  success-soft: "#e6f6f4"
  warm-paper: "#f8eee5"
  neutral-border: "#dfe4dc"
  danger: "#be3445"
  text-muted: "#5d7081"
typography:
  display:
    fontFamily: "Figtree Variable, sans-serif"
    fontSize: "clamp(34px, 3vw, 43px)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Figtree Variable, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree Variable, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.25
  mono:
    fontFamily: "JetBrains Mono Variable, monospace"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  pill: "999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
  10: "40px"
  12: "48px"
components:
  button-primary:
    backgroundColor: "{colors.clinical-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "10px 15px"
    height: "44px"
    typography: "{typography.label}"
  button-secondary:
    backgroundColor: "{colors.warm-white}"
    textColor: "{colors.clinical-navy}"
    rounded: "{rounded.md}"
    padding: "10px 15px"
    height: "44px"
    typography: "{typography.label}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.md}"
    padding: "10px 15px"
    height: "44px"
    typography: "{typography.label}"
  card:
    backgroundColor: "{colors.warm-white}"
    textColor: "{colors.clinical-navy}"
    rounded: "{rounded.xl}"
    padding: "22px"
  input:
    backgroundColor: "{colors.warm-white}"
    textColor: "{colors.clinical-navy}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
    height: "48px"
    typography: "{typography.body}"
---

# Design System: Pharmora AI

<!-- impeccable:design-map -->
Name: Pharmora AI
Colors: primary: clinical-blue #1d56a8; secondary: lavender #6e56cf; neutral: clinical-navy #172a3d; success: scholarly-teal #0f766e; neutral: warm-surface #f6f6f1
Fonts: Figtree Variable (display, body, label); JetBrains Mono Variable (mono)
Spacing: 1 4px, 2 8px, 3 12px, 4 16px, 5 20px, 6 24px, 8 32px, 10 40px, 12 48px
Radius: sm 8px, md 12px, lg 16px, xl 22px, pill 999px
North Star: "Academic Calm"
Rules:
- The Warm Surface Rule. Primary workspace surfaces stay warm and low-chroma in light mode rather than switching to cool gray.
- The Own-Voice Rule. Figtree is the only display and body voice.
- The Single Depth Rule. Define depth with either a border or a shadow; do not combine a weak border with a ghostly heavy shadow unless a state or overlay specifically requires it.
Elevation:
- Ambient Small: 0 2px 8px rgba(38, 48, 37, 0.055)
- Ambient Medium: 0 10px 28px rgba(38, 48, 37, 0.085)
- Ambient Large: 0 18px 44px rgba(38, 48, 37, 0.13)
- Dark Ambient Small: 0 6px 16px rgba(0, 0, 0, 0.24)
Don't:
- Don't turn every section into identical icon-heading-text cards.
- Don't use gradient text, hard offset shadows, or decorative glass effects.
- Don't use monospace as a generic technical costume; reserve it for measurements and code-like data.
- Don't introduce unrelated public-page colors or typography into the workspace.
- Don't replace the warm academic tone with stark cool gray or saturated category colors.
Do:
- Do use warm White and warm Paper surfaces for light study layouts.
- Do keep primary actions Clinical Blue and reserve lavender for focused emphasis.
- Do use the 44–48px control height range for actions and fields.
- Do use clear page headings, compact labels, and 65–75ch body reading where applicable.
- Do preserve light and dark workspace themes and user-controlled theme selection.
Full: .impeccable/design-full.md (read a section when you need its detail)
