# Clinic Admin guide

You run the clinic's setup: staff, roles, services, doctors' schedules, the medicine list, messaging and imports. You can read patient records and consultations, but you cannot write or sign clinical notes; that keeps the medical record in the hands of clinicians.

Your **Administration** menu has everything below. You also see the front-desk screens (Today, Queue, Appointments, Patients, Billing). For those, see the [Receptionist guide](receptionist.md).

## First-day setup checklist

Work through these in order when your clinic is new:

1. **Clinic settings:** name, contact details, letterhead and timezone.
2. **Services:** what you charge for (consultation, follow-up, dressing, ...).
3. **Staff:** create an account for everyone. Doctors need their registration number before they can sign.
4. **Schedules:** each doctor's weekly hours and the services they offer.
5. **Medicines & catalogues:** review the starter medicine list; add your own medicines, consumables, instruments and lab tests. If the pharmacy is moving from other software, the pharmacist can import the item list and opening stock (see the [Pharmacist guide](pharmacist.md#importing-items-and-opening-stock)).
6. **Messaging** (if your plan includes WhatsApp): connect your WhatsApp Business number.
7. **AI services** (optional, with the pharmacy): connect your clinic's OpenAI or Gemini account so the pharmacy can read photos of bills and stock lists.
8. **Import patients** if you are moving from another system.

Turn on two-step sign-in for your own account: your role can see every patient's record and change who has access (see [Signing in](README.md#two-step-sign-in)). It is optional for everyone, so encourage your staff to turn it on too. If you lose your phone and recovery codes, another Clinic Admin can reset it; if you are the only one, the platform's Super Admin can rescue your account.

## Clinic settings

**Clinic settings** has one form with a single **Save settings** button:

- **Identity:** name, phone, email, address, city, website.
- **Letterhead:** **Letterhead lines** and **Footer** appear on prescriptions, invoices and receipts.
- **Operations:** **Timezone**, **Currency** and **Calendar slot length** (5 to 30 minutes).
- **Analytics** (if your plan has it): **Hide counts below** sets how small a group must be before analytics hides it. The minimum is 3; 5 is common.

## Staff

**Staff** lists everyone, with how many are **Awaiting first sign-in** and how many doctors have **No reg. no.**

To add someone:

1. Click **Add staff**.
2. Enter their name and **Email (sign-in)**, and tick their **Roles**. A person can hold several roles.
3. For doctors, fill in **Doctor details**: specialty, **Medical registration number** and **Registration council**. Without a registration number a doctor cannot sign consultations.
4. Click **Create account**, copy the one-time password and give it to them in person or securely. It is shown only once.

In the staff list, **Email not confirmed** means that person has not yet entered the code emailed to them at their first sign-in. Changing someone's email asks them to confirm the new address at their next sign-in.

### Accounts on your plan

Your plan sets how many active accounts you can have for some roles, for example 1 Doctor, 1 Nurse and 1 Receptionist. **Accounts on your plan**, at the top of **Staff**, shows each limited role as *in use of allowed*, marked **Full** when every place is taken. A full role cannot be ticked for a new person or added to someone's roles, and enabling a disabled account needs a free place in each of its roles. Disabling someone who has left frees their place. To get more accounts, contact NuvaLyf; the change applies as soon as it is made.

Open a staff member to edit their profile and roles (**Save changes**), **Issue new password** if they forget theirs, **Reset** their two-step sign-in if they lose their phone, or **Disable** their account when they leave. Disabling signs them out at once; their past work stays in the record. **Enable** restores access.

## Roles & permissions

Each role starts with sensible defaults: Clinic Admin, Receptionist, Nurse, Doctor, Pharmacist, Lab Technician, Analyst and Auditor. Pick a role on the left and switch individual permissions on or off. Some items are locked as a **Safety rule** (for example, the Analyst role can never see patient records). **Reset to defaults** undoes your changes to a role.

Changes apply immediately to everyone with that role.

## Services

**New service:** name, **Duration (minutes)**, **Price** and an optional description. Untick **Bookable** to hide a service from booking without deleting it.

## Schedules and leave

**Schedules** lists every doctor's working days and hours. Click **Edit** for a doctor:

- **Weekly hours:** **Add hours** for a day, **Add shift** for a split day (for example a morning and evening session). **Mon–Fri** copies a day's hours to every weekday.
- **Services offered:** what patients can book with this doctor.
- Click **Save schedule**.
- **Leave days:** pick the **Day**, add a **Reason** and click **Add leave**. Nobody can book the doctor that day. If patients are already booked, you see **{n} booked: move them**. Reschedule them from **Appointments**.

## Medicines & catalogues

Each tab holds one list your clinic controls:

| Tab | What it is |
| --- | --- |
| Medicines & supplies | Everything the clinic stocks, with a **Price per unit** (sold loose) and an optional **Price per pack** (a whole strip, usually its MRP; empty means units × unit price). **Medicines** can be prescribed and carry default dose, frequency and duration; **consumables** (needles, gauze) and **instruments** are only stocked and sold. Each item can have **Other names**: other brands or suppliers' spellings, so bills and searches find it |
| Interactions | Pairs of medicines that warn the doctor, with a severity |
| Allergy classes | Groups such as penicillins, so an allergy warns on every medicine in the class |
| Prescribing presets | Quick-pick dose and frequency combinations |
| Diagnosis codes | Your clinic's favourite ICD-10 codes |
| Vital ranges | What counts as low, high or critical for each vital sign |
| Lab tests | Tests doctors can order, with sample, unit, reference range and price |

**Add from Indian medicine list** searches about 2.5 lakh Indian brands by name. **Add** copies one into your list with its generic name, composition strength, form, manufacturer and pack size, ready to prescribe and stock. Prices are not copied: the list's MRPs date from when it was compiled and are shown only as a hint, so set prices yourself or let the first supplier bill set them from its MRP. Each entry is added once; an item you already have by the same name is linked rather than duplicated.

When new entries are added to the built-in starter list, a banner offers **Import N new entries**. It only adds; it never changes or removes your own entries. **Deactivate** hides an entry from new prescriptions and orders without affecting past records.

## Lab tests and ranges

Under **Medicines & catalogues > Lab tests**, open a test to see what it reports. Add or edit parameters, and set reference ranges by sex and age. A starter test gets its parameters by itself the first time the lab opens it, or choose **Import** to load them all now. The starter ranges are typical adult values: have your pathologist check them before use.

## Beds and inpatient billing

Under **Beds & inpatient**, add bed categories with a price per day, then beds.

**Charge beds by the hour:** on, a 30-hour stay is charged 30 hours. Off, stays are charged in full 24-hour blocks, so 26 hours is charged as 48. **Minimum hours charged** applies to short stays. Changes apply to patients admitted afterwards.

You also choose the discharge summary sections and can add your own. On a bill you can change bed hours or rates, give a discount or strike out a charge; each needs a reason and is recorded.

## WhatsApp messaging

You need a WhatsApp Business account with the Cloud API set up in Meta Business Manager.

1. In **Messaging**, under **Connection and reminders**, enter the **Phone number ID**, **WhatsApp business account ID**, **Display number** and **Access token**. The token is stored encrypted and never shown again.
2. Tick **Messaging on**. For reminders, tick **Appointment reminders**, choose how many hours before, and enter your approved **Reminder template** name and **Template language**.
3. Click **Save**, then **Check connection**.
4. Under **Broadcast templates**, **Add template** for each template Meta has approved for broadcasts.

Messages go only to patients who have agreed (see **Messaging consent** on each patient's page). Sending happens in the background; the stats at the top show what was sent, what is waiting and what failed.

To send a broadcast, see **Broadcasts** in the [Receptionist guide](receptionist.md#broadcasts).

## AI services

The pharmacy can read photos and screenshots of supplier bills and stock lists into rows that staff check before importing. It uses your clinic's own AI account: your key is used only for your clinic, and OpenAI or Google bills you directly.

1. Create a key: for **OpenAI** at platform.openai.com (API keys); for **Gemini** at aistudio.google.com (Get API key), on a Google Cloud project with billing turned on. On Google's free tier, Google may use what is sent to improve its products.
2. In **AI services**, paste the key into **OpenAI API key** or **Gemini API key** and click **Save**. You can connect one or both. The key is stored encrypted and never shown again; the badge shows its last 4 characters so you can tell which key is stored.
3. Click **Check OpenAI key** or **Check Gemini key** to confirm it works. This costs nothing.
4. With both connected, choose which one is **Offer first**. Each person can pick the other on the import page, and if one is unavailable the other reads the photo.

To replace a key, paste the new one and save. To disconnect, tick **Remove the key** and save. Leave **Model** blank unless your provider tells you to use another model; it must be able to read images.

## Importing patients

1. Prepare a CSV file with the columns listed under **Columns**. `first_name` and `sex` are required, plus either `date_of_birth` or `age`. Consent columns take yes/no.
2. **Choose a CSV file** (up to 2,000 patients and 2 MB) and click **Check file**.
3. If any row has a problem, NuvaLyf lists every problem and imports nothing. Fix the file and check it again.
4. When every row passes, click **Import N patients**. Either all rows are imported or none are.

## Reports

**Reports** shows collections, outstanding payments and visit volume for the last **7 days**, **30 days** or **90 days**: collections per day and by payment method, outstanding invoices by age, visits per day and by doctor.

## Audit trail

**Audit trail** opens the compliance panel, where you can see who did what and when. See the [Auditor guide](auditor.md).
