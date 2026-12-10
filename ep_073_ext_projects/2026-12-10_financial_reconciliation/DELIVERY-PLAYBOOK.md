# Real brief → tested delivery → portfolio demo

Repeat the same steps for each practice engagement. Use the actual buyer brief, not a generic product idea.

1. **Qualify the task.** Capture the source link, date, open/closed status, requested outputs, required stack, constraints and unknowns. Distinguish a buyer request from a seller ad. Reject briefs that require private access, undisclosed rules essential to delivery, or unverifiable promises. Do not contact the buyer unless authorised.
2. **Define acceptance before building.** For each requirement, specify an input, action and visible output. Record assumptions and non-goals separately so nothing invented appears as a buyer requirement. Use synthetic fixtures designed to reproduce the difficult cases.
3. **Build the smallest end-to-end implementation that solves the brief.** Inputs → actual processing → visible output → handoff. Keep any simulated integrations obvious.
4. **Run acceptance.** Validate expected and failure paths, then test through the actual entry point. Capture exact inputs, outcomes and test evidence. Mark unchecked requirements as pending, not passed.
5. **Assemble delivery.** Include quick-start, source, sample input/output, checks, assumptions, limitations and a brief handoff note that says what the user can do now. Save a clean bundle without credentials, client data, hidden metadata or build caches.
6. **Prepare a separate public demo.** Pick one requirement with a visible before/after. Label it as independently built from a public brief and clearly identify synthetic inputs. Use generic sample identities. Verify the deployed page before linking it; confirm the user wants it published first.

## Suggested next briefs from the scan

- **Existing MT5 robot needs safer order handling:** [public brief](https://www.mql5.com/en/job/253197). Demonstrate prevention of duplicate intent, configurable lot cap and rejection evidence in a test/demo environment. The original EA source isn't public; build an isolated fixture and don't claim compatibility with the buyer's EA. Use MetaEditor and Strategy Tester when available.
- **Existing Interactive Brokers bot needs deployment verification:** [public brief](https://www.freelancer.com/projects/flask/python-trading-bot-setup-ibkr). Demonstrate a recorded paper or explicitly simulated flow from signal to order, execution, logs and dashboard, including a reconnect. No live orders or claim of tested brokerage access without evidence.
