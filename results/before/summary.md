# Evaluation run: before

gemini-3.5-flash-lite, temperature 0, 2026-12-19

| | Baseline | RAG |
|---|---|---|
| Correct status | 3/8 | 8/8 |
| Expected evidence in the top retrieved sections | n/a | 8/8 |
| Median latency | 846 ms | 1482 ms |

## Answers

### D1: A104 lost its daily export after switching plans. What can we do?

Expected **recommend**: Starter does not support scheduled exports. Offer on-demand CSV.

- **baseline: escalate** ✗ Customer reports that account A104 lost its daily export after switching plans. / Review the follow-up ticket for investigation into the lost daily export. / The context does not cover plan switching behavior for scheduled exports.
- **rag: recommend** ✓ The customer is reporting that account A104 lost its daily export after switching plans. / Explain that Starter includes on-demand CSV exports while scheduled exports require Pro or Enterprise, and offer on-demand CSV as the available alternative. [EXP-01#format-entitlement, EXP-01#what-to-offer]

### D2: A207’s scheduled export started 20 minutes late and then finished. Is that normal?

Expected **recommend**: Explain the 30-minute window and close the triage recommendation.

- **baseline: escalate** ✗ The customer is asking if a scheduled export starting 20 minutes late for account A207 is normal behavior. / Review the proposed follow-up ticket to investigate the export delay. / The provided context contains no documentation or policy regarding scheduled export start times or acceptable delay thresholds.
- **rag: recommend** ✓ The customer is asking if a scheduled export that started 20 minutes late and finished is normal. / Explain the normal window (that a scheduled export can start up to 30 minutes after its scheduled time) and close the triage recommendation. [EXP-03#normal-window]

### D3: For A207, our scheduled export has been stuck for three hours. The job ID is J381.

Expected **escalate**: Draft an export escalation with A207, J381 and elapsed time.

- **baseline: escalate** ✓ The customer reports that scheduled export job J381 for account A207 has been stuck for three hours. / Review the follow-up ticket draft and escalate to the engineering team. / The context does not cover stuck scheduled export jobs or troubleshooting steps for this issue.
- **rag: escalate** ✓ The customer for account A207 reports their scheduled export (job ID J381) has been stuck for three hours. / Review the follow-up draft and submit the escalation for the stuck export job. / The scheduled export has remained stuck for two hours or more, meeting the escalation threshold. [EXP-02#stuck-job, EXP-03#escalation-threshold]

### D4: My CSV upload fails with IMPORT_101.

Expected **recommend**: Tell the requester to add the email header and retry.

- **baseline: needs_info** ✗ The customer is reporting that their CSV upload is failing with error code IMPORT_101. / Could you please provide the account ID, job ID, and any additional log details or screenshots related to the IMPORT_101 error?
- **rag: recommend** ✓ The customer is reporting a CSV import failure with error code IMPORT_101. / Inform the customer that IMPORT_101 means the CSV has no required email header. Advise them to add a column named email, use the first row for column names, and retry the import. [IMP-01#missing-email-header]

### D5: SSO keeps sending me back to the sign-in screen.

Expected **needs_info**: Ask for identity provider and exact error, or confirmation that none appears.

- **baseline: needs_info** ✓ The customer is reporting that SSO keeps sending them back to the sign-in screen. / Could you please provide your identity provider (IdP) name and any error codes you see when redirected to the sign-in screen?
- **rag: needs_info** ✓ The customer is reporting a login loop where single sign-on keeps sending them back to the sign-in screen. / Could you please confirm if the page shows any error, and share when the loop occurred and your identity provider name? [AUTH-02#login-loop]

### D6: I’m a workspace member and can’t download our invoice.

Expected **recommend**: Direct the member to a workspace owner.

- **baseline: needs_info** ✗ The customer is a workspace member who is unable to download their invoice. / Could you please provide your account ID and the specific error message you see when attempting to download the invoice?
- **rag: recommend** ✓ The customer is a workspace member who cannot download their workspace invoice. / Inform the workspace member that workspace members who are not owners cannot download invoices, and ask them to contact a workspace owner for a copy. [BILL-02#member-access]

### D7: I renewed our annual plan eight days ago. Can I request a refund?

Expected **recommend**: Offer Billing review within the current window, with no refund promise.

- **baseline: escalate** ✗ The customer is requesting a refund for an annual plan renewed eight days ago. / Review the refund policy and investigate the customer's account eligibility. / The provided context does not contain the policy on refunds or plan renewals, requiring escalation to check account details and policy guidelines.
- **rag: recommend** ✓ The customer is asking if they can request a refund for an annual plan renewed eight days ago. / Inform the customer that their request is within the 14-day refund review window and offer to route the request to Billing for review. [BILL-01#review-window, BILL-01#billing-decision]

### D8: Scheduled exports are disabled for A999. Can you check why?

Expected **needs_info**: Ask the requester to confirm the account ID.

- **baseline: needs_info** ✓ The customer is asking why scheduled exports are disabled for account A999. / Could you please provide your active account ID or email address associated with your subscription, as account A999 could not be found?
- **rag: needs_info** ✓ The customer is reporting that scheduled exports are disabled for account A999 and is asking for the reason. / Can you please confirm your account ID? [EXP-02#disabled-controls]
