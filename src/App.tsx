import { useLocation } from "react-router-dom";

import Footer from "./components/Footer";
import { SiteHeader } from "./components/SiteHeader";
import { AppRoutes } from "./app/router/AppRoutes";
import { getRoutePresentation } from "./app/router/routePresentation";

export default function App() {
  const location = useLocation();
  const presentation = getRoutePresentation(location.pathname);

  return (
    <>
      {!presentation.hideHeader && <SiteHeader />}
      <main>
        <AppRoutes />
      </main>
      {presentation.showFooter && <Footer />}
    </>
  );
}
