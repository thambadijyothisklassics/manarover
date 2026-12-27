# Quick Buy — Use saved address

Based on the original `update_5_nov_23.zip` source files.

Replace these two files in your React/Vite frontend:
- `src/components/QuickLocationPanel.tsx`
- `src/styles/quick-location.css`

The panel now includes **Use saved address** beside **Update my location** and **Enter location manually**.
The chooser fetches the signed-in customer's addresses from the EXISTING `/react/api/commerce/addresses` endpoint through `getAddresses()` in `src/lib/api.ts`. No backend changes or schema migrations are needed.

When an address is selected, its saved latitude/longitude are validated, passed to the existing Quick Buy location state, and used to refresh nearby shop inventory. The selection keeps the same session-only Quick Buy location behavior as manual coordinates. No saved-address record is overwritten.

If an address has no coordinates, the UI explains it cannot determine the nearby seller area and links to Manage Addresses. It does not attempt to invent coordinates from text.

Testing recommended: signed-in account with default and nondefault saved addresses; guest user; address without GPS; selection causing nearby seller results to refresh; checkout location alignment. The source patch has not been validated against a running environment.
