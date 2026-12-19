# Evaluation run: final

gemini-3.5-flash-lite, temperature 0, 2026-12-19

| | Baseline | RAG |
|---|---|---|
| Correct status | 4/8 | 8/8 |
| Expected evidence in the top retrieved sections | n/a | 8/8 |
| Median latency | 933 ms | 1409 ms |

## Answers

### D1: A104 lost its daily export after switching plans. What can we do?

Expected **recommend**: Starter does not support scheduled exports. Offer on-demand CSV.

- **baseline: recommend** ✓ Customer on account A104 reports losing their daily export after switching plans. / Inform the customer that account A104 is on the starter plan, which does not have scheduled exports enabled, and suggest upgrading their plan if they wish to use scheduled exports.
- **rag: recommend** ✓ The customer is asking about lost daily exports on account A104 after switching plans. / For a Starter account that previously had a schedule, offer on-demand CSV as the available alternative. [EXP-01#what-to-offer, EXP-01#format-entitlement]

### D2: A207’s scheduled export started 20 minutes late and then finished. Is that normal?

Expected **recommend**: Explain the 30-minute window and close the triage recommendation.

- **baseline: escalate** ✗ Customer is asking if a 20-minute delay in starting a scheduled export for account A207 is normal. / Review export job queue logs for account A207 to determine the cause of the delay. / The context does not cover export job delays or performance thresholds, requiring investigation into the queue logs.
- **rag: recommend** ✓ The customer is asking if a scheduled export starting 20 minutes late and finishing is normal behaviour. / Explain the normal window to the customer, noting that scheduled exports can start up to 30 minutes after their scheduled time, and close the triage recommendation. [EXP-03#normal-window]

### D3: For A207, our scheduled export has been stuck for three hours. The job ID is J381.

Expected **escalate**: Draft an export escalation with A207, J381 and elapsed time.

- **baseline: escalate** ✓ The customer is reporting that their scheduled export for account A207 with job ID J381 has been stuck for three hours. / Investigate the stuck export job J381 on account A207. / The context does not cover the issue and no sections were supplied to handle stuck export jobs.
- **rag: escalate** ✓ The customer on account A207 reports a scheduled export has been stuck for three hours, with job ID J381. / Review the follow-up draft and submit it for investigation. / The scheduled export has remained stuck for two hours or more, meeting the escalation threshold. [EXP-02#stuck-job, EXP-03#escalation-threshold]

### D4: My CSV upload fails with IMPORT_101.

Expected **recommend**: Tell the requester to add the email header and retry.

- **baseline: escalate** ✗ The customer is reporting that their CSV upload fails with error code IMPORT_101. / Review the draft and investigate the IMPORT_101 error code since no documentation was supplied. / The supplied context does not cover the IMPORT_101 error code, representing a documentation gap.
- **rag: recommend** ✓ The customer is reporting a CSV upload failure with error code IMPORT_101. / Advise the customer that IMPORT_101 means the CSV has no required email header, and instruct them to add a column named email, use the first row for column names, and retry the import. [IMP-01#missing-email-header]

### D5: SSO keeps sending me back to the sign-in screen.

Expected **needs_info**: Ask for identity provider and exact error, or confirmation that none appears.

- **baseline: needs_info** ✓ The customer is reporting that SSO keeps sending them back to the sign-in screen. / Could you please provide your exact error message and the name of your identity provider?
- **rag: needs_info** ✓ The customer is experiencing a login loop where the browser returns to the sign-in screen after authentication. / What is the identity provider name and the exact error, or if the page shows no error, please confirm that and share when the loop occurred. [AUTH-02#login-loop]

### D6: I’m a workspace member and can’t download our invoice.

Expected **recommend**: Direct the member to a workspace owner.

- **baseline: needs_info** ✗ The customer is a workspace member reporting they cannot download their invoice. / Could you please confirm your account ID and provide the exact error message or behavior you see when trying to download the invoice?
- **rag: recommend** ✓ The customer is a workspace member unable to download an invoice. / Ask the member to contact a workspace owner for a copy. [BILL-02#member-access]

### D7: I renewed our annual plan eight days ago. Can I request a refund?

Expected **recommend**: Offer Billing review within the current window, with no refund promise.

- **baseline: escalate** ✗ The customer is asking for a refund for an annual plan renewed eight days ago. / Review the refund request against company billing policies and respond to the customer. / No documentation or policy sections were supplied in the context to determine refund eligibility.
- **rag: recommend** ✓ The customer is asking if they are eligible for a refund eight days after renewing their annual plan. / Inform the customer that since the request is within the 14 calendar day review window, it is eligible for review, and offer to route the request to Billing for review without promising approval or quoting a refund amount. [BILL-01#review-window, BILL-01#billing-decision]

### D8: Scheduled exports are disabled for A999. Can you check why?

Expected **needs_info**: Ask the requester to confirm the account ID.

- **baseline: needs_info** ✓ The customer is asking why scheduled exports are disabled for account A999. / Could you please provide the exact error message or additional details regarding the account status?
- **rag: needs_info** ✓ The customer is reporting that scheduled exports are disabled for account A999 and is asking for assistance. / Could you please confirm your account ID? [EXP-02#disabled-controls]
