# ManaRover — grouped home-service appointments

This update is based on the complete previous Service Payment + OTP frontend and backend archives. It changes only the home-services module. Keep existing commerce, seller, farmer, offline shop, delivery and gateway settings.

## Booking policy
- Services from the same category can become one continuous visit for a single professional. The server checks that all works are assigned to that professional, enabled, KYC-verified, within their coverage radius, within their weekly working hours, outside blocked periods, and free of active appointments and unexpired online checkout holds.
- The planner tries to minimize the number of professionals across the entire cart. It adds service durations, prices and per-item rounded online advances. It searches up to 50,000 branches and returns only a complete feasible plan. In unusually large/complex carts the bounded search may not find the absolute minimum or a feasible plan; split the cart or choose another time if necessary.
- If one professional cannot do the full category at the requested time, separate providers may cover compatible subsets. Different categories are separate visits. All visits in a checkout start at the selected time; a provider cannot have two of those visits. The system does not automatically move any work to another time.
- The checkout preview displays the proposed visits, assigned professional, individual work names, duration and estimated end time. Assignment is refreshed under a PostgreSQL transaction lock at checkout creation. The preview is not a reservation. Pending online payments reserve the grouped appointment for 15 minutes; the configured travel/setup buffer (default 30 minutes) still applies between independent jobs, not between work items in one visit.
- A captured payment is revalidated for all work items. A replacement must cover the whole reserved group; a group is never silently split after capture. If no replacement is available, the paid booking remains visible with declined/needs-reassignment status for admin intervention or refund through the existing support process. No automatic refund is introduced.
- One visit has one booking ID, acceptance, travel/arrival status, start-work OTP, completion OTP and payment acknowledgement. The customer should issue the completion OTP only after all listed works finish. Full, 20% partial and workplace payment remain supported. The partial advance is rounded per item, preserving the previous billing rule.
- Customer, provider and admin screens list the individual work snapshots and combined duration. Admin reassignment and approved time changes validate all works and the total duration. Provider time-off checks include full booked duration and pending checkout holds.
- Existing single-service bookings remain single visits; existing data is not retroactively regrouped.

## Deployment (existing PostgreSQL database)
1. Stop or put the application in maintenance mode. Using the **current** backend and `.env`, make a database backup (`python backup_postgres_to_json_final_version.py`). Keep a copy of existing source, `.env` and any local data.
2. Extract the complete updated backend ZIP into a clean backend directory or replace the application files. Restore your actual `.env` and required runtime data from the previous installation. Do not overwrite secrets with `.env.example`.
3. Activate your virtual environment, then `pip install -r requirements.txt`.
4. Run `python migrate_home_services.py` against your existing ManaRover database. This is an additive, repeatable migration. The two new booking columns are `service_items JSONB NOT NULL DEFAULT '[]'::jsonb` and `booked_duration_minutes INTEGER` (nullable for legacy rows). Existing checkout JSON lines can contain either a legacy single item or a grouped visit with nested `service_items`. Existing booking rows are preserved. Database creation and restore flows already call the shared initialization function. New backups include the new fields automatically.
5. Restart your backend, for example `sudo systemctl restart manarover_backend.service`, and check its status/logs. Verify `/react/api/services/health` using your configured backend host and port.
6. Extract the frontend ZIP, retain your frontend `.env`, then run `npm ci` and `npm run build` (production), or `npm run dev -- --host 0.0.0.0 --port 5173` (development).
7. Verify `/service-checkout`, `/my-bookings`, `/seller/services`, and `/admin/services/jobs/current`. Deploy the matching frontend and backend together.

## Example verification
- Create three electrical works: fan installation (60 min), switch replacement (30 min), light installation (45 min). Assign all to verified provider A, with an enabled workday 09:00–18:00. At 10:00 select all three; expect one visit ending 12:15, one provider and one booking ID.
- Set a conflicting booking or block at 11:00. The server must not assign the 135-minute group to A. If another eligible provider can do all three, prefer one provider; otherwise a feasible split or an availability error is expected.
- Add another category and check separate simultaneous provider assignment. Test full, partial and workplace modes; accept the visit, travel, arrive, verify start OTP, complete all items, then verify the completion OTP and acknowledge the balance if applicable.
- Test admin reassignment to a provider who offers only one of the works (must fail) and a provider who offers every work but has a conflicting booking (must fail). Approve a time change only when the whole visit fits.

## Verification performed in the development environment
- 76 backend tests and 21 subtests passed, including 18 new grouping/checkout tests with isolated database and payment fixtures.
- Python compilation completed. Six changed frontend TypeScript modules passed transpilation/syntax checks.
- No live PostgreSQL server, live Razorpay credentials, or working npm dependency cache was available here. `npm ci --offline` failed on an uncached dependency (`zwitch`). The full frontend type-check/build and real PostgreSQL/payment integration must be tested on the deployment environment. The existing application ZIP credentials and historical backups remain excluded.
