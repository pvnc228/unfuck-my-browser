---
name: Unfuck My Browser
description: P15 visual reference for compact tab controls, vault status, and suggested text.
colors:
  graphite: "#18181b"
  surface: "#222226"
  ink: "#fafafa"
  muted: "#bcbcc5"
  line: "#414147"
  lime: "#a3e635"
  lime-tint: "#343e25"
  fault: "#ffaba5"
  edge: "#91919b"
typography:
  body:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  page-title:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "25px"
    fontWeight: 600
    lineHeight: 1.45
  section-title:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.45
  mono:
    fontFamily: "Consolas, monospace"
    fontSize: "14px"
    fontWeight: 400
rounded:
  panel: "10px"
  control: "6px"
  toggle: "12px"
spacing:
  page: "clamp(12px, 3vw, 40px)"
  content-gap: "clamp(24px, 4vw, 60px)"
  panel: "18px"
  section: "14px"
  row: "38px"
  nav: "24px 12px"
components:
  button-primary:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  toggle-off:
    backgroundColor: "{colors.edge}"
    rounded: "{rounded.toggle}"
    width: "34px"
    height: "20px"
  toggle-on:
    backgroundColor: "{colors.lime}"
    rounded: "{rounded.toggle}"
    width: "34px"
    height: "20px"
  navigation-active:
    backgroundColor: "{colors.lime-tint}"
    textColor: "{colors.lime}"
    rounded: "{rounded.control}"
    padding: "11px"
  number-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "6px 10px"
---

# Unfuck My Browser design system

## Overview

Open the [interactive reference](docs/design/index.html) in Chrome. The selected graphite design keeps tab controls compact and gives the primary action a lime background. Chrome light is included only for comparison. Controls use fictional data. Navigation and inline text are visual examples.

Use the [original U!](docs/design/mark.svg) for both the popup and settings. The narrow gap between the letters is intentional. Use the adjacent transparent PNGs at 16, 20, 24 and 32 px for Chrome’s 16 DIP toolbar action, with 48 and 128 px for extension management and installation. Keep SVG out of the manifest.

## Colors

Use graphite for the page and surface for panels. Pair ink with primary content and muted gray with supporting text. Their contrast ratios against the panel are 15.19 and 8.41 to 1. Reserve lime for enabled switches, selection, the primary action, focus, the suggestion caret and the mark. Use graphite text on lime. Fault coral accompanies an error icon and a recovery instruction.

## Typography

Use installed Segoe UI to match compact Windows controls. Set body text at 14px with 1.45 line height. Use weight 600 for headings at 25px, 18px and 14px. Set numeric values and key labels in 14px Consolas. Allow labels to wrap in all six languages.

## Layout

At 350px wide the Russian popup is about 396px high. Keep each label and its switch in one clickable row with a minimum height of 38px. Let the row grow with translations. The reference shows settings alongside the popup above 980px and stacks the examples on narrower screens. These breakpoints belong to the comparison page.

## Elevation and shapes

Use a surface change or a 1px divider to group controls. Keep the compact panel radius at 10px and control corners at 6px. The comparison uses 18px panels to show the rounder Chrome treatment.

## Motion and focus

Apply state changes immediately so repeated keyboard input always shows the current value. No animation is needed, including under reduced motion. Show a 3px lime outline with a 3px gap on keyboard focus. Restore focus to the opener after closing a dialog.

## Components

### Buttons

- **Shape:** Restrained 6px radius with no border.
- **Primary:** Lime background, graphite text, 600 weight, and `8px 14px` padding. The unlock and dialog-confirm actions share this treatment.
- **Hover / Focus:** Hover applies an immediate brightness reduction (`.91`). Keyboard focus uses a 3px lime outline with a 3px offset. There is no transition.

### Toggles

- **Style:** A 34px × 20px track with a 12px radius. Unchecked tracks use edge gray and checked tracks use lime. The 16px thumb sits on the surface and shifts 14px when checked.
- **State:** Disabled toggles lose the filled track, use a dashed edge, and mute the thumb and label. Paired toggles mirror the same fictional state in the reference.

### Inputs / Fields

- **Style:** The idle-time number field is a 5em monospace field on the surface, with a 1px edge-gray border, 6px radius, and `6px 10px` padding.
- **Focus:** All keyboard-focusable controls share the 3px lime outline and 3px offset.

### Cards / Containers

- **Corner Style:** Popup, settings, editor, and dialog surfaces use the 10px panel radius.
- **Background:** Surface graphite against the graphite page. Headers and sections are separated by 1px divider lines.
- **Internal Padding:** Headers use `16px 18px`. Ordinary sections and footers use `14px 18px`. The settings content uses 28px in the split view and 16px on narrow screens.

### Navigation

- **Style:** A compact 29% settings rail with 24px × 12px padding and 19px line icons. Resting items are muted. The active tab uses lime text on lime tint with a 6px radius.
- **Responsive:** The rail becomes a wrapping row at 650px and below and loses its divider.

### Icons and Status

- **Icons:** Inline symbols use a 24-unit viewBox and 1.75-unit strokes at 19px, round caps, and round joins. The tab, lock, type, clock, and alert symbols cover the reference states without an icon font or external image request.
- **Status:** Checking and disabled states use muted gray. Connection failure uses fault coral. The suffix suggestion is muted text with a 2px lime left caret.
