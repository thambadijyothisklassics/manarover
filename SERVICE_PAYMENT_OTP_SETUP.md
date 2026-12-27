# ManaRover — service payments and visit OTP update

This update builds on the integrated ManaRover backend and frontend. Quick Buy, General Buy, Farmer Products, Offline Shops, commerce sellers and delivery-person modules are unchanged.

## Install
1. Stop accepting new service bookings during deployment. Back up the current PostgreSQL database using `python backup_postgres_to_json_final_version.py` and preferably a native PostgreSQL backup too. Retain the existing `.env`, virtual environment, and private uploads.
2. Extract the updated backend over the existing integrated backend. Activate its virtual environment and install requirements if needed: `pip install -r requirements.txt`.
3. Run `python migrate_home_services.py` from the backend folder with the existing database configuration. The migration adds columns to `service_bookings` and `service_checkouts` and extends checkout constraints. It does not reset or drop existing tables. The existing app startup and fresh database creation also invoke the updated schema initializer. For new backup/restore, the existing generic scripts discover the additional columns automatically; older backups use defaults/NULL for destination-only fields.
4. Restart the backend (e.g. `sudo systemctl restart manarover_backend.service`), check status/logs and `/react/api/services/health` on your configured port.
5. Extract the frontend into the existing frontend folder, retain the frontend `.env`, then `npm ci` and `npm run build` (or `npm run dev -- --host 0.0.0.0 --port 5173` for development). Deploy frontend and backend together.

## Checkout
- Full online: 100% of the listed charge via Razorpay.
- Partial: 20% online (rounded upward per service to the nearest paisa), remaining balance paid directly to the provider at the workplace. Orders with an online advance below INR 1 must use full or workplace payment.
- Pay at workplace: no Razorpay order, booking is placed with an outstanding balance. Available even when Razorpay is unconfigured.
- Each booking tracks online paid, workplace paid, outstanding amount and payment status. For visit/consultation pricing, the amounts only cover the published visit fee, not subsequent quoted work.
- Workplace payments are recorded as customer/provider acknowledgements, not independently verified by a payment gateway. This update does not include a separate online balance-payment API or provider payout settlement.

## Visit flow
Requested → accepted → on the way (start travelling) → arrived → start OTP verified → in progress → completion OTP verified → completed.
- Customer opens `/my-bookings` and generates a six-digit start OTP after the provider marks arrived. Provider enters it in their current visits page. For completion, customer generates a different stage-specific OTP after work is done. If a balance is due, the customer must acknowledge payment of the exact balance and the provider must confirm receipt before completion. The balance and completed status are recorded in the same database transaction.
- OTPs are displayed in the authenticated customer's app, not sent by SMS or email. They expire after 10 minutes, permit five failed attempts, and can be regenerated after 60 seconds. Codes are stored as salted digests, not plaintext; are consumed after successful verification; and are invalidated when a visit is reassigned. Admin cannot directly mark work started or completed; normal complaint/reassignment workflow remains available.
- Historical completed bookings remain unchanged. Existing in-progress bookings can use the completion OTP. Historical paid checkout amounts are treated as fully paid where the new per-booking online amount is null. Historical records without a price remain unknown.

## Validation
- Run `python -m pytest -q tests` in the backend (pytest and httpx test dependencies required). Includes payment math, OTP security and mocked route lifecycle tests.
- Test a full and partial checkout with Razorpay test credentials, and workplace checkout without Razorpay. Confirm provider acceptance, arrival, invalid/correct start OTP, invalid/correct end OTP, outstanding balance acknowledgement, and admin visibility. Test refreshing both user and provider dashboards.
- Real PostgreSQL and Razorpay transactions and browser production build have not been executed in the packaging environment; verify in a staging deployment before production. The source archives contain no live credentials or customer records.
