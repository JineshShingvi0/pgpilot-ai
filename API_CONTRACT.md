# PGPilot AI — API Contract (v1.0 Draft)

> **Status:** Draft for Frontend & Backend Alignment  
> **Base URL (Local):** `http://localhost:8000`  
> **OpenAPI / Swagger Docs:** `GET /docs` | `GET /redoc` | `GET /openapi.json`  
> **Currency:** All monetary amounts in JSON are in **INR** (`number` / decimal with up to 2 decimal places, e.g. `12500.00`), except gateway checkout amounts explicitly suffixed with `_paise` (integer, e.g. `1250000` = ₹12,500.00).  
> **Timestamps:** ISO-8601 UTC strings (e.g. `2026-12-24T08:30:00Z`). Dates are `YYYY-MM-DD`.

---

## 1. Conventions, Auth & Errors

### Authentication Header
Protected endpoints require:
```http
Authorization: Bearer <access_token>
```

### Roles (RBAC)
- `owner` — PG portfolio owner/operator. Scoped strictly to properties they own (`owner_id == current_user.id`).
- `student` — Resident/tenant. Scoped strictly to their own tenancy, rent ledger, payments, and complaints.
- `public` — Unauthenticated endpoints (health, auth, signed payment webhooks).

### Standard Pagination Query & Envelope
List endpoints accept `limit` (default `20`, max `100`) and `offset` (default `0`):
```json
{
  "items": [],
  "total": 42,
  "limit": 20,
  "offset": 0
}
```

### Standard Error Response
```json
{
  "detail": "Bed is not available for move-in",
  "error_code": "BED_NOT_VACANT"
}
```
Validation errors (`422 Unprocessable Entity`):
```json
{
  "detail": "Validation error",
  "error_code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "body.monthly_rent",
      "message": "Input should be greater than 0"
    }
  ]
}
```
Common status codes: `400`, `401` (invalid/expired JWT), `403` (role or ownership mismatch), `404`, `409` (conflict/duplicate/bed already occupied), `422`, `429` (rate limit exceeded).

### Rate-Limited Endpoints
- `/api/auth/*`: 10 requests / minute per IP
- `/api/payments/orders`, `/api/payments/verify`, `/api/payments/manual`: 20 requests / minute per user
- `/api/ai/query`: 15 requests / minute per user

---

## 2. Health Check

### `GET /api/health`
- **Auth:** `public`
- **Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "pgpilot-ai-backend",
  "version": "1.0.0",
  "database": "connected",
  "redis": "connected",
  "timestamp": "2026-12-24T08:30:00Z"
}
```

---

## 3. Auth & User Lookup

### `GET /api/auth/config`
- **Auth:** `public`
- **Response `200 OK`:**
```json
{
  "google_enabled": true,
  "google_client_id": "1234567890-xxxx.apps.googleusercontent.com",
  "password_registration_enabled": true
}
```

### `POST /api/auth/google`
- **Auth:** `public`
- **Purpose:** Verify Google Identity Services `id_token` server-side (`email_verified === true`) plus server-side age check from `date_of_birth`. Users under 18 require `parent_email` (`@gmail.com`) and remain locked until parental Gmail consent is approved.
- **Request Body:**
```json
{
  "id_token": "<google_gsi_id_token>",
  "role": "student",
  "phone": "+919876543210",
  "date_of_birth": "2009-05-14",
  "parent_email": "parent.sharma@gmail.com"
}
```
- **Response `200 OK` (Authenticated):**
```json
{
  "requires_onboarding": false,
  "requires_parent_consent": false,
  "user": {
    "id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
    "full_name": "Aarav Sharma",
    "email": "aarav.sharma@gmail.com",
    "phone": "+919876543210",
    "role": "student",
    "auth_provider": "google",
    "email_verified": true,
    "is_minor": false,
    "age_verified": true,
    "consent_status": "not_required",
    "is_active": true,
    "created_at": "2026-12-24T08:30:00Z"
  },
  "access_token": "<jwt_access_token>",
  "refresh_token": "<jwt_refresh_token>",
  "token_type": "bearer",
  "expires_in": 3600
}
```
- **Response `200 OK` (Minor awaiting parental Gmail consent):**
```json
{
  "requires_onboarding": false,
  "requires_parent_consent": true,
  "consent_email_sent": true,
  "parent_email_masked": "p***@gmail.com",
  "email": "aarav.sharma@gmail.com",
  "full_name": "Aarav Sharma"
}
```

### `GET /api/auth/parent-consent/verify?token=...`
- **Auth:** `public` (rate-limited, SHA-256 hashed 48h one-time token)
- **Response `200 OK`:**
```json
{
  "minor_full_name": "Aarav Sharma",
  "minor_email_masked": "a***@gmail.com",
  "minor_role": "student",
  "minor_age": 17,
  "parent_email_masked": "p***@gmail.com",
  "google_verification_required": true,
  "expires_at": "2026-12-27T05:30:00Z"
}
```

### `POST /api/auth/parent-consent/approve`
- **Auth:** `public` (requires verified Google Sign-In matching `parent_email` when Google Sign-In is enabled)
- **Request Body:**
```json
{
  "token": "<raw_consent_token>",
  "parent_full_name": "Rajesh Sharma",
  "agreed": true,
  "parent_google_id_token": "<parent_google_gsi_id_token>"
}
```
- **Response `200 OK`:**
```json
{
  "status": "approved",
  "message": "Parental consent approved. Aarav Sharma can now sign in to PGPilot AI."
}
```

### `POST /api/auth/parent-consent/reject`
- **Auth:** `public`
- **Request Body:** `{ "token": "<raw_consent_token>" }`

### `POST /api/auth/parent-consent/resend`
- **Auth:** `public` (requires minor's `id_token` or `email` + `password`; rate-limited 3/min)

### `POST /api/auth/register`
- **Auth:** `public`
- **Request Body:**
```json
{
  "full_name": "Aarav Sharma",
  "email": "aarav.sharma@example.com",
  "phone": "+919876543210",
  "password": "StrongPassword123!",
  "role": "student"
}
```
  - `role`: `"owner"` | `"student"`
- **Response `201 Created`:**
```json
{
  "user": {
    "id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
    "full_name": "Aarav Sharma",
    "email": "aarav.sharma@example.com",
    "phone": "+919876543210",
    "role": "student",
    "is_active": true,
    "created_at": "2026-12-24T08:30:00Z"
  },
  "access_token": "<jwt_access_token>",
  "refresh_token": "<jwt_refresh_token>",
  "token_type": "bearer",
  "expires_in": 3600
}
```

### `POST /api/auth/login`
- **Auth:** `public`
- **Request Body:**
```json
{
  "email": "owner@pgpilot.ai",
  "password": "StrongPassword123!"
}
```
- **Response `200 OK`:** Same payload shape as `/api/auth/register`.

### `POST /api/auth/refresh`
- **Auth:** `public`
- **Request Body:**
```json
{
  "refresh_token": "<jwt_refresh_token>"
}
```
- **Response `200 OK`:**
```json
{
  "access_token": "<new_jwt_access_token>",
  "refresh_token": "<new_jwt_refresh_token>",
  "token_type": "bearer",
  "expires_in": 3600
}
```

### `GET /api/auth/me`
- **Auth:** `owner` | `student`
- **Response `200 OK`:**
```json
{
  "id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
  "full_name": "Rohan Verma",
  "email": "owner@pgpilot.ai",
  "phone": "+919811122233",
  "role": "owner",
  "is_active": true,
  "created_at": "2026-12-01T10:00:00Z"
}
```

### `GET /api/students/lookup?q=aarav`
- **Auth:** `owner`
- **Purpose:** Look up registered student accounts by email or phone when assigning a bed in the Move-In wizard.
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
      "full_name": "Aarav Sharma",
      "email": "aarav.sharma@example.com",
      "phone": "+919876543210",
      "has_active_tenancy": false
    }
  ]
}
```

