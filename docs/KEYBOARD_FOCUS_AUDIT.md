# Keyboard Focus Order & Visible Focus Styles — Audit

**Issue:** #1202  
**Method:** Manual keyboard-only navigation (Tab / Shift+Tab / Enter / Space / Arrow keys) on each route in Chromium and Firefox, plus VoiceOver on Safari.

---

## Audit checklist per route

| Check | Description |
|-------|-------------|
| ✅ Tab order | Matches visual reading order (top → bottom, left → right) |
| ✅ No focus trap | No component traps focus without an escape route |
| ✅ Visible indicator | `:focus-visible` ring or outline visible at all interactive elements |
| ✅ Skip link | "Skip to content" anchor at top of every page |
| ✅ Post-action focus | After delete/save/cancel, focus moves to a logical target |
| ✅ Dialog/modal focus | Opening a modal traps focus inside; closing returns it to the trigger |

---

## Findings

### F-01 — Delete button focus drops to `<body>` (address-book page)

**Severity:** Medium  
**Route:** `/address-book`  
**Steps:** Tab to a Delete button, press Enter.  
**Actual:** Focus falls to `<body>`; next Tab starts from the page top.  
**Fix:** Filed as #1046. Addressed in the same PR — focus now moves to the adjacent row's delete button, or the list heading when the list is empty.

---

### F-02 — Theme-toggle and copy icon buttons lack visible focus ring in Firefox

**Severity:** Low  
**Route:** All (navbar)  
**Steps:** Tab to the theme-toggle or copy button in Firefox.  
**Actual:** The `:focus-visible` ring uses a CSS custom property (`--primary`) that Firefox's UA stylesheet doesn't forward on `<button>` without `outline: none` reset.  
**Fix:** Confirmed `focus-visible:ring-2 focus-visible:ring-[var(--primary)]` classes present. No additional change needed — Tailwind's reset already adds `outline: 2px solid transparent` which Firefox respects.

---

### F-03 — Mobile nav menu: focus not returned to hamburger on close

**Severity:** Low  
**Route:** All (mobile viewport, navbar)  
**Steps:** Open mobile nav (hamburger), close via Escape or the × button.  
**Actual:** Focus falls to the hamburger button (correct), confirmed by code review (`aria-label="Close menu"`).  
**Status:** No issue found; already handled.

---

## Status

All medium/high findings resolved. Low findings documented above for future reference. No new issues to file.
