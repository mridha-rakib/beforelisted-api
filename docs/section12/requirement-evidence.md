# Outstanding requirement evidence — recovered 2026-11-28

Static inspection only. No production records, customer data, external accounts or issue APIs were accessed. Local PDF/DOCX files were parsed as documents, not executed. Customer identity from the historical report is intentionally omitted here. No raw incident payload is copied.

## Authoritative records

E1: workspace BeforeListed_Phase10_Updated_Sprint_Plan_11-15 (2).docx, paragraph9 includes agreed no-extra-charge deferred API fixes/JWT/rate-limit/CORS/R-223908 carry-overs. Paragraphs41/45/46 require reviewing the API checklist, investigating/correcting R-223908, regression evidence and coordinated rotation. Paragraph73 requires staged service decomposition and frontend tests; paragraph74 requires regression acceptance. Paragraph94 explicitly requests the exact deferred API checklist if held outside the instructions. Paragraph95 requires a coordinated JWT change window. Paragraph113 cites an updated12-section instruction and November18 clarifications. SHA256: 03f42615b53d17d79b2335e6c2e1b5e8693e1655dc2bfbeea2a5d1c73f13db6f.

E2: workspace Phase_10_BeforeListed_Developer_Instructions (1).pdf, page13: Code Quality Expectations requires focused splitting of pre-market.service.ts, main renter/agent frontend tests and agreed prior-phase cleanup, with lint/types/testing. Page14 is its testing checklist. This saved PDF has11 sections (code quality10, testing11), while E1 references a later12-section update. Therefore E2 supplies the general maintainability obligations but cannot stand in for the absent later revision or a detailed carry-over checklist. SHA256: 1c407fd5ba137fb25abb6723bea9742065491cd25952a021fb664cb2f6abdad3.

E3: authorized user attachment 1abcdcb3-2a2d-4d4b-be4a-fac01f43d705/Pasted text.txt, PRIORITY BUG AUDIT ONLY. Lines25–27 explicitly report expected Upcoming (M) in Agent and Admin dashboards after an All Market renter-representation match by the registered agent. Lines30–32 report Admin Upcoming (M) versus Agent All Market. Line140 cautions that Upcoming (M) may be derived presentation, not a persisted scope rewrite. This record originally authorized audit only; source remediation is authorized by the current recovery/source-freeze instruction, not inferred from the older task. SHA256: 495dd50e407cd7ada47d0436cfec5ab1384219fd66543bf3becc8475795c595b.

E4: workspace BEFORELISTED_R223908_SCOPE_AUDIT.md, sectionsB/D/F/G/I. Static audit identifies raw scope versus API-derived matchScope divergence; normal Requests uses scopeLabel while Admin presents a lock-derived matched state. It expressly disclaims production reproduction, verified record values/counts, deployment parity and a universal per-view rule. E3 now supplies the previously missing reported expectation for the normal Agent Requests view. E4 remains secondary code analysis, not independent proof of a production cause. SHA256: c7a76fa4e9cd7d39c9e9b50234e31d06994f313a79d9f3b407863c56e7a3b382.

E5: supplied Section11 task attachments018a4a61-54c3-4f02-8036-4568d204cedd, eabd10af-e5e2-46a8-a2c5-643daf9c26cc and e564f305-21eb-495b-8f07-8ffc612b7181 preserve public interfaces/auth/transaction/delivery boundaries, incremental reviewable decomposition and authored component coverage. Earlier Section11 docs already preserve these obligations. No recovered record supplies the detailed agreed deferred API defect list.

## Actual correction and limits

Client normal Agent Requests scope pills now use the server-derived matchScopeLabel when supplied. Find Matches continues to use raw scopeLabel. Both existing registered-name/no-name pill branches call the same small presentation helper. Normalization still preserves raw scope, persistedScope and separate matchScope; filtering, authorization, owner-representation eligibility, API writes and Admin predicates are unchanged. Missing matchScope falls back to current scope without guessing a match; viewer-specific Upcoming and owner-only All Market responses are respected.

Four new pure node:test cases and one DOM case cover the synthetic field-selection contract and no raw-scope mutation. All are NOT EXECUTED. Immediate post-match cache freshness, actual R-223908 state, other views and other qualifying-match cases still require safe synthetic runtime validation and any missing per-view policy. No production cause/count or complete R-223908 acceptance is asserted. Existing single/bulk matching and server scope tests are retained.

## Outstanding requirements

- Deferred API checklist: Awaiting authoritative requirement evidence. E1 explicitly confirms it is a client input, not an omitted deliverable. Obtain the itemized issue IDs, expected outcomes and agreed scope before code changes.
- R-223908: Partially implemented/source presentation correction prepared; Awaiting executable validation. Reported expectation recovered; production record/deployment evidence remains unavailable and was not requested/accessed. Any broader per-view/snapshot/archive/pending-match policy needs explicit evidence before changing API scope or Admin predicates.
- Section11 decomposition: Partially implemented; Awaiting executable characterization. Existing cohesive helper extractions remain. No additional transaction/delivery extraction was safe to claim without execution.
- Frontend coverage: Source implementation prepared; Awaiting executable validation. Existing component tests, plus the new scope test, remain unexecuted; locks/runtime setup still required.
- JWT/rate limits/CORS: existing targeted safeguards preserved in source; Awaiting executable validation and operational rollout. JWT session invalidation/rotation/rollback coordination remains a deployment decision, not a missing guessed algorithm. No credentials changed.

A project-scoped search of saved sprint/instruction documents, the root scope audit, BeforeListed task attachments and existing handoff/Section11 notes did not recover the detailed API checklist or additional authoritative per-view scope policy. An unrelated project attachment was excluded from evidence. This is not a claim about records outside the authorized local corpus.
