# NuvaLyf UAT checklist (pilot clinic)

User acceptance testing with the pilot clinic, run on the staging server with realistic but **not real** patient data. Each person tests their own role using the [user guide](user-guide/README.md) for it.

**How to use it:** tick each item when it works as described. If it doesn't, write the issue number in the **Notes** column. Retest after fixes. Sign-off needs every **Must** item ticked and no open issue of severity High.

| Severity | Meaning |
| --- | --- |
| High | Wrong clinical or financial data, data visible to the wrong person, or a role cannot do its daily job |
| Medium | Workaround exists, but the task is slow or confusing |
| Low | Cosmetic or wording |

## 0. Before UAT (project team)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 0.1 | Staging deployed over https; `/api/health` shows `database: ok`, `worker: ok` | ✓ | | |
| 0.2 | Pilot clinic onboarded with the plan it will buy | ✓ | | |
| 0.3 | One account per tester, roles as in real life | ✓ | | |
| 0.4 | Nightly backup running; one restore drill passed on staging | ✓ | | |
| 0.5 | WhatsApp test number connected (or `WHATSAPP_DRIVER=log` agreed) | | | |

## 1. Sign-in and accounts (everyone)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 1.1 | Sign in with clinic code, email and one-time password; forced to set a new one | ✓ | | |
| 1.2 | Wrong password several times is eventually refused for a while | ✓ | | |
| 1.3 | Menu shows only your role's screens; typing another screen's address shows "Not available for your role" | ✓ | | |
| 1.4 | Admin disables an account: that person is signed out on their next click | ✓ | | |
| 1.5 | Changing your password signs you out on your other devices | | | |
| 1.6 | On a plan with 1 Doctor: a second doctor account is refused with "contact NuvaLyf"; disabling the first frees the place | ✓ | | |
| 1.7 | Platform Admin sets the clinic to 3 doctors with an invoice reference: the clinic can add 2 more at once; the change is in the console audit | ✓ | | |

## 2. Clinic Admin setup

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 2.1 | Clinic settings and letterhead saved; letterhead appears on a prescription PDF and invoice PDF | ✓ | | |
| 2.2 | Services created with the clinic's real prices | ✓ | | |
| 2.3 | Staff created; a doctor without a registration number cannot sign | ✓ | | |
| 2.4 | Doctor weekly hours, split shifts and services set; booking offers only those slots | ✓ | | |
| 2.5 | Leave day added; the doctor cannot be booked that day; already-booked patients are flagged | ✓ | | |
| 2.6 | Medicine list reviewed; clinic's own medicines, prices and lab tests added | ✓ | | |
| 2.7 | A permission switched off for a role takes effect immediately | | | |
| 2.8 | Patient CSV import: a file with errors imports nothing and lists the problems; a clean file imports all | | | |

## 3. Front desk (Receptionist)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 3.1 | Register a patient; searching the same name or mobile again finds the existing record | ✓ | | |
| 3.2 | Registering a likely duplicate asks for a reason | ✓ | | |
| 3.3 | Book, reschedule, cancel (with reason) and mark no-show | ✓ | | |
| 3.4 | Check in a booked patient and add a walk-in; both appear in the queue in the right order | ✓ | | |
| 3.5 | Emergency admission goes to the front of the queue; record completed afterwards | ✓ | | |
| 3.6 | Messaging consent recorded and withdrawn; history shows both | | | |

## 4. Nurse and Doctor

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 4.1 | Nurse triages: vitals saved, abnormal values flagged, BMI shown | ✓ | | |
| 4.2 | Allergy recorded (or "No known allergies") and handed over; patient shows "Ready for doctor" | ✓ | | |
| 4.3 | Doctor's "Call next patient" picks emergencies first, then triaged patients | ✓ | | |
| 4.4 | Notes, diagnosis (ICD-10 search and favourites) and prescription saved | ✓ | | |
| 4.5 | Prescribing a medicine the patient is allergic to warns and requires a reason | ✓ | | |
| 4.6 | Prescribing two interacting medicines warns with the right severity | ✓ | | |
| 4.7 | Sign & finalise; afterwards nothing can be edited; an amendment can be added | ✓ | | |
| 4.8 | Prescription PDF is correct and legible, including the doctor's registration number | ✓ | | |
| 4.9 | A second doctor cannot edit the first doctor's open consultation without "Take over" | | | |
| 4.10 | Private note is not visible to another doctor or the Clinic Admin | | | |
| 4.11 | Nurse saves chief complaint, nursing notes and contact details; cannot edit diagnosis or prescription | ✓ | | |
| 4.12 | Doctor's queue shows the latest vitals with who took them and when | ✓ | | |
| 4.13 | Doctor's frequent medicines appear; a suggestion fills the form and the allergy check still runs | ✓ | | |
| 4.14 | Repeat last prescription leaves out anything with a serious warning | | | |

