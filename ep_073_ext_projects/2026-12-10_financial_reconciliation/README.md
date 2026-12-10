# Reconciliation Workbench | Practice engagement 001

**Independent practice project, not commissioned client work.** Fixtures are synthetic; no client records were obtained or used. [Source buyer brief](https://www.freelancer.com/projects/pandas/financial-reconciliation-desktop-app).

## Start here

- **Demo:** open `demo.html` in a browser. Nothing to install. Select **Open Riverside example**, inspect the two records, add a note, save a decision and download the CSV. The demo is interactive but its input is fixed, generated from the Python engine.
- **Desktop:** extract the ZIP. With Python 3.10+ and Tk installed, run `python -m pip install -r requirements.txt` and `python desktop.py`. Click **Load sample** or choose a ledger plus one or more external files. Filter and inspect the results, confirm or reject a suggested pair with a note, then export the report. No inputs are modified.
- **Command line:** `python reconcile.py samples/ledger.csv samples/bank.csv samples/payments.xlsx --output my-results.xlsx`. Use a new filename; output files can be overwritten. `python -m unittest test_reconcile -v` runs the automated engine checks.

## Acceptance and evidence

| Buyer need | Pilot delivery | Verification |
|---|---|---|
| Import multiple Excel and CSV sources | One ledger and multiple external files; source row retained | Mixed CSV/XLSX sample run; malformed inputs rejected |
| Distinguish exact and possible matches | Same currency, reference, date and amount for exact; narrower near-match rule when no reference hit | Exact decimals, different currencies and ambiguous pairs covered by tests |
| Show discrepancies, duplicates and missing rows | Separate result states; exact reference with changed amount/date is an exception; repeated references quarantined | In sample, A101 is £480 vs £450; A103 remains unpaired because the bank has two entries |
| Manual review | Confirm or reject a proposed pair or discrepancy with a mandatory note; source and computed status preserved | Decision and note tested through both CSV/XLSX export; desktop interaction not verified |
| Summary and export | Counts by result status, reviewed count, and flat audit output in CSV and Excel | Sample: 4 matched, 1 discrepancy, 3 duplicate rows, 1 suggested pair and 7 unmatched |
| Handover | Source, inputs, outputs, tests, runbook and static demo | Re-run the steps above |

## Working assumptions and limits

- Columns: `reference,date,amount,currency,description`. Dates ISO YYYY-MM-DD, amounts decimal with dot separator and no grouping, currency three-letter code, amounts from all systems on the same sign convention. Excel reads the first sheet; use literal values or recalculated workbooks.
- Each external source is compared independently to the ledger and may show the same ledger row. Counts are comparison results, not the number of distinct transactions across the business. A repeated reference within a currency is conservatively flagged. A match suggestion requires the same amount/currency, a date within one day, similar descriptions and no competing plausible pair.
- Users can accept or reject suggestions or discrepancies. Arbitrary manual pairing of previously unmatched rows and editing source values are **not included**. Split payments, currency conversion, configurable thresholds, production-scale performance and account-specific mappings are also out of scope.
- Review decisions are in memory until exported. Have the user export before closing or rerunning. In production, agree on accounting rules, source data formats, review ownership and persistence before go-live.
- No installer or Windows sign-off. Desktop source syntax was checked; a graphical Windows acceptance test is still due. The static demo is not deployed.

## Portfolio blurb

**From three exports to one review queue.** An independent reconciliation prototype compares a ledger with bank and payment exports. Walk through a missing reference, inspect where the evidence comes from, make a review decision and download an audit-ready sample report. Built with synthetic data from a public brief, not as commissioned client work.
