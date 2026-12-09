<!--
  epics/ep_072_tariff_app/app_02_tariff_check/README.md — Tariff Check: free energy tariff calculator, how it works, data sources, switching-partner plan

  VERSION HISTORY
  v1.0.0 · 2026-12-08 · Initial version.
-->
# EP072 · App 02: Tariff Check — Energy tariff calculator

Single-file, mobile-first app (`index.html`). A householder adds their energy bill and sees what they pay now, what they'll pay on the Ofgem price cap from 1 January 2027, and the estimated cost on the five cheapest fixed deals. It also shows the yearly saving from fixing.

Live version on Claude (private until shared): https://claude.ai/artifact/Td9WefgdM1biSXYGPP7PTy

## Rule
Free to users. Money comes from switching-partner commission, never from users.

## Getting the bill in
| Route | Works where | Notes |
|---|---|---|
| Find it in Gmail | Inside Claude, viewer has Gmail connected | `search_threads` + `get_thread`. Usually finds supplier and tariff only; usage and rates sit in the PDF attachment, which the page cannot open, so it links the user to that email |
| Upload PDF, photo or screenshot | Inside Claude | PDF text read with pdf.js 3.11.174 (cdnjs), then Claude extracts JSON; images go to Claude directly |
| Paste an email | Inside Claude | For Hotmail, Outlook, Yahoo, iCloud or any other mail app |
| Type the figures | Anywhere | Supplier, tariff, type, exit fee; gas and electricity kWh/yr, unit rate, standing charge |

Bill reading and "Ask Claude what to do" use the Claude artifact capabilities `sample` (with images) and `mcp` (Gmail). Opened outside Claude (e.g. hosted on thetechprinciple.com), only manual entry works.

## Data (snapshot, update by hand)
- **Price cap Jan–Mar 2027** (Ofgem, national average, Direct Debit): electricity 32.69p/kWh and 54.77p/day; gas 10.96p/kWh and 29.65p/day. `CAP` in the script.
- **Cheapest fixes** (Which?, table dated 26 Nov 2026), low/medium/high annual cost: So Energy So Orangutan 24m; Outfox Fix'd Dual 24M; Fuse Fixed 16m; E.On Next Next Fixed 12m Select; Octopus / Co-op 18M Fixed. `DEALS` and `PROF` in the script.
- **Per-user estimate:** each deal's price as a share of the Jan cap at low/medium/high, interpolated at the user's own Jan cap cost. Estimates, not quotes.
- Inputs are saved in the viewer's localStorage (`tariffcheck.v1`).

## When a user wants to switch (next step)
1. Add a "Switch to this deal" button handing off to a switching partner, who runs the switch and pays commission.
2. Preferred: a white label on a subdomain (e.g. switch.thetechprinciple.com) — The Energy Shop (free white label, partners@theenergyshop.com) or Switchcraft (white label + Energy API).
3. Later: a partner tariff API (Uswitch Energy Partners API, Switchcraft API, The Energy Shop Tariff Feed API) to replace the snapshot with live postcode prices.
4. Fallback: Awin affiliate links (Uswitch Energy, MoneySuperMarket Energy, British Gas, EDF). MoneySuperMarket bans email marketing and Facebook promotion.
5. Do not run switching in-house: the Ofgem Confidence Code is voluntary, but switching needs supplier contracts and bank-detail handling. Disclose commission in the app.

Partnership enquiry emails to The Energy Shop and Switchcraft were drafted on 2026-12-08 (send from edward.bell@thetechprinciple.com).

## Comparable products
EnergyScan (AI bill reading, daily monitoring, in-app switching), Nous (bill scan + email connect, handles switch paperwork), MSE Autoswitch, MoneySuperMarket energy comparison in ChatGPT, Uswitch app (Utrack). Tariff Check's edge: free, no sign-up, no bank details, runs inside Claude.

## Not a financial-advice tool
The app says so in its footer and in the Claude advice prompt.
