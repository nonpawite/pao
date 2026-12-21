---
name: Pao
description: A quiet ledger for daily and cycle spending, where the app recedes so the figures read.
colors:
  ground: "#fafaf9"
  board: "#ffffff"
  plate: "#f2f2f0"
  ink: "#111213"
  ink-2: "#6a6c70"
  ink-3: "#a3a5a8"
  rule: "#e8e8e5"
  rule-strong: "#d9d9d5"
  pocket-accent: "#14b8c4"
  ok: "#1f9a62"
  ahead: "#c98a12"
  over: "#d63b3b"
  ok-text: "#17784b"
  ahead-text: "#8f5a06"
  over-text: "#c42b2e"
  mark: "#8a8b86"
  series: "#3a3c40"
  series-hi: "#8f9195"
  chart-muted: "#8f9195"
  cat-1: "#3986e4"
  cat-2: "#ca488f"
  cat-3: "#da7134"
  cat-4: "#8d67d2"
  cat-5: "#11a6a2"
  cat-6: "#984f9c"
  cat-7: "#2f9ecf"
  cat-other: "#6b6d72"
  pocket-graphite: "#8e9095"
  pocket-blue: "#3d7bff"
  pocket-orange: "#ff7a2f"
  pocket-green: "#20b26b"
  pocket-purple: "#9466ff"
  pocket-pink: "#f0458c"
  pocket-teal: "#14b8c4"
typography:
  title:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: "32px"
    letterSpacing: "-0.01em"
  hero-figure:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "46px"
    fontWeight: 500
    lineHeight: 1
    fontFeature: "tnum"
  figure:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "32px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  row-figure:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    fontFeature: "tnum"
  body:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  row-name:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 500
  label:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    letterSpacing: "0"
  small:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 400
  micro:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 500
  button:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 500
  dialog-title:
    fontFamily: "Geist Figures, IBM Plex Sans Thai, Anuphan Variable, -apple-system, Sukhumvit Set, Segoe UI, sans-serif"
    fontSize: "20px"
    fontWeight: 600
  operator-figure:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    fontFeature: "tnum"
  figure-small:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "30px"
    fontWeight: 500
    fontFeature: "tnum"
  typed-figure:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "34px"
    fontWeight: 500
    fontFeature: "tnum"
  figure-large:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "40px"
    fontWeight: 500
    fontFeature: "tnum"
  cycle-hero:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "56px"
    fontWeight: 500
    fontFeature: "tnum"
  hero-figure-desktop:
    fontFamily: "Geist, IBM Plex Sans Thai, Anuphan Variable, sans-serif"
    fontSize: "64px"
    fontWeight: 500
    fontFeature: "tnum"
rounded:
  mark: "2px"
  tile: "3px"
  control: "6px"
  panel: "8px"
  full: "9999px"
spacing:
  hairline-gap: "3px"
  xs: "4px"
  sm: "8px"
  row: "12px"
  md: "16px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 20px"
    typography: "{typography.label}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 20px"
  button-outline-hover:
    backgroundColor: "{colors.plate}"
  button-secondary:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 20px"
  button-secondary-hover:
    backgroundColor: "{colors.rule}"
  input:
    backgroundColor: "{colors.board}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "4px 14px"
  panel:
    backgroundColor: "{colors.board}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "16px"
  segmented-track:
    backgroundColor: "{colors.plate}"
    rounded: "{rounded.control}"
    padding: "2px"
  segmented-thumb:
    backgroundColor: "{colors.board}"
    textColor: "{colors.ink}"
    rounded: "5px"
    padding: "6px 12px"
  pocket-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "44px"
  pocket-tab-active:
    textColor: "{colors.ink}"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  operator-key:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
    typography: "{typography.operator-figure}"
  flap-tile:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    typography: "{typography.hero-figure}"
---

# Design System: Pao

<!-- impeccable:design-map -->
Name: Pao
Colors: primary: pocket-accent #14b8c4; secondary: ok #1f9a62; tertiary: cat-1 #3986e4; neutral: ground #fafaf9; secondary: ahead #c98a12; secondary: over #d63b3b; secondary: ok-text #17784b (+27 more in the sidecar)
Fonts: Geist Figures (title, body, row-name, label, small, micro, button, dialog-title); Geist (hero-figure, figure, row-figure, operator-figure, figure-small, typed-figure, figure-large, cycle-hero, hero-figure-desktop)
Spacing: hairline-gap 3px, xs 4px, sm 8px, row 12px, md 16px, lg 20px, xl 32px
Radius: mark 2px, tile 3px, control 6px, panel 8px, full 9999px
North Star: "The Quiet Ledger"
Rules:
- The Accent Is A Mark Rule. The pocket colour never fills a button, never colours a word or figure, and never sits behind content.
- The Ink Acts Rule. Every primary action is ink on the page colour.
- The Meaning Or Nothing Rule. Colour appears only for state, category identity or the active pocket.
- The Sentence Case Rule. Labels are sentence case in the text face at weight 500 with zero tracking.
- The Tabular Money Rule. Every amount, date number and count is in the figure face with tabular digits.
- The Hairline Not Shadow Rule. A resting surface is separated by a 1px hairline or a tone step.
Elevation:
- Thumb lift: 0 1px 2px rgb(0 0 0 / 0.08)
- Menu: 0 12px 32px -16px rgb(0 0 0 / 0.25)
- Popover: 0 16px 32px -12px rgb(0 0 0 / 0.5)
- Dialog: 0 24px 48px -16px rgb(0 0 0 / 0.45)
Don't:
- Don't fill a button, a word or a figure with the pocket accent.
- Don't use uppercase or tracked labels; labels stay sentence case with zero tracking.
- Don't put category pictograms on filled icon tiles; they are bare outline glyphs.
- Don't put flap tiles on any figure other than Today's hero (and its Setup preview) and the amount being typed.
- Don't hardcode a currency sign or split one across tiles; take the sign from the money module and give it one tile.
- Don't cast shadows on resting panels, rows or buttons.
- Don't colour a bar amber or red unless its limit needs attention, and don't use blue for a one-series chart.
- Don't colour income green; income is ink with a + sign, since green means on pace.
- Don't use Geist Mono or any monospaced face for money.
- Don't use dark boards, yellow wayfinding or the previous departure-board vocabulary.
Full: .impeccable/design-full.md (read a section when you need its detail)
