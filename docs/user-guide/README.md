# NuvaLyf user guide

Pick the guide for your role. If you hold more than one role (for example Clinic Admin and Doctor), read each; your menu shows everything your roles allow.

| Role | Guide | You will mostly use |
| --- | --- | --- |
| Super Admin / operator | [super-admin.md](super-admin.md) | The operations console: onboarding clinics, plans, suspensions |
| Clinic Admin | [clinic-admin.md](clinic-admin.md) | Staff, roles, services, schedules, medicines, messaging, reports |
| Receptionist | [receptionist.md](receptionist.md) | Patients, appointments, queue, billing |
| Nurse | [nurse.md](nurse.md) | Triage: vitals, allergies, notes, hand over |
| Doctor | [doctor.md](doctor.md) | Consultations, prescriptions, lab orders, signing |
| Lab Technician | [lab-technician.md](lab-technician.md) | The lab worklist |
| Pharmacist | [pharmacist.md](pharmacist.md) | Dispensing, sales, stock, purchase orders |
| Analyst | [analyst.md](analyst.md) | De-identified analytics and cohorts |
| Auditor | [auditor.md](auditor.md) | The audit trail |

## For everyone

### Signing in

1. Go to your clinic's NuvaLyf address and open **Sign in**.
2. Enter the **Clinic code** your administrator gave you (for example `sunrise-clinic`), your **Email** and **Password**, then **Sign in**.
3. The first time, you sign in with a one-time password. NuvaLyf asks you to **Choose a new password**. The one-time password counts as your **Current password**. Your new password must be at least 10 characters.
4. **Confirm your email, once.** NuvaLyf emails a 6-digit code to your address (check spam if it has not arrived). Type it in; six digits confirm by themselves. The code expires in 10 minutes, and **Send a new code** works after a minute. After this, signing in never asks for it again, unless your administrator changes your email address. Wrong address? **Sign out** and ask your administrator to correct it.

Forgot your password? Ask your Clinic Admin. They can issue a new one-time password.

### Two-step sign-in

With two-step sign-in on, signing in also needs the 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or similar). Someone who learns your password still cannot get in.

- **It is optional, and strongly recommended for Clinic Admins.** Turn it on, or off again, under **My account > Two-step sign-in**. Switching it off needs a current code.
- **Setting up:** click **Set up two-step sign-in**. In your app, tap **+** to add an account and scan the QR code on the screen. If you cannot scan it, open **Can't scan it? Enter a key instead**, choose "Enter a setup key" in the app and type the key shown; on your phone, **Open it in the authenticator app** does this for you. Then enter the code the app shows.
- **Recovery codes:** ten codes appear once. Save them away from your phone. Each one signs you in once if the phone is lost.
- **Signing in:** after your password, type the newest code from the app; six digits sign you in by themselves. A code works once: if it is refused, wait for the next one.
- **Once a day per computer:** **Don't ask again on this computer today** is ticked under the code. That computer then asks only for your password until midnight. Untick it on a computer other people use. Changing your password, or a reset of your two-step sign-in, makes every computer ask again.
- **Lost your phone?** Use a recovery code, or ask your Clinic Admin to **Reset** two-step sign-in. You then set it up again.

The **eye** button in a password box shows what you typed, to check it before signing in; press it again to hide it.

You are signed out automatically 8 hours after signing in, even if you are active, so sign in at the start of each shift. You are also signed out if your password or access changes.

### Finding your way

- The menu on the left shows only what your role can use. **Collapse** makes it narrow; **Sign out** is at the bottom.
- The sun/moon button at the top switches between light and dark mode.
- **My account** shows your name, clinic, roles and (for doctors) your registration number. **Change password** there signs you out everywhere else.
- If you open a page your role cannot use, you see **Not available for your role** and a button back to your home page.
- Queue, Today, Lab and Pharmacy screens refresh themselves every 30 to 60 seconds while they are open. You do not need to reload.

### Emergencies

Staff who can admit emergencies see a red **Emergency** button at the top of every screen.

1. Click **Emergency**.
2. Enter a **Description** (for example "Unknown male, approx 40, road accident"). Add **Sex**, **Approx. age** and the **Phone of person who brought them** if known.
3. Click **Admit to front of queue**.

The patient gets a record number and goes straight to the top of the queue, marked **Emergency**. Reception completes the record later (**Complete record** on the patient's page or on Today).
