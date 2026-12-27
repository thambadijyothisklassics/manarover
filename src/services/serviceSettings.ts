import { useEffect, useState } from "react";
import { serviceRequest } from "./serviceMarketplaceApi";
export const SERVICE_SETTINGS_EVENT = "manarover:service-settings-changed";
export function useServiceMarketplaceEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => { void serviceRequest<{enabled: boolean}>("/react/api/services/settings").then(x => { if (active) setEnabled(x.enabled); }).catch(() => { if (active) setEnabled(false); }); };
    refresh(); window.addEventListener(SERVICE_SETTINGS_EVENT, refresh); window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => { active = false; window.removeEventListener(SERVICE_SETTINGS_EVENT, refresh); window.removeEventListener("focus", refresh); window.clearInterval(timer); };
  }, []);
  return enabled;
}
