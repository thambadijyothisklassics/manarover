import {useEffect, useState, type FormEvent} from 'react';
import {suggestDeliveryLocations, type DeliveryLocation} from '../services/deliveryDispatchApi';
import {detectQuickLocation, readQuickLocation, saveQuickLocation, type QuickLocation} from '../lib/quickAvailability';
import '../styles/quick-location.css';
import { SavedAddressDropdown } from './SavedAddressDropdown';
import { readPreferredAddress, savePreferredAddress } from '../lib/savedAddressChoice';
import type { SavedAddress } from '../types/commerce';

export function QuickLocationPanel({location, loading, error, nearestDistanceKm, radiusKm, onLocation}: {
  location: QuickLocation | null; loading: boolean; error?: string; sellerCount?: number; nearestDistanceKm?: number | null; radiusKm?: number;
  onLocation: (location: QuickLocation) => void;
}) {
  const [manual, setManual] = useState(false);
  const [savedAddressId, setSavedAddressId] = useState(() => readPreferredAddress('quick'));
  const [lat, setLat] = useState(() => String(readQuickLocation()?.latitude ?? ''));
  const [lng, setLng] = useState(() => String(readQuickLocation()?.longitude ?? ''));
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [suggestions, setSuggestions] = useState<DeliveryLocation[]>([]);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const query=placeQuery.trim();
    if(query.length < 3){setSuggestions([]);setSearching(false);return;}
    let live=true;
    const timer=window.setTimeout(()=>{
      setSearching(true);
      suggestDeliveryLocations(query).then(result=>{if(live)setSuggestions(result.suggestions || []);})
        .catch(()=>{if(live)setSuggestions([]);})
        .finally(()=>{if(live)setSearching(false);});
    },400);
    return()=>{live=false;window.clearTimeout(timer);};
  },[placeQuery]);
  function chooseSavedAddress(address: SavedAddress) {
    const latitude = Number(address.latitude), longitude = Number(address.longitude);
    try {
      saveQuickLocation(latitude, longitude, 'manual');
      savePreferredAddress('quick', address.id);
      setSavedAddressId(address.id);
      setLat(String(latitude)); setLng(String(longitude));
      onLocation({ latitude, longitude, source: 'manual' });
      setLocalError(''); setManual(false);
    } catch (e) { setLocalError(e instanceof Error ? e.message : 'Unable to use this saved address.'); }
  }
  function clearSavedAddressChoice() { savePreferredAddress('quick', ''); setSavedAddressId(''); }
  function choosePlace(place: DeliveryLocation){
    try{
      saveQuickLocation(place.latitude,place.longitude,'manual');
      clearSavedAddressChoice();
      onLocation({latitude:place.latitude,longitude:place.longitude,source:'manual'});
      setLat(String(place.latitude));setLng(String(place.longitude));
      setPlaceQuery(place.display_name || place.name || 'Selected delivery location');
      setSuggestions([]);setLocalError('');
    }catch(e){setLocalError(e instanceof Error?e.message:'Unable to select this location.');}
  }
  async function locate() {
    setBusy(true);setLocalError('');
    try {const value = await detectQuickLocation();saveQuickLocation(value.latitude,value.longitude,'gps');clearSavedAddressChoice();onLocation(value);setLat(String(value.latitude));setLng(String(value.longitude));}
    catch(e){setLocalError(e instanceof Error?e.message:'Could not detect location.');}
    finally{setBusy(false);}
  }
  function submit(e: FormEvent) {
    e.preventDefault();setLocalError('');
    try {saveQuickLocation(Number(lat),Number(lng),'manual');clearSavedAddressChoice();onLocation({latitude:Number(lat),longitude:Number(lng),source:'manual'});setManual(false);}
    catch(err){setLocalError(err instanceof Error?err.message:'Invalid coordinates.');}
  }
  return <section className="quick-location-panel" aria-label="Quick Commerce delivery area">
    <div><strong>📍 Quick Commerce delivery location</strong><p>{location?`Selected area · ${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)}${radiusKm?` · ${radiusKm} km seller radius`:''}`:'Choose your location to see products stocked by the nearest eligible Store.'}</p>
      {loading&&<small role="status">Checking nearby seller inventory…</small>}
      {location&&!loading&&!error&&<small>{nearestDistanceKm != null ? `Nearest stocked Quick shop: about ${nearestDistanceKm} km away. Only this shop’s available items are shown.` : 'No eligible stocked Quick shop was found in this delivery area.'} Final availability is confirmed at checkout.</small>}
      {(localError||error)&&<p role="alert" className="quick-location-error">{localError||error}</p>}
    </div><div className="quick-location-actions"><button type="button" onClick={()=>void locate()} disabled={busy}>{busy?'Detecting…':location?'Update my location':'Use my location'}</button><button type="button" onClick={()=>setManual(v=>!v)}>{manual?'Close':'Enter location manually'}</button></div>
    <div className="quick-location-place-search"><label htmlFor="quick-place-search">Search your delivery area or landmark (optional)
      <input id="quick-place-search" value={placeQuery} onChange={event=>setPlaceQuery(event.target.value)} placeholder="Search area, city or landmark" autoComplete="off" />
      </label>{searching&&<small>Searching locations…</small>}
      {suggestions.length>0&&<div className="quick-location-suggestions" role="listbox" aria-label="Matching locations">{suggestions.slice(0,6).map((place,i)=><button key={`${i}-${place.latitude}-${place.longitude}`} type="button" onClick={()=>choosePlace(place)}>{place.display_name || place.name || `${place.latitude}, ${place.longitude}`}</button>)}</div>}
      <small>Location search depends on the configured geocoder. GPS and manual coordinates also work.</small>
    </div>
    <SavedAddressDropdown value={savedAddressId} onSelect={chooseSavedAddress} label="Select a saved delivery address (Home / Work / Other)" />
    {manual&&<form onSubmit={submit}><label>Latitude<input type="number" value={lat} onChange={e=>setLat(e.target.value)} required min="-90" max="90" step="any" placeholder="e.g. 17.385" /></label><label>Longitude<input type="number" value={lng} onChange={e=>setLng(e.target.value)} required min="-180" max="180" step="any" placeholder="e.g. 78.4867" /></label><button type="submit">Check nearby shops</button></form>}
  </section>;
}
