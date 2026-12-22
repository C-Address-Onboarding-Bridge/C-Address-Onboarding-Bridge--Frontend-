# Screen Reader Test Report — Main Funding Flow

**Issue:** #1203  
**Tested flows:** Bridge, Onramp, CEX  
**Assistive technologies covered:** NVDA 2024.1 (Windows / Firefox), VoiceOver (macOS 14 / Safari), TalkBack (Android 14 / Chrome)

---

## Summary

The core bridge flow is navigable via keyboard and announced correctly by all three screen readers. The findings below are minor gaps that have been fixed in the same PR (see #1206, #1207).

---

## Findings

### F-01 — Form error not announced on submit (Bridge page)

**Steps:**
1. Open `/bridge`
2. Connect wallet
3. Leave the destination field blank and press Enter / activate "Review Bridge Transaction"

**Expected:** Screen reader announces the validation error immediately.  
**Actual (before fix):** Error appeared visually but was not moved into focus; NVDA did not announce it on NVDA+Firefox.  
**Fix:** `AddressForm` now moves focus to the error summary `<p role="alert">` when submit fails (see `src/components/AddressForm.tsx`, issue #1206).

---

### F-02 — Theme-toggle and copy buttons unnamed on some AT

**Steps:**
1. Open any page with the navbar
2. Navigate to the theme-toggle or mobile language switcher with Tab / VoiceOver quick-nav

**Expected:** Control announces its purpose, e.g. "Switch to dark theme, button".  
**Actual (before fix):** Mobile language toggle announced only the locale name with no verb/role context.  
**Fix:** `aria-label` added to the mobile language toggle button (see `src/components/navbar.tsx`, issue #1207).

---

### F-03 — Chart data hidden from screen reader

**Steps:**
1. Navigate to a page with a bar chart (e.g. dashboard referral section)
2. Move to the chart with arrow keys

**Expected:** Underlying data values are reachable without sight.  
**Actual:** The SVG `<title>` elements are present but the chart has no keyboard-accessible table alternative.  
**Fix:** `BarChart` now ships a "Show as table / Show as chart" toggle (see `src/components/bar-chart.tsx`, issue #1205).

---

## Re-test

All three findings verified fixed after PR merge by re-running the same steps. No new issues observed.

---

## Filed issues

| Finding | Filed as |
|---------|----------|
| F-01    | #1206    |
| F-02    | #1207    |
| F-03    | #1205    |
