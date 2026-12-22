---
name: Unfuck My Browser
description: P15 Slash reference for compact tab controls, vault status, and suggested text.
colors:
  graphite: "#18181b"
  surface: "#222226"
  exceptions: "#29292e"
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
  brand:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  page-title:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "25px"
    fontWeight: 700
    lineHeight: 1.45
  section-title:
    fontFamily: "Segoe UI, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.2381
  mono:
    fontFamily: "Consolas, monospace"
    fontSize: "14px"
    fontWeight: 400
rounded:
  panel: "0px"
  control: "0px"
  toggle: "1px"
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
    padding: "8px 24px"
  toggle-off:
    backgroundColor: "{colors.edge}"
    rounded: "{rounded.toggle}"
    width: "38px"
    height: "20px"
  toggle-on:
    backgroundColor: "{colors.lime}"
    rounded: "{rounded.toggle}"
    width: "38px"
    height: "20px"
  navigation-active:
    backgroundColor: "{colors.lime-tint}"
    textColor: "{colors.lime}"
    rounded: "{rounded.control}"
    padding: "11px 22px 11px 11px"
  number-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "6px 10px"
---

# Unfuck My Browser design system

## Overview

Open the [interactive reference](docs/design/index.html) in Chrome. Slash is the selected design. Graphite and Chrome light remain available for comparison. Controls use fictional data. Navigation and inline text are visual examples.

Use the [original U!](docs/design/mark.svg) for both the popup and settings. The narrow gap between the letters is intentional. Use the adjacent transparent PNGs at 16, 20, 24 and 32 px for Chrome’s 16 DIP toolbar action, with 48 and 128 px for extension management and installation. Keep SVG out of the manifest.

## Colors

Use graphite for the page and surface for panels. Pair ink with primary content and muted gray with supporting text. Their contrast ratios against the panel are 15.19 and 8.41 to 1. Use lime for the header, enabled switches, selection, the primary action, focus, suggested text background and the mark. Use graphite text on lime. Fault coral accompanies an error icon and a recovery instruction.

## Typography

Use installed Segoe UI to match compact Windows controls. Set body text at 14px with 1.45 line height. Use bold italic Segoe UI at weight 700 for the 25px settings title and the 21px popup title with a 26px line height. Keep the 16px brand label bold and upright. Set numeric values and key labels in 14px Consolas. Allow labels to wrap in all six languages.

## Layout

The popup reference is 350px wide. Keep each label and its switch in one clickable row with a minimum height of 38px. Let the row grow with translations. The reference shows settings alongside the popup above 980px and stacks the examples on narrower screens. These breakpoints belong to the comparison page.

## Elevation and shapes

Use a surface change or a 1px divider to group controls. Cut the top right corner by 25px and the bottom left by 24px. End the lime header with a separate diagonal stripe. Keep text upright on slanted controls.

## Motion and focus

Apply state changes immediately so repeated keyboard input always shows the current value. No animation is needed, including under reduced motion. Show a 3px lime outline with a 3px gap on keyboard focus. Restore focus to the opener after closing a dialog.

## Components

- **Buttons** use a lime background skewed by −22°, inset 9px from the sides. Keep the full rectangular hit area, bold label and 8px by 24px padding.
- **Switches** use a 38px by 20px track skewed by −22°. Move the 12px by 16px thumb 22px for the on position. Use a dashed track and muted label when disabled.
- **Settings** use a 29% navigation rail. Cut 16px from the right edge of the selected item. Stack navigation above the settings at 650px and below. Numeric fields stay square and 5em wide.
- **Suggestions** use a rectangular lime highlight with graphite text. Start inline text at the caret without extra spacing. Keep key labels upright.
- **Icons** use a 24-unit viewBox and 1.75-unit strokes at 19px. Pair a lock, clock or warning triangle with explicit status text.