---

## 4. Multi-Property Inventory (Properties, Rooms, Beds)

### `POST /api/properties`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "name": "PGPilot Koramangala Hive",
  "address_line": "42, 4th Block, 80 Feet Road",
  "area": "Koramangala",
  "city": "Bengaluru",
  "state": "Karnataka",
  "pincode": "560034",
  "gender_type": "coed",
  "amenities": ["wifi", "laundry", "meals", "cctv", "power_backup"]
}
```
  - `gender_type`: `"male"` | `"female"` | `"coed"`
- **Response `201 Created`:**
```json
{
  "id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
  "owner_id": "usr_owner_1",
  "name": "PGPilot Koramangala Hive",
  "address_line": "42, 4th Block, 80 Feet Road",
  "area": "Koramangala",
  "city": "Bengaluru",
  "state": "Karnataka",
  "pincode": "560034",
  "gender_type": "coed",
  "amenities": ["wifi", "laundry", "meals", "cctv", "power_backup"],
  "is_active": true,
  "total_rooms": 0,
  "total_beds": 0,
  "occupied_beds": 0,
  "vacant_beds": 0,
  "created_at": "2026-12-24T08:35:00Z"
}
```

### `GET /api/properties`
- **Auth:** `owner`
- **Query Params:** `area` (optional), `city` (optional), `is_active` (optional, default `true`), `limit`, `offset`
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "owner_id": "usr_owner_1",
      "name": "PGPilot Koramangala Hive",
      "address_line": "42, 4th Block, 80 Feet Road",
      "area": "Koramangala",
      "city": "Bengaluru",
      "state": "Karnataka",
      "pincode": "560034",
      "gender_type": "coed",
      "amenities": ["wifi", "laundry", "meals", "cctv", "power_backup"],
      "is_active": true,
      "total_rooms": 12,
      "total_beds": 28,
      "occupied_beds": 24,
      "vacant_beds": 4,
      "occupancy_rate": 85.71,
      "created_at": "2026-12-01T10:00:00Z"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

### `GET /api/properties/{property_id}`
- **Auth:** `owner`
- **Response `200 OK`:** Property object with embedded `rooms` and `beds` inventory tree:
```json
{
  "id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
  "name": "PGPilot Koramangala Hive",
  "area": "Koramangala",
  "city": "Bengaluru",
  "gender_type": "coed",
  "amenities": ["wifi", "laundry", "meals"],
  "is_active": true,
  "total_rooms": 1,
  "total_beds": 2,
  "occupied_beds": 1,
  "vacant_beds": 1,
  "rooms": [
    {
      "id": "rm_101",
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "room_number": "101",
      "floor": 1,
      "room_type": "double",
      "base_monthly_rent": 12000.00,
      "beds": [
        {
          "id": "bed_101_a",
          "room_id": "rm_101",
          "bed_label": "A",
          "status": "occupied",
          "effective_monthly_rent": 12000.00,
          "current_tenancy_id": "ten_001",
          "current_student_name": "Aarav Sharma"
        },
        {
          "id": "bed_101_b",
          "room_id": "rm_101",
          "bed_label": "B",
          "status": "vacant",
          "effective_monthly_rent": 12000.00,
          "current_tenancy_id": null,
          "current_student_name": null
        }
      ]
    }
  ]
}
```

### `PATCH /api/properties/{property_id}`
- **Auth:** `owner`
- **Request Body:** Partial property fields (`name`, `address_line`, `area`, `city`, `state`, `pincode`, `gender_type`, `amenities`, `is_active`).
- **Response `200 OK`:** Updated property summary object.

### `DELETE /api/properties/{property_id}`
- **Auth:** `owner`
- **Behavior:** Soft-deactivates property (`is_active = false`). Fails with `409` if any active/notice-period tenancies exist.
- **Response `200 OK`:**
```json
{
  "id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
  "is_active": false,
  "message": "Property deactivated"
}
```

### `POST /api/properties/{property_id}/rooms`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "room_number": "204",
  "floor": 2,
  "room_type": "double",
  "base_monthly_rent": 13500.00,
  "bed_labels": ["A", "B"]
}
```
  - `room_type`: `"single"` | `"double"` | `"triple"` | `"dorm"`
  - `bed_labels`: Optional list; if provided, beds are created atomically in `vacant` status.
