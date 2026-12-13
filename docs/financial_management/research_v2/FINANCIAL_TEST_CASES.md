# Financial Test Cases

## 1. Functional requirement tests

| TC | FR | Scenario | Expected |
|---|---|---|---|
| TC-001 | FR-001 | create two operating units under one legal entity | receivable/payable owned by legal entity, unit retained as dimension |
| TC-002 | FR-002 | contract changes after booking snapshot | existing booking keeps old version |
| TC-003 | FR-003 | maker changes beneficiary account | cannot use before checker approval, old payout keeps old snapshot |
| TC-004 | FR-004 | policy version changes next day | new booking uses new rule, old booking unchanged |
| TC-005 | FR-005 | concurrent reserves exceed budget | only valid reserve succeeds, available never negative |
| TC-006 | FR-006 | one passenger mismatches | subsidy apply fails and identifies safe mismatch details |
| TC-007 | FR-007 | online payment confirmed | funding + journal created exactly once |
| TC-008 | FR-008 | hotel collects customer portion | AIRREST bank unchanged, hotel payable offset correct |
| TC-009 | FR-009 | under/over/late/duplicate cash | exception/refund path, no silent balance corruption |
| TC-010 | FR-010 | booking confirmed before recognition | projected obligation only |
| TC-011 | FR-011 | recognition event replay | one recognized obligation and one journal |
| TC-012 | FR-012 | hotel owes recovery while AIRREST owes payout | balances remain separate until approved netting |
| TC-013 | FR-013 | post journal | debit equals credit |
| TC-014 | FR-014 | correct posted journal | original immutable, reversal/adjustment linked |
| TC-015 | FR-015 | allocate same cash concurrently | total allocation never exceeds confirmed amount |
| TC-016 | FR-016 | bank cash import/reconcile | cash position matches confirmed/reconciled lines |
| TC-017 | FR-017 | payout timeout | status UNKNOWN, amount remains reserved |
| TC-018 | FR-018 | FULL payout would exceed advance limit | payout blocked or eligible 0 |
| TC-019 | FR-019 | generate same settlement twice | deterministic no duplicate lines |
| TC-020 | FR-020 | hotel requests payout then cycle day runs | no duplicate reservation/request |
| TC-021 | FR-021 | same balance under 3 payout policies | formulas produce expected eligible amounts |
| TC-022 | FR-022 | refund online subsidy booking | correct source waterfall and balanced journal |
| TC-023 | FR-023 | dispute 100k on payable 500k | only undisputed amount remains eligible per policy |
| TC-024 | FR-024 | refund and payout race | at most one operation reserves conflicting amount |
| TC-025 | FR-025 | duplicate bank incoming line | one cash transaction only |
| TC-026 | FR-026 | payer pays partial receivable | receivable reduced by confirmed partial only |
| TC-027 | FR-027 | bank payout amount mismatch | exception, payout not marked success |
| TC-028 | FR-028 | receivable passes due date | correct aging bucket and risk action |
| TC-029 | FR-029 | terminate partner with open balance | termination blocked/closeout workflow active |
| TC-030 | FR-030 | suspicious bank change + payout | risk hold/approval rule triggered |
| TC-031 | FR-031 | GL export | immutable batch, debit/credit totals agree |
| TC-032 | FR-032 | post into closed period | rejected until controlled reopen |
| TC-033 | FR-033 | invoice event without approved rule | no auto invoice, exception/open decision |
| TC-034 | FR-034 | compare operational and accounting report | basis labels and amounts trace independently |
| TC-035 | FR-035 | trace payout to booking | full chain booking→obligation→journal→instruction→bank line |
| TC-036 | FR-036 | worker crash after DB commit | outbox retries without duplicate financial effect |

## 2. Gap regression tests

