# ADR-008: Phones are held sideways

**Status:** accepted, 2026-12-25 · **In force since:** 0.18.0

## Context
Upright and sideways were both full layouts. Each turn rebuilt every picture buffer; on phones short of memory the page was closed and began anew. The owner decided: sideways only.

## Decision
`core/viewport.ts` keeps the landscape size when the phone is held upright and says so in `view.upright`; `core/turned.ts` shows one card. Both landscape directions are the same layout. Alone, the match stands still and is paused after 1.5 s; online it goes on without being drawn, touches let go. `orientation.lock` is tried where it exists; Safari on iPhone has none, and no page can turn the screen there.

## Consequences
A turn creates nothing new. One layout to look after. Menus upright are gone, their tests as well. A tablet held upright gets the card too.

## Alternatives looked at
Turning the page by CSS (touch directions and the safe areas go wrong) · keeping upright menus (two layouts, and the turn stays expensive).