- **Response `201 Created`:** Room object with created `beds`.

### `GET /api/properties/{property_id}/rooms`
- **Auth:** `owner`
- **Query Params:** `status` (optional bed filter: `vacant` | `occupied` | `reserved` | `maintenance`), `room_type` (optional)
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "rm_204",
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "room_number": "204",
      "floor": 2,
      "room_type": "double",
      "base_monthly_rent": 13500.00,
      "beds": [
        {
          "id": "bed_204_a",
          "room_id": "rm_204",
          "bed_label": "A",
          "status": "vacant",
          "monthly_rent_override": null,
          "effective_monthly_rent": 13500.00
        }
      ]
    }
  ],
  "total": 1
}
```

### `PATCH /api/rooms/{room_id}`
- **Auth:** `owner`
- **Request Body:** Partial (`room_number`, `floor`, `room_type`, `base_monthly_rent`).
- **Response `200 OK`:** Updated room object.

### `POST /api/rooms/{room_id}/beds`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "bed_label": "C",
  "monthly_rent_override": 11500.00
}
```
- **Response `201 Created`:** Created bed object (`status: "vacant"`).

### `PATCH /api/beds/{bed_id}`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "bed_label": "B",
  "status": "maintenance",
  "monthly_rent_override": 12500.00
}
```
  - Note: Cannot directly set `status` to `"occupied"` via PATCH; must use `/api/tenancies/move-in`. Cannot change status away from `"occupied"` while an active tenancy exists.
- **Response `200 OK`:** Updated bed object.

---

## 5. Guided Move-In / Move-Out Workflow (Tenancies)

### `POST /api/tenancies/move-in`
- **Auth:** `owner`
- **Behavior:** Atomic transaction (`SELECT ... FOR UPDATE` on bed): verifies bed is `vacant`, verifies student has no active tenancy, assigns bed (`status = "occupied"`), creates `tenancy`, creates security deposit ledger entry + first month's rent ledger entry (optional prorating supported).
- **Request Body:**
```json
{
  "student_id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
  "bed_id": "bed_101_b",
  "move_in_date": "2026-12-26",
  "monthly_rent": 12000.00,
  "security_deposit_amount": 24000.00,
  "billing_cycle_day": 5,
  "deposit_already_collected": false,
  "generate_first_month_rent": true,
  "notes": "Corner window bed requested"
}
```
- **Response `201 Created`:**
```json
{
  "tenancy": {
    "id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
    "student_id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
    "student_name": "Aarav Sharma",
    "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
    "property_name": "PGPilot Koramangala Hive",
    "room_id": "rm_101",
    "room_number": "101",
    "bed_id": "bed_101_b",
    "bed_label": "B",
    "status": "active",
    "move_in_date": "2026-12-26",
    "expected_move_out_date": null,
    "actual_move_out_date": null,
    "monthly_rent": 12000.00,
    "security_deposit_amount": 24000.00,
    "deposit_status": "pending",
    "billing_cycle_day": 5,
    "created_at": "2026-12-24T09:00:00Z"
  },
  "created_ledger_entries": [
    {
      "id": "led_dep_001",
      "charge_type": "security_deposit",
      "amount_due": 24000.00,
      "due_date": "2026-12-26",
      "status": "pending"
    },
    {
      "id": "led_rent_001",
      "charge_type": "rent",
      "billing_month": "2026-12-01",
      "amount_due": 2322.58,
      "due_date": "2026-12-26",
      "status": "pending"
    }
  ]
}
```

### `GET /api/tenancies`
- **Auth:** `owner` (all tenancies across owned properties)
- **Query Params:** `property_id`, `status` (`active` | `notice_period` | `moved_out`), `limit`, `offset`
- **Response `200 OK`:** Paginated list of tenancy objects.

### `GET /api/tenancies/my`
- **Auth:** `student`
- **Purpose:** Student's current and historical tenancies with full room/bed/property info.
- **Response `200 OK`:**
```json
{
  "active_tenancy": {
    "id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
    "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
    "property_name": "PGPilot Koramangala Hive",
    "property_area": "Koramangala",
    "room_id": "rm_101",
    "room_number": "101",
    "bed_id": "bed_101_b",
    "bed_label": "B",
    "status": "active",
    "move_in_date": "2026-12-26",
    "expected_move_out_date": null,
    "monthly_rent": 12000.00,
    "security_deposit_amount": 24000.00,
    "deposit_status": "paid",
    "billing_cycle_day": 5
  },
  "past_tenancies": []
}
```

### `GET /api/tenancies/{tenancy_id}`
- **Auth:** `owner` (must own property) | `student` (must own tenancy)
- **Response `200 OK`:** Full tenancy details + summary of unpaid dues.

### `POST /api/tenancies/{tenancy_id}/notice`
- **Auth:** `owner` | `student` (own tenancy)
- **Behavior:** Records planned move-out date and marks tenancy `status = "notice_period"`. Feeds upcoming vacancies & Vacancy Risk engine.
- **Request Body:**
```json
{
  "expected_move_out_date": "2027-01-31",
  "reason": "Relocating for internship"
}
```
- **Response `200 OK`:** Updated tenancy object (`status: "notice_period"`).

### `GET /api/tenancies/{tenancy_id}/move-out/preview`
- **Auth:** `owner`
- **Query Params:** `move_out_date` (optional, default today)
- **Response `200 OK`:**
```json
{
  "tenancy_id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
  "student_name": "Aarav Sharma",
  "move_out_date": "2027-01-31",
  "security_deposit_held": 24000.00,
  "unpaid_rent_total": 0.00,
  "open_ledger_items": [],
  "suggested_damage_deduction": 0.00,
  "estimated_net_refundable": 24000.00
}
```

### `POST /api/tenancies/{tenancy_id}/move-out`
- **Auth:** `owner`
- **Behavior:** Atomic transaction: records `move_out_settlements`, updates tenancy `status = "moved_out"`, sets `actual_move_out_date`, updates `deposit_status`, and atomically releases bed (`status = "vacant"`).
- **Request Body:**
```json
{
  "actual_move_out_date": "2027-01-31",
  "damage_deduction": 1500.00,
  "other_deductions": 0.00,
  "deduction_notes": "Wall repainting charge",
  "mark_deposit_refunded": true
}
```
- **Response `200 OK`:**
```json
{
  "tenancy_id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
  "tenancy_status": "moved_out",
  "bed_id": "bed_101_b",
  "bed_status": "vacant",
  "settlement": {
    "id": "stl_001",
    "security_deposit_held": 24000.00,
    "unpaid_rent_deduction": 0.00,
    "damage_deduction": 1500.00,
    "other_deductions": 0.00,
    "net_refundable_amount": 22500.00,
    "deduction_notes": "Wall repainting charge",
    "settlement_status": "refunded",
    "settled_at": "2027-01-31T11:15:00Z"
  }
}
```

---

## 6. Rent Ledger, Deposits & Payment Gateway

### `GET /api/rent-ledger`
- **Auth:** `owner` (filters: `property_id`, `student_id`, `status`, `charge_type`, `billing_month`) | `student` (own ledger only, filters: `status`, `charge_type`)
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "led_rent_2026_12",
      "tenancy_id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
      "student_id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
      "student_name": "Aarav Sharma",
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "property_name": "PGPilot Koramangala Hive",
      "room_number": "101",
      "bed_label": "B",
      "charge_type": "rent",
      "billing_month": "2026-12-01",
      "amount_due": 12000.00,
      "amount_paid": 0.00,
      "balance_due": 12000.00,
      "due_date": "2026-12-05",
      "status": "overdue",
      "created_at": "2026-12-01T00:05:00Z"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

### `POST /api/rent-ledger/generate`
- **Auth:** `owner`
- **Purpose:** Idempotently generate monthly rent invoices for all `active` / `notice_period` tenancies for a given month.
- **Request Body:**
```json
{
  "billing_month": "2027-01-01",
  "property_id": null
}
```
- **Response `200 OK`:**
```json
{
  "billing_month": "2027-01-01",
  "created_count": 24,
  "skipped_existing_count": 4
}
```

### `POST /api/payments/orders`
- **Auth:** `student` (own ledger entry) | `owner`
- **Behavior:** Server-side order creation via modular `PaymentGatewayAdapter` (Razorpay test mode default). Supports partial or full payment up to `balance_due`. Uses `idempotency_key` to prevent duplicate orders.
- **Request Body:**
```json
{
  "ledger_entry_id": "led_rent_2026_12",
  "amount": 12000.00,
  "gateway": "razorpay",
  "idempotency_key": "idem_led_rent_2026_12_v1"
}
```
- **Response `201 Created`:**
```json
{
  "payment_order_id": "pord_001",
  "ledger_entry_id": "led_rent_2026_12",
  "gateway": "razorpay",
  "gateway_order_id": "order_PgPilotTest12345",
  "amount": 12000.00,
  "amount_paise": 1200000,
  "currency": "INR",
  "key_id": "rzp_test_xxxxxxxxxx",
  "status": "created",
  "prefill": {
    "name": "Aarav Sharma",
    "email": "aarav.sharma@example.com",
    "contact": "+919876543210"
  }
}
```

### `POST /api/payments/verify`
- **Auth:** `student` | `owner`
- **Behavior:** Verifies HMAC-SHA256 payment signature server-side, idempotently records payment, updates `rent_ledger.amount_paid` & `status` (`partial` or `paid`), and issues a `payment_receipt`.
- **Request Body:**
```json
{
  "payment_order_id": "pord_001",
  "gateway": "razorpay",
  "gateway_order_id": "order_PgPilotTest12345",
  "gateway_payment_id": "pay_PgPilotTest98765",
  "gateway_signature": "e3b0c44298fc1c149afbf4c8996fb924..."
}
```
- **Response `200 OK`:**
```json
{
  "payment": {
    "id": "pay_001",
    "ledger_entry_id": "led_rent_2026_12",
    "amount": 12000.00,
    "payment_method": "razorpay",
    "gateway_payment_id": "pay_PgPilotTest98765",
    "status": "captured",
    "paid_at": "2026-12-24T09:15:00Z"
  },
  "ledger_status": "paid",
  "remaining_balance": 0.00,
  "receipt": {
    "id": "rcpt_001",
    "receipt_number": "PGP-2026-000142",
    "issued_at": "2026-12-24T09:15:00Z"
  }
}
```

### `POST /api/payments/manual`
- **Auth:** `owner`
- **Behavior:** Record offline cash, UPI, or bank-transfer payments manually and generate a receipt.
- **Request Body:**
```json
{
  "ledger_entry_id": "led_rent_2026_12",
  "amount": 6000.00,
  "payment_method": "upi_manual",
  "reference_number": "UPI4321987654",
  "notes": "Received partial rent via GPay"
}
```
  - `payment_method`: `"cash"` | `"upi_manual"` | `"bank_transfer"`
- **Response `201 Created`:** Same shape as `/api/payments/verify`.

### `POST /api/payments/webhook/{provider}`
- **Auth:** `public` (HMAC signature verified via header, e.g. `X-Razorpay-Signature`)
- **Behavior:** Verifies raw payload HMAC against `RAZORPAY_WEBHOOK_SECRET`, deduplicates by event ID in `webhook_events`, and idempotently reconciles `payment.captured` / `payment.failed`.
- **Response `200 OK`:**
```json
{
  "received": true,
  "event_id": "evt_123456789",
  "status": "processed"
}
```

### `GET /api/payments`
- **Auth:** `owner` (filters: `property_id`, `student_id`, `status`) | `student` (own payments)
- **Response `200 OK`:** Paginated list of payment records with `receipt_number`.

### `GET /api/payments/{payment_id}/receipt`
- **Auth:** `owner` | `student` (own payment)
- **Response `200 OK`:**
```json
{
  "id": "rcpt_001",
  "receipt_number": "PGP-2026-000142",
  "payment_id": "pay_001",
  "student_name": "Aarav Sharma",
  "property_name": "PGPilot Koramangala Hive",
  "room_number": "101",
  "bed_label": "B",
  "charge_type": "rent",
  "billing_month": "2026-12-01",
  "amount_paid": 12000.00,
  "payment_method": "razorpay",
  "gateway_payment_id": "pay_PgPilotTest98765",
  "paid_at": "2026-12-24T09:15:00Z",
  "issued_at": "2026-12-24T09:15:00Z"
}
```

---

## 7. Maintenance Complaints

### `POST /api/complaints`
- **Auth:** `student` (must have an active/notice-period tenancy; `property_id` & `room_id` derived automatically unless overridden within own tenancy)
- **Request Body:**
```json
{
  "category": "plumbing",
  "priority": "high",
  "title": "Bathroom tap leaking continuously",
  "description": "Cold water tap in attached washroom drips heavily since last night."
}
```
  - `category`: `"plumbing"` | `"electrical"` | `"wifi"` | `"cleaning"` | `"furniture"` | `"appliance"` | `"security"` | `"other"`
  - `priority`: `"low"` | `"medium"` | `"high"` | `"urgent"`
- **Response `201 Created`:**
```json
{
  "id": "cmp_001",
  "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
  "property_name": "PGPilot Koramangala Hive",
  "room_id": "rm_101",
  "room_number": "101",
  "bed_id": "bed_101_b",
  "student_id": "usr_01JFX9K2M4N6P8Q0R2S4T6V8W0",
  "student_name": "Aarav Sharma",
  "category": "plumbing",
  "priority": "high",
  "title": "Bathroom tap leaking continuously",
  "description": "Cold water tap in attached washroom drips heavily since last night.",
  "status": "open",
  "assigned_to_name": null,
  "assigned_to_phone": null,
  "resolution_notes": null,
  "resolved_at": null,
  "created_at": "2026-12-24T09:30:00Z",
  "updated_at": "2026-12-24T09:30:00Z"
}
```

### `GET /api/complaints`
- **Auth:** `owner` (filters: `property_id`, `room_id`, `status`, `priority`, `category`) | `student` (own complaints)
- **Response `200 OK`:** Paginated list of complaint objects.

### `GET /api/complaints/{complaint_id}`
- **Auth:** `owner` | `student` (own complaint)
- **Response `200 OK`:** Complaint object.

### `PATCH /api/complaints/{complaint_id}`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "status": "in_progress",
  "priority": "high",
  "assigned_to_name": "Ramesh Plumber",
  "assigned_to_phone": "+919900112233",
  "resolution_notes": "Scheduled visit for 4 PM today"
}
```
  - `status`: `"open"` | `"in_progress"` | `"resolved"`