## 5. Lab (if in plan)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 5.1 | Ordered test appears on the lab worklist within a minute | ✓ | | |
| 5.2 | Result entered; it appears in the doctor's "Unread results" | ✓ | | |
| 5.3 | Critical result is clearly marked | ✓ | | |
| 5.4 | CBC shows its own parameters and the right range for the patient's sex | ✓ | | |
| 5.5 | Lab report prints correctly, with out-of-range values marked | ✓ | | |
| 5.6 | Pathologist has reviewed the reference ranges for every test in use | ✓ | | |
| 5.7 | Patient's results by date and trend chart are correct | | | |
| 5.8 | Opening a test shows its parameters with no Import, in an existing clinic too | ✓ | | |
| 5.9 | Technician adds a parameter; a value outside the range typed is flagged; it prints and shows in History | ✓ | | |
| 5.10 | PDF, JPG and PNG attach; a renamed file of another type and a file over 10 MB are refused | ✓ | | |
| 5.11 | Attached documents show on the patient record and consultation, and print after the report | ✓ | | |
| 5.12 | A portrait phone photo prints the right way up | | | |
| 5.13 | A document added after the doctor read the result returns it to Unread | ✓ | | |
| 5.14 | A result can be only a document, and needs an interpretation | | | |
| 5.15 | A removed document needs a reason, no longer opens or prints, and stays listed for the lab | ✓ | | |
| 5.16 | Receptionist cannot see or open lab documents | ✓ | | |

## 6. Billing

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 6.1 | Invoice for a visit includes the service and ordered lab tests | ✓ | | |
| 6.2 | Discount needs a reason; totals are correct to the paisa | ✓ | | |
| 6.3 | Part payment, then full payment; status goes Unpaid → Part paid → Paid | ✓ | | |
| 6.4 | Double-clicking "Record payment" records one payment | ✓ | | |
| 6.5 | Issued invoice cannot be edited; refund and void need a reason | ✓ | | |
| 6.6 | Day's collections on Billing match the cash drawer | ✓ | | |

## 7. Pharmacy (if in plan)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 7.1 | Signed prescription appears in the pharmacy queue | ✓ | | |
| 7.2 | Dispense picks the earliest-expiring batch; expired batches cannot be sold | ✓ | | |
| 7.3 | Cannot dispense more than prescribed; part fill leaves the rest on the queue | ✓ | | |
| 7.4 | Question to the doctor appears on their Today page; reply comes back | | | |
| 7.5 | Over-the-counter sale and receipt PDF | ✓ | | |
| 7.6 | Stock received, adjusted and written off; the ledger explains the on-hand figure | ✓ | | |
| 7.7 | Purchase order: the person who raised it cannot approve it; receiving adds stock | ✓ | | |
| 7.8 | A physical stock count of 10 medicines matches NuvaLyf | ✓ | | |
| 7.9 | A real supplier bill is typed in: totals match the paper bill to the paisa; stock rises by (qty + free) × units per pack | ✓ | | |
| 7.10 | An item new to the clinic (e.g. a needle) is added from the bill as a consumable; it cannot be prescribed | ✓ | | |
| 7.11 | A second supplier's spelling of the same item is found, remembered, and found directly on the next bill | ✓ | | |
| 7.12 | The same bill number from the same supplier is refused the second time | ✓ | | |
| 7.13 | The old software's item list and stock imported from CSV; a file with a bad row imports nothing | ✓ | | |
| 7.14 | Counter sale of whole strips and loose tablets in one sale: strip at its MRP, tablets at the tablet price; stock falls by the right number of tablets | ✓ | | |
| 7.15 | A strip cannot be dispensed against a course shorter than the strip; loose tablets can | ✓ | | |
| 7.16 | Clinic Admin connects the clinic's own OpenAI or Gemini key in AI services; Check key succeeds; only the last 4 characters are shown | | | |
| 7.17 | A real supplier-bill photo is read into rows with each connected AI; another clinic without a key sees only CSV import | | | |

## 1a. Security for licensing

| # | Check | Tested | Pass | Notes |
|---|---|---|---|---|
| 1a.1 | Two-step sign-in is optional: anyone can turn it on, and off again with a current code | ✓ | | |
| 1a.1b | With "Don't ask again on this computer today" ticked, the same browser asks only for the password until midnight; another browser, or an unticked box, asks for the code | ✓ | | |
| 1a.1c | The eye button shows and hides the password | ✓ | | |
| 1a.1d | With SMTP set, a new account's first sign-in emails a 6-digit code; entering it opens NuvaLyf, and later sign-ins do not ask again | ✓ | | |
| 1a.1e | Changing a staff member's email asks them to confirm the new address | ✓ | | |
| 1a.1f | On the server: the code email arrives from the clinic's Gmail address within a minute | | | |
| 1a.2 | Signing in asks for the code after the password; a wrong or reused code is refused | ✓ | | |
| 1a.3 | A recovery code works once | ✓ | | |
| 1a.4 | Another administrator resets a lost phone; the person sets it up again | ✓ | | |
| 1a.5 | On the server: `backup.sh` refuses to run without the public key, and its file cannot be opened without the private key | ✓ | | |
| 1a.6 | On the server: a backup is restored with the private key and `ops:verify-restore` passes | | | |
| 1a.7 | On the server: the database refuses a connection without TLS | | | |
| 1a.8 | On the server: `lsblk` or the provider shows the data disk encrypted | | | |
| 1a.9 | On the server: `check-log-retention.sh` passes | | | |
| 1a.10 | `ops:rotate-key -- --check` reports 0 everywhere | ✓ | | |

