import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAddresses } from "../lib/api";
import { hasValidAddressGps, savedAddressLabel } from "../lib/savedAddressChoice";
import type { SavedAddress } from "../types/commerce";
import "../styles/saved-address-picker.css";

type Props = {
  value: string;
  onSelect: (address: SavedAddress) => void;
  label?: string;
};

/** Lists every saved address for the current JWT-authenticated customer.
 * Addresses without GPS are shown but disabled for deliveries; a user can edit
 * them on /addresses. The server rechecks address ownership at checkout.
 */
export function SavedAddressDropdown({ value, onSelect, label = "Deliver to saved address" }: Props) {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    void getAddresses().then(payload => {
      if (active) { setAddresses(payload.addresses || []); setError(""); }
    }).catch(e => {
      if (active) { setAddresses([]); setError(e instanceof Error ? e.message : "Saved addresses are unavailable."); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const activeAddress = addresses.find(row => row.id === value && hasValidAddressGps(row));
  return <section className="mana-address-picker" aria-label="Saved address selection">
    <label className="mana-address-picker-label">
      <span>{label}</span>
      <select aria-label={label} value={activeAddress?.id || ""} disabled={loading || !addresses.length}
        onChange={event => {
          const address = addresses.find(row => row.id === event.target.value);
          if (address && hasValidAddressGps(address)) onSelect(address);
        }}>
        <option value="">{loading ? "Loading addresses…" : "Choose saved address (Home / Work / Other)"}</option>
        {addresses.map(address => <option value={address.id} key={address.id} disabled={!hasValidAddressGps(address)}>
          {savedAddressLabel(address)}{!hasValidAddressGps(address) ? " (add GPS pin)" : ""}
        </option>)}
      </select>
    </label>
    {activeAddress && <p className="mana-address-picker-current">Selected: {savedAddressLabel(activeAddress)}</p>}
    {error && <p className="mana-address-picker-error" role="alert">{error} <Link to="/react/login">Sign in</Link> to use saved addresses.</p>}
    {!loading && !error && !addresses.length && <p>No saved addresses yet. Add your first delivery address.</p>}
    <div className="mana-address-picker-links"><Link to="/addresses">View all saved addresses</Link><Link to="/addresses/new">+ Add address</Link></div>
  </section>;
}