- **Response `200 OK`:** Updated complaint object (`resolved_at` populated automatically when `status == "resolved"`).

### `GET /api/rooms/{room_id}/complaints`
- **Auth:** `owner`
- **Purpose:** Per-room complaint history and recurrence summary.
- **Response `200 OK`:**
```json
{
  "room_id": "rm_101",
  "room_number": "101",
  "property_name": "PGPilot Koramangala Hive",
  "total_complaints": 5,
  "open_complaints": 1,
  "top_category": "plumbing",
  "items": []
}
```

---

## 8. Portfolio Analytics

### `GET /api/analytics/portfolio`
- **Auth:** `owner`
- **Query Params:** `billing_month` (optional `YYYY-MM-01`, defaults to current month)
- **Response `200 OK`:**
```json
{
  "billing_month": "2026-12-01",
  "kpis": {
    "total_properties": 3,
    "total_beds": 90,
    "occupied_beds": 78,
    "vacant_beds": 10,
    "maintenance_beds": 2,
    "notice_period_beds": 5,
    "occupancy_rate": 86.67,
    "expected_monthly_revenue": 936000.00,
    "collected_revenue": 812000.00,
    "overdue_amount": 74000.00,
    "collection_rate": 86.75,
    "open_complaints": 7
  },
  "properties": [
    {
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "name": "PGPilot Koramangala Hive",
      "area": "Koramangala",
      "total_beds": 28,
      "occupied_beds": 24,
      "vacant_beds": 4,
      "occupancy_rate": 85.71,
      "expected_revenue": 288000.00,
      "collected_revenue": 264000.00,
      "collection_rate": 91.67,
      "open_complaints": 2
    }
  ]
}
```