## 7c. Moving from the old software

| # | Check | Tested | Pass | Notes |
|---|---|---|---|---|
| 7.16 | A real closing stock export loads: batches, units and value equal the old software's report | | | |
| 7.17 | A file in strips cannot be checked until quantities are declared, and the worked examples read correctly | ✓ | | |
| 7.18 | Uploading the same file again, or a corrected copy, adds nothing | ✓ | | |
| 7.19 | Compare with stock here lists a batch changed by one strip | ✓ | | |
| 7.20 | A wrong load is reversed, and the corrected file goes in | ✓ | | |
| 7.21 | Closing stock report equals the signed old report; a past date shows that day's stock | ✓ | | |
| 7.22 | Two batches of one medicine bill at their own printed MRPs | ✓ | | |
| 7.23 | An expired batch is recorded, cannot be sold, and goes back to the supplier on a debit note | ✓ | | |
| 7.24 | Blind count: the expected figure is not on the screen or the sheet | ✓ | | |
| 7.25 | A sale during a count does not show as a shortage | ✓ | | |
| 7.26 | A difference needs a reason, then appears on the batch's ledger | ✓ | | |
| 7.27 | Opening dues equal the old outstanding report; a supplier can be paid against them | ✓ | | |
| 7.28 | A return on an old bill issues a credit note and appears in GSTR-1 | ✓ | | |

## 7a. Inpatient (if in plan)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 7a.1 | Patient admitted from their record; bed shows occupied; not in the outpatient queue | ✓ | | |
| 7a.2 | Toggle on: a 30-hour stay is charged 30 hours at daily rate / 24 | ✓ | | |
| 7a.3 | Toggle off: a 26-hour stay is charged 48 hours | ✓ | | |
| 7a.4 | Bed change charges each bed at its own rate | ✓ | | |
| 7a.5 | Advance and part payments reduce the balance; a double-click records one | ✓ | | |
| 7a.6 | Pharmacy sale and lab test appear on the bill | ✓ | | |
| 7a.7 | Discharge with a balance due is allowed; the balance shows on the summary | ✓ | | |
| 7a.8 | Summary drafts from the record, needs Condition at discharge, and locks when signed | ✓ | | |
| 7a.9 | Clinic Admin can change hours, rate or discount, each with a reason; others cannot | ✓ | | |

## 7b. Pharmacy edits

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 7b.1 | Patient found by name; prescription opens, including an older part-filled one | ✓ | | |
| 7b.2 | 15 of 30 days sold; the rest stays Part filled and can be collected later | ✓ | | |
| 7b.3 | Dose edited, medicine swapped and added; invoice shows what was given | ✓ | | |
| 7b.4 | Doctor's signed prescription is unchanged; doctor sees what was given | ✓ | | |
| 7b.5 | A swapped medicine the patient is allergic to shows a warning that must be ticked | ✓ | | |

## 8. Messaging (if in plan)

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 8.1 | "Check connection" succeeds with the clinic's WhatsApp number | ✓ | | |
| 8.2 | Appointment reminder arrives at the configured time for a consenting patient only | ✓ | | |
| 8.3 | Broadcast counts exclude patients without consent or mobile; only consenting patients receive it | ✓ | | |

## 9. Oversight

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 9.1 | Auditor sees who opened a patient record, but no clinical content | ✓ | | |
| 9.2 | Refused access attempts (from 1.3) appear as Critical | ✓ | | |
| 9.3 | Audit CSV export opens in Excel | | | |
| 9.4 | Reports totals match Billing for the same period | ✓ | | |
| 9.5 | Analyst sees no names or record numbers anywhere; small groups show "<5" | ✓ | | |
| 9.6 | Analyst cannot open a patient record by typing its address | ✓ | | |

## 10. Super Admin

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 10.1 | Onboard a second test clinic; its staff cannot see the pilot clinic's patients | ✓ | | |
| 10.2 | Suspend the test clinic: its staff are signed out and cannot sign in; restore works | ✓ | | |
| 10.3 | Rescue a locked-out clinic admin | ✓ | | |
| 10.4 | Console never shows patient names or records | ✓ | | |

## 11. A real day

| # | Check | Must | ✓ | Notes |
| --- | --- | --- | --- | --- |
| 11.1 | Run a full mock clinic session (at least 20 patients, all roles at once) without paper fallback | ✓ | | |
| 11.2 | Screens stay responsive with every workstation open | ✓ | | |
| 11.3 | Works on the clinic's actual devices and printers (desk PCs, tablet, receipt printer) | ✓ | | |
| 11.4 | Staff could do their job after reading only their guide and a short walkthrough | | | |

## Sign-off

| Role | Name | Date | Signature |
| --- | --- | --- | --- |
| Clinic owner / Clinic Admin | | | |
| Lead doctor | | | |
| Front desk lead | | | |
| Project lead | | | |

Open issues accepted at sign-off (Medium/Low only):
