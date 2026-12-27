import { Suspense, useDeferredValue } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

import { renderAdminRoutes } from "./AdminRoutes";
import { renderExtendedRoutes } from "./ExtendedRoutes";
import { renderPublicCustomerRoutes } from "./PublicCustomerRoutes";
import { NotFoundPage } from "./routePages";
import { renderStaffRoutes } from "./StaffRoutes";

export function AppRoutes() {
  const location = useLocation();
  // Keep the currently rendered route on screen while the next lazy page
  // chunk resolves. The deferred route only commits when its render is ready,
  // so navigation never replaces working content with a loader or blank area.
  const readyLocation = useDeferredValue(location);

  return (
    <Suspense fallback={null}>
      <Routes location={readyLocation}>
        {renderPublicCustomerRoutes()}
        {renderAdminRoutes()}
        {renderStaffRoutes()}
        {renderExtendedRoutes()}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
