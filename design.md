---
title: "ContentOS design system"
description: "Index of tokens and recipes, taken from the PayVia design PDFs."
date: "2026-12-11"
category: "spec"
status: "approved"
tags: ["design", "tokens"]
---

# Design system

Source of truth: the PayVia PDFs in this folder (1440×960 desktop, 390 mobile). Copy their look; only the content differs.

| Domain | File |
| --- | --- |
| Colors, type, radii | `.design/tokens.design.md` |
| Components | `.design/components.design.md` |
| Layout | `.design/layout.design.md` |
| Forms and states | `.design/forms-and-states.design.md` |
| Motion | `.design/motion.design.md` |
| Dependencies | `.design/dependencies.design.md` |

Code: `src/styles/tokens.css`, `src/styles/app.css`. The LinkedIn card is separate: `src/render/postImage.ts` follows Dean's four sample images.