### `GET /api/analytics/properties/{property_id}`
- **Auth:** `owner`
- **Response `200 OK`:** Detailed single-property occupancy, floor/room-type split, overdue list count, and complaint breakdown by category.

### `GET /api/analytics/revenue-trend?months=6`
- **Auth:** `owner`
- **Response `200 OK`:**
```json
{
  "months": [
    {
      "billing_month": "2026-07-01",
      "expected_revenue": 880000.00,
      "collected_revenue": 855000.00,
      "collection_rate": 97.16
    },
    {
      "billing_month": "2026-12-01",
      "expected_revenue": 936000.00,
      "collected_revenue": 812000.00,
      "collection_rate": 86.75
    }
  ]
}
```

---

## 9. AI Operations Copilot

### `POST /api/ai/query`
- **Auth:** `owner`
- **Behavior:** Uses Gemini via Google GenAI SDK with strict **read-only parameterized SQL tools** scoped to `owner_id`. Never fabricates numbers; returns the exact grounded SQL dataset alongside the natural-language answer.
- **Request Body:**
```json
{
  "question": "Which areas have upcoming vacancies in the next 30 days, and which rooms had the most complaints this month?"
}
```
- **Response `200 OK`:**
```json
{
  "answer": "In the next 30 days, you have 5 upcoming vacancies across 2 areas: Koramangala (3 beds) and HSR Layout (2 beds). For complaints this month, Room 101 in Koramangala Hive has the highest count with 4 complaints (mostly plumbing), followed by Room 203 in HSR Nest with 3 Wi-Fi complaints.",
  "queries_executed": [
    "get_upcoming_vacancies_by_area",
    "get_top_complaint_rooms"
  ],
  "grounded_data": {
    "upcoming_vacancies": [
      {
        "area": "Koramangala",
        "property_name": "PGPilot Koramangala Hive",
        "room_number": "104",
        "bed_label": "A",
        "expected_move_out_date": "2027-01-15"
      }
    ],
    "top_complaint_rooms": [
      {
        "property_name": "PGPilot Koramangala Hive",
        "room_number": "101",
        "complaint_count": 4,
        "top_category": "plumbing"
      }
    ]
  },
  "generated_at": "2026-12-24T09:45:00Z"
}
```

