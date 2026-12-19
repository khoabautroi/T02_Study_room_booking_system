# StudySpace sign-in and API permissions · #9

## First sign-in (UC-05)

1. Request a code using an eight-digit MSSV followed by `@student.hcmus.edu.vn`. New students do not need a preloaded account. The server stores a temporary challenge and sends the code before creating any account.
2. Verify the six-digit code within five minutes. The server consumes the challenge once, takes the MSSV from the verified address, creates a Student with a UTC creation time, and issues a JWT. Check `GET /api/v1/auth/me`. A later login reuses the same account.
3. Disabled accounts cannot re-register. Unrecognized staff addresses, aliases and additional domains cannot self-register. An existing ID binding or an account created during verification blocks enrollment. Never grant a role based on a client-supplied value.

For a local first-login test, use `99000002@student.hcmus.edu.vn` in the isolated demo below. Read the code in the demo terminal. For real delivery, restart the backend with the staging settings below and use a mailbox you control. Never send test messages to the synthetic addresses via Brevo.

## Try without Atlas or an email account

Use Python 3.12. In a virtual environment, start in `src/backend`.

```sh
python -m pip install -r requirements.txt
python -m pip install pytest httpx mongomock aiosmtpd
python -m pytest -q features/auth
python -m features.auth.test_auth
```

The last command starts a **local demo only** on 127.0.0.1:8000 with an in-memory database and a loopback SMTP inbox on port 18026. Only the demo prints synthetic email to its terminal. Never expose this runner or use it with real accounts. Restarting clears demo data and sessions.

1. In a second terminal in `src/frontend`, run `npm ci` then `npx expo start`. Use Android Emulator with the default API URL (10.0.2.2:8000). For a physical phone use a separately configured server over HTTPS via EXPO_PUBLIC_API_URL.
2. Choose **Lịch đặt của tôi** and enter **99000001@student.hcmus.edu.vn**. Choose **Gửi OTP**. Read the six digits in the backend terminal. Requesting a code alone leaves the visitor signed out.
3. Try a wrong code, then the correct code. The student returns to **Lịch đặt của tôi**. Sign out, select **Đăng nhập**, and try **library@hcmus.edu.vn** for the admin destination. Cancel should dismiss the modal. Follow the 60-second resend timer.
4. These are destination labels until the rooms, bookings and admin screens land. No booking is created by logging in. Keep the pending room, date and hours in the caller. Pass a Booking destination to SignIn and resume it from onSuccess. Recheck availability before submitting a hold. Session state is memory-only.

## HTTP contract

Prefix **/api/v1/auth**. Use JSON and HTTPS for deployed traffic.

| Method and path | Input | Result |
| --- | --- | --- |
| POST /request-otp | `{"email":"99000001@student.hcmus.edu.vn"}` | 202 with retryAfter in seconds. Eligible first-time students and active accounts receive mail. Acknowledgement alone does not prove delivery. |
| POST /verify-otp | Same email plus a string field named code containing the six digits | 200 with accessToken, tokenType Bearer, user.id and user.role |
| GET /me | Authorization header | 200 with id and role read from the account |

Send `Authorization: Bearer <accessToken>`. The Expo helper `authHeaders(session)` returns this header. Never send the owner's identity or role as proof of access. On 401 clear local session and sign in again. On 403 show access denied. A 422 means invalid input, 429 means wait, and 503 can indicate configuration or delivery failure. Keep tokens and codes out of issues, logs and screenshots.

## Khoa · #8

After merging both branches, replace the sandbox tokenHash dependency in bookings/api.py. Remove the local test student function and its bearer imports.

```python
from features.auth.api import student_id as student
# Existing hold/book routes can keep owner=Depends(student).
```

The dependency returns the signed-in student's MSSV string (for example 99000001). Use it for hold ownership, roster validation and student-only actions. For booking updates shared with librarians, load the booking server-side, call `check_owner(user, booking_owner_mssv)` before mutation and retain the business constraints. Never use an ID from the incoming body as the saved owner. Do not use the sandbox reset script on shared accounts.

