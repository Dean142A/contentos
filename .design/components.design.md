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