### `GET /api/ai/suggestions`
- **Auth:** `owner`
- **Response `200 OK`:**
```json
{
  "suggestions": [
    "Which areas have upcoming vacancies in the next 30 days?",
    "Which rooms have the most maintenance complaints?",
    "List all students with overdue rent this month",
    "Compare occupancy and collection rate across all my PGs"
  ]
}
```

---

## 10. Early-Warning System & Action Centre

### `GET /api/alerts`
- **Auth:** `owner`
- **Query Params:** `risk_type` (`vacancy` | `payment` | `maintenance`), `urgency` (`low` | `medium` | `high` | `critical`), `status` (`active` | `acknowledged` | `resolved`), `property_id`
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "alrt_001",
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "property_name": "PGPilot Koramangala Hive",
      "risk_type": "payment",
      "score": 88,
      "urgency": "high",
      "entity_type": "tenancy",
      "entity_id": "ten_01JFXB55C6D7E8F9G0H1J2K3L4",
      "reason": "Rent of ₹12,000.00 is overdue by 19 days and tenant had partial payments in 2 of the last 3 cycles.",
      "recommended_action": "Send immediate payment reminder with Razorpay link and schedule follow-up call.",
      "status": "active",
      "detected_at": "2026-12-24T06:00:00Z",
      "resolved_at": null
    },
    {
      "id": "alrt_002",
      "property_id": "prop_01JFXA12B3C4D5E6F7G8H9J0K1",
      "property_name": "PGPilot Koramangala Hive",
      "risk_type": "maintenance",
      "score": 82,
      "urgency": "high",
      "entity_type": "room",
      "entity_id": "rm_101",
      "reason": "Room 101 logged 4 plumbing complaints in the last 30 days (1 high-priority complaint open > 48h).",
      "recommended_action": "Dispatch senior plumber for full pipe inspection in Room 101 instead of piecemeal tap fixes.",
      "status": "active",
      "detected_at": "2026-12-24T06:00:00Z",
      "resolved_at": null
    }
  ],
  "total": 2,
  "limit": 20,
  "offset": 0
}
```

### `POST /api/alerts/evaluate`
- **Auth:** `owner`
- **Purpose:** Manually trigger the rule + stats risk scoring engine for the owner's portfolio.
- **Response `200 OK`:**
```json
{
  "evaluated_at": "2026-12-24T09:50:00Z",
  "alerts_created": 2,
  "alerts_updated": 3,
  "active_alerts_total": 5
}
```

### `PATCH /api/alerts/{alert_id}`
- **Auth:** `owner`
- **Request Body:**
```json
{
  "status": "acknowledged"
}
```
  - `status`: `"acknowledged"` | `"resolved"`
- **Response `200 OK`:** Updated alert object.

---

## 11. Automated Weekly Reports

### `GET /api/reports/weekly`
- **Auth:** `owner`
- **Query Params:** `limit`, `offset`
- **Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "rep_2026_w51",
      "week_start": "2026-12-14",
      "week_end": "2026-12-20",
      "occupancy_rate": 86.67,
      "collection_rate": 88.10,
      "collected_amount": 145000.00,
      "open_complaints_count": 7,
      "active_high_risks_count": 3,
      "generated_at": "2026-12-21T02:30:00Z"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

### `GET /api/reports/weekly/{report_id}`
- **Auth:** `owner`
- **Response `200 OK`:**
```json
{
  "id": "rep_2026_w51",
  "week_start": "2026-12-14",
  "week_end": "2026-12-20",
  "summary": {
    "occupancy": {
      "total_beds": 90,
      "occupied_beds": 78,
      "vacant_beds": 10,
      "occupancy_rate": 86.67,
      "move_ins": 3,
      "move_outs": 1,
      "upcoming_notice_outs_30d": 5
    },
    "collections": {
      "total_billed_this_month": 936000.00,
      "collected_this_week": 145000.00,
      "collected_month_to_date": 824600.00,
      "collection_rate": 88.10,
      "overdue_total": 74000.00
    },
    "complaints": {
      "opened_this_week": 6,
      "resolved_this_week": 4,
      "currently_open": 7,
      "top_categories": [
        { "category": "plumbing", "count": 3 },
        { "category": "wifi", "count": 2 }
      ]
    },
    "top_risks": [
      {
        "risk_type": "payment",
        "urgency": "high",
        "reason": "Rent of ₹12,000.00 is overdue by 19 days...",
        "recommended_action": "Send immediate payment reminder with Razorpay link..."
      }
    ]
  },
  "executive_summary": "Portfolio occupancy held steady at 86.67% with 3 move-ins and 1 move-out. Collections reached 88.10% MTD; 3 high-urgency risks require attention this week.",
  "generated_at": "2026-12-21T02:30:00Z"
}
```

### `POST /api/reports/weekly/generate`
- **Auth:** `owner`
- **Request Body (optional):**
```json
{
  "week_start": "2026-12-21"
}
```
- **Response `201 Created`:** Full weekly report object.

---

## 11. Student PG Discovery, Room Requests & Payment Gateway Config

### `GET /api/discover/pgs`
- **Auth:** `student` or `owner`
- **Query Params:** `q`, `locality`, `city`, `gender_type`, `room_type`, `max_rent`, `vacant_only` (default `true`), `limit`, `offset`
- **Response `200 OK`:** Returns active PGs with `name`, `area`, `city`, `address_line`, `pincode`, `security_deposit_amount`, `rent_due_day`, `rent_due_window`, `room_options` (`room_type`, `people_allowed`, `min_monthly_rent`, `max_monthly_rent`, `vacant_beds`, `total_beds`), `available_localities`, and `existing_request_status`.

### `POST /api/requests`
- **Auth:** `student`
- **Request Body:** `{ "property_id", "preferred_room_type", "preferred_move_in_date", "occupants_count", "student_notes" }`
- **Response `201 Created`:** Created `StayRequestOut` object.

### `GET /api/requests/my`
- **Auth:** `student`
- **Response `200 OK`:** `PaginatedResponse<StayRequestOut>` of the authenticated student's requests.

### `POST /api/requests/{request_id}/cancel`
- **Auth:** `student`
- **Response `200 OK`:** Updated `StayRequestOut` with `status: "cancelled"`.

### `GET /api/requests`
- **Auth:** `owner`
- **Query Params:** `property_id`, `status` (`pending` | `approved` | `rejected` | `cancelled`), `limit`, `offset`
- **Response `200 OK`:** `PaginatedResponse<StayRequestOut>` for properties owned by the authenticated owner.

### `POST /api/requests/{request_id}/respond`
- **Auth:** `owner`
- **Request Body:** `{ "status": "approved" | "rejected", "owner_response_note" }`
- **Response `200 OK`:** Updated `StayRequestOut`.

### `GET /api/payments/config`
- **Auth:** `student` or `owner`
- **Response `200 OK`:** `{ "razorpay_configured": boolean, "sandbox_enabled": boolean, "default_gateway": "razorpay" | "sandbox" }` (never exposes API keys or secrets).

### `POST /api/payments/sandbox/complete` *(Development/Test only)*
- **Auth:** `student` or `owner` (returns `403` outside `development`/`test`)
- **Request Body:** `{ "payment_order_id": UUID, "method_label": "upi" | "card" | "netbanking" }`
- **Response `200 OK`:** `PaymentConfirmResponse` with immutable receipt.

### `GET /api/payments/ledger/{ledger_entry_id}/upi-info`
- **Auth:** `student` (owner of ledger) or `owner` (owner of property)
- **Response `200 OK`:** `{ "ledger_entry_id", "property_id", "property_name", "upi_id", "upi_qr_image" }`.

### `POST /api/payments/upi-submissions`
- **Auth:** `student`
- **Request Body:** `{ "ledger_entry_id", "amount", "utr_number", "notes" }`
- **Response `201 Created`:** `UPISubmissionOut` (`status: "pending"`).

### `GET /api/payments/upi-submissions`
- **Auth:** `student` (own) or `owner` (properties owned)
- **Query Params:** `status` (`pending` | `approved` | `rejected`), `limit`, `offset`
- **Response `200 OK`:** `PaginatedResponse<UPISubmissionOut>`.

### `POST /api/payments/upi-submissions/{submission_id}/review`
- **Auth:** `owner`
- **Request Body:** `{ "status": "approved" | "rejected", "review_notes" }`
- **Behavior:** If `approved`, captures `upi_manual` payment with UTR reference and issues an immutable receipt atomically.

---

## 12. Founder / Platform Admin & Monetization (Strictly `ADMIN_EMAILS` Allowlisted)

- `GET /api/admin/overview` — Registered owners, onboarded students, portfolio capacity, GMV, and commission/SaaS earnings breakdown.
- `PATCH /api/admin/monetization` — Update `rent_commission_percent`, `move_in_booking_fee`, and `per_bed_saas_fee`.
- `POST /api/admin/earnings/backfill` — Compute missing commission and move-in fee entries for existing payments and tenancies.
- `POST /api/admin/earnings/generate-saas` — Generate monthly per-bed SaaS invoices per owner idempotently.
- `POST /api/admin/earnings/{earning_id}/settle` & `POST /api/admin/earnings/settle-owner/{owner_id}` — Mark accrued platform earnings as settled.
- `GET /api/admin/audit-logs` & `GET /api/admin/system-status` — Inspect security/WAF/DDoS/session audit events, multi-region metadata, customer quotas, and priority job queue depths.

---

## 13. Security Hardening, Single-Device Sessions & Reliability Controls

- `POST /api/auth/logout` — Revoke current device session immediately.
- `GET /api/auth/sessions` — List active and past login devices (`device_name`, `ip_masked`, `region`, `is_current`).
- `POST /api/auth/sessions/{session_id}/revoke` & `POST /api/auth/sessions/revoke-all` — Kick an individual unauthorized device or sign out all devices.
- `POST /api/auth/delete-account` — Self-service Google Play / privacy account deletion (verifies password for local users, blocks if active stay or unpaid dues remain, erases PII and revokes all sessions).
- `POST /api/security/link-check` — Validate an external URL against SSRF and egress allowlist policy.
- **Middleware & Guards:** App WAF (`403 WAF_BLOCKED`), global Redis DDoS shield & auto-ban (`429`), anti-enumeration login errors (`401 Invalid credentials or account unavailable`), AES-256-GCM field encryption, Admin Access Gateway (CIDR/gateway token/mTLS), singleflight stampede-safe cache, and 3-tier priority background queue (`P0` > `P1` > `P2`).