## Gia Huy · #11

```python
from fastapi import Depends
from features.auth.api import current_user, require_admin, check_owner

# On a room write, maintenance or cross-owner admin endpoint:
# def create_room(payload: RoomInput, actor=Depends(require_admin)): ...
# On a shared booking endpoint:
# def update_booking(..., user=Depends(current_user)):
#     check_owner(user, stored_booking_owner_mssv)
```

Only public room search and details can omit these checks. The API loads the current role on each protected request. A disabled account loses access immediately. The admin dependency returns a User with id and role. The server never infers admin from an email domain.

## Real environment

Start with `python main.py` after setting backend-only environment variables outside the repository. Health remains available without auth configuration.

- AUTH_MONGO_URI for MongoDB Atlas, AUTH_DB (default studyspace), AUTH_SECRET (at least 32 random bytes, same secret across workers).
- EMAIL_PROVIDER=smtp (default, for the local relay) uses SMTP_HOST, SMTP_PORT (587 by default), SMTP_FROM and, when required, SMTP_USER and SMTP_PASSWORD. Non-loopback hosts require STARTTLS.
- AUTH_STUDENT_DOMAIN can add an approved student domain. AUTH_STAFF_DOMAIN defaults to hcmus.edu.vn. student.hcmus.edu.vn is accepted by default.
- Staff must be provisioned in **accounts** by an administrator. Normalize email to lowercase and keep it unique. PA3 accounts have an ObjectId, role Student or Admin, createdAt, and a studentId string for students. The sandbox also accepts string IDs with a configured role and email. Bare sandbox tokenHash records cannot sign in. Only trusted staff may assign roles.
- The service creates a unique sparse email index and an expiry index on **auth_codes**. Allow index creation. Only keyed digests of codes are stored. Server-side expiration is enforced independently of MongoDB cleanup.

Implementation defaults for this PR are five minutes and five attempts per OTP and one hour per JWT. A fresh request after cooldown replaces the previous challenge. Signing out discards the in-memory token. Test actual delivery, Atlas and the mobile network before release.

## Shared staging on Render

In the backend web service, set these environment variables privately. Replace all placeholders. Never put these values in Expo, screenshots, issues or source control.

```dotenv
AUTH_MONGO_URI=<Atlas application connection string>
AUTH_DB=studyspace
AUTH_SECRET=<persistent random secret of at least 32 bytes>
EMAIL_PROVIDER=brevo
BREVO_API_KEY=<Brevo API key, not an SMTP key>
BREVO_FROM=<verified sender address>
```

- **Atlas (#8)** — Use the existing team database name if different. Grant the backend database user access to that database and allow the backend outbound addresses. Confirm the same database contains accounts, rooms, slots and bookings. Changing configuration does not migrate data. Do not run the fixture reset on shared infrastructure. KHOA_BOOKING_MONGO_URI is for the isolated seed CLI only. Omit it from Render.
- **Delivery (#9)** — Verify the sender in Brevo and enable transactional email. Select brevo explicitly. The backend calls POST https://api.brevo.com/v3/smtp/email over HTTPS. It does not fall back to SMTP. A rejected request or timeout invalidates that challenge and returns 503. Provider acceptance does not guarantee inbox delivery.
- **Deploy (#11)** — Redeploy the backend after setting secrets. Keep AUTH_SECRET stable across instances. For local development only, put the same variables in the ignored src/backend/.env and run python -m uvicorn main:app --env-file .env from src/backend.
- **Verify (#9)** — Use your own eligible university mailbox, with or without an existing student account. POST /api/v1/auth/request-otp returns 202 even for an unknown account. Check the inbox and Brevo transactional logs. Verify the code once, call /api/v1/auth/me with the Bearer token, and check student access to /api/v1/bookings/notices returns 403. Repeat with an authorized admin. Do not share codes or tokens.
