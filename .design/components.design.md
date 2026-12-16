---
title: "Components"
description: "Components for ContentOS."
date: "2026-12-11"
category: "spec"
status: "approved"
tags: ["design"]
---

# Components

| Recipe | Spec |
| --- | --- |
| Button | h40, r12, 1px line-strong; primary is ink on white text |
| Block button | full width, r20, 16px |
| Card | 1px line, r16, 16px padding, no shadow |
| Pill | h24, 12px; cyan = Posted, lilac = Ready, warn = notice |
| Step | 24px dot (black with check when done), dashed connector |
| Nav item | h34, r8, active fill `#EBEBEB` |
| Confirm | bottom drawer under 1024px, centered 400px card above |

## Analytics: learning curve and what works (2026-12-16)

- **LearningCurve** (organism, `src/components/organisms/LearningCurve.tsx`): a card of up to twelve vertical bars, one per month, accent fill, value above and `yy-mm` below. A month with no measured posts is a 3% grey bar with a dash, never zero.
- **WhatWorks** (organism, same file): summary-card rows. Left, a mono pill with the lift (`1.8x`): cyan for 1.1x and up, warn for 0.9x and down. Then the feature value, and under it the feature name, how many of its posts have numbers, and the median.
- **Rules card** ("What the writer follows"): plain `.sub` lines, the exact rules sent to the writer in the brief.

## History: calendar, filters, review (2026-12-16)

No token, size or colour changed. New pieces reuse the recipes above.

- **View toggle** (`.seg`): two joined buttons, List and Calendar, r12 outer corners, `aria-pressed` fill `--fill-active`. The choice is remembered in `localStorage`.
- **Status chips**: standard h40 buttons with a count badge (`.count`, 11px pill on `--fill-active`). A status with no posts is hidden.
- **MonthCalendar** (organism): card with prev/next icon buttons (40px) and the month name; seven-column grid, Monday first. A day with a post is a button filled with the status tone (cyan posted, lilac ready, warn needs approval) and shows the day number and the format; an empty day is a plain outlined cell. Today has a 2px accent outline. Under 1024px the format label is hidden and tap targets are 44px.
- **Needs approval card** on Today (`.review`): lists held posts with an inline Approve button (`.row-line`), shown only when something is held. History rows get the same Approve button.
- **Count badge** on the History nav item: warn tone, number of held posts.
- **Keyboard**: `g` then `t`/`h`/`a`/`s`, `/` for search, `[` and `]` for the previous and next post, `?` for a vaul drawer listing them. Ignored while typing.
- **Accessibility**: skip link, 2px accent focus ring on every control, `aria-current="date"` on today, descriptive labels on calendar days, page titles per route.
