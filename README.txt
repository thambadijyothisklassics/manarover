ManaRover /delivery/live-bookings toggle improvement
=======================================================
Replace ONLY:
  frontend/src/components/QuickDeliveryOffersPanel.tsx

Changes:
- Red instant-delivery button for OFF, green for ON, white bold lettering.
- Uses the existing server POST /react/api/delivery/instant-availability.
- Blocks stale GET/poll responses during a POST, re-fetches server status.
- Requires explicit boolean instant_delivery_enabled in POST response;
  never displays successful status just because HTTP 200 was received.
- Preserves last confirmed state on 401/403/network errors, displays errors.
- No backend files or unrelated pages changed.

Important:
- If GET /react/api/delivery/quick-offers intermittently returns 403,
  account authentication/role authorization must be resolved server-side.
- Backend may also reject ON due to approval, Taking Orders, or location eligibility.
- Test using a logged-in, approved delivery-partner account.
- CSS color is inline to make this replacement self-contained.