| TC | Gap | Acceptance assertion |
|---|---|---|
| TC-G001 | GAP-01 | admin user never becomes debtor/creditor identity |
| TC-G002 | GAP-02 | production gate fails while legal role decision missing |
| TC-G003 | GAP-03 | operational legacy ledger cannot satisfy V2 posting check alone |
| TC-G004 | GAP-04 | obligation recognition event and timestamp are explicit |
| TC-G005 | GAP-05 | owed amount can differ from payout eligible without data loss |
| TC-G006 | GAP-06 | each payout source traces to allowed funding purpose |
| TC-G007 | GAP-07 | in-transit amount appears separately from cash and paid |
| TC-G008 | GAP-08 | booking, provider, bank and journal can be reconciled |
| TC-G009 | GAP-09 | unexplained bank difference is exception, not auto fee |
| TC-G010 | GAP-10 | direct cash has evidence and offset, no AIRREST cash inflation |
| TC-G011 | GAP-11 | refund selects correct funding/obligation source |
| TC-G012 | GAP-12 | reverse receivable supported without negative payable hack |
| TC-G013 | GAP-13 | netting requires explicit approved instruction |
| TC-G014 | GAP-14 | concurrent subsidy reserve cannot exceed budget |
| TC-G015 | GAP-15 | movement report reconciles opening + movements = closing |
| TC-G016 | GAP-16 | every financial event maps posting or no-post reason |
| TC-G017 | GAP-17 | closed period blocks mutation |
| TC-G018 | GAP-18 | partner statement acceptance/dispute trace retained |
| TC-G019 | GAP-19 | overdue debt triggers configured credit control |
| TC-G020 | GAP-20 | invoice automation disabled until approved matrix |
| TC-G021 | GAP-21 | production readiness blocked without legal approval |
| TC-G022 | GAP-22 | under/over amount never silently settles full booking |
| TC-G023 | GAP-23 | late payment refunded exactly once |
| TC-G024 | GAP-24 | concurrent entitlement consume yields one winner |
| TC-G025 | GAP-25 | old subsidy snapshot unaffected by policy edit |
| TC-G026 | GAP-26 | old booking finance snapshot unaffected by room price edit |
| TC-G027 | GAP-27 | payout uses approved beneficiary version snapshot |
| TC-G028 | GAP-28 | duplicate/out-of-order event is idempotent/version safe |
| TC-G029 | GAP-29 | timeout enters UNKNOWN and query precedes retry |
| TC-G030 | GAP-30 | refund/payout race cannot double-spend obligation |
| TC-G031 | GAP-31 | suspicious completion can be held and audited |
| TC-G032 | GAP-32 | offboarded hotel retains residual balance workflow |
| TC-G033 | GAP-33 | rejected subsidy after advance becomes recovery exposure |
| TC-G034 | GAP-34 | bad debt workflow preserves original receivable and write-off evidence |
| TC-G035 | GAP-35 | opening balance batch balances and is separately approved |
| TC-G036 | GAP-36 | cross-period result follows approved recognition rule |
| TC-G037 | GAP-37 | multiple legal entities never share balances implicitly |
| TC-G038 | GAP-38 | contract termination does not erase open obligations |
| TC-G039 | GAP-39 | DB/API cross-partner read denied |
| TC-G040 | GAP-40 | unbalanced journal cannot post |
| TC-G041 | GAP-41 | hotel can request eligible payout on demand |
| TC-G042 | GAP-42 | payout supports PROCESSING/UNKNOWN/FAILED safely |
| TC-G043 | GAP-43 | paid requires bank/manual approved evidence |
| TC-G044 | GAP-44 | finance event and outbox commit atomically |
| TC-G045 | GAP-45 | maker cannot approve own sensitive action |
| TC-G046 | GAP-46 | locked/closed period reopen requires controlled approval |
| TC-G047 | GAP-47 | per-room commission calculates 40k in 300k@10% + 200k@5% example |
| TC-G048 | GAP-48 | unified obligation covers PAYER, online and AT_HOTEL |
| TC-G049 | GAP-49 | negative hotel balance creates receivable, no negative payout |
| TC-G050 | GAP-50 | aging report ties to receivable control total |
| TC-G051 | GAP-51 | later bank master edit cannot change existing instruction beneficiary |
| TC-G052 | GAP-52 | three policy formulas tested with same funding set |
| TC-G053 | GAP-53 | configured cycle reminder is idempotent and skips open request |
| TC-G054 | GAP-54 | accounting report cannot be confused with operational realized metric |
| TC-G055 | GAP-55 | refund retry only after provider status/idempotency safety check |
| TC-G056 | GAP-56 | dispute evidence, amount hold and resolution audit retained |
| TC-G057 | GAP-57 | contract version is present on obligation/journal source |
| TC-G058 | GAP-58 | tax automation remains gated until approval |
| TC-G059 | GAP-59 | finance master update uses effective version, no silent retroactive mutation |
| TC-G060 | GAP-60 | failed/stuck finance job appears in monitored exception queue |

Tổng test case thiết kế là **96** gồm 36 functional tests và 60 gap regression tests.

