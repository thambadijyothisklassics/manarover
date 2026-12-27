import { lazy, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";

import { getAuthSession } from "../lib/api";
import { JWT_AUTH_CHANGED_EVENT } from "../lib/jwtAuth";
const SellerPaymentSchedulePage = lazy(() =>
  import("../pages/PaymentSchedulePages").then((module) => ({
    default: module.SellerPaymentSchedulePage,
  })),
);
const SellerEarningsPage = lazy(() =>
  import("../pages/SettlementEarningsPages").then((module) => ({
    default: module.SellerEarningsPage,
  })),
);
const ServiceProviderEarningsReport = lazy(() =>
  import("../pages/ServiceProviderEarningsReport").then((module) => ({
    default: module.ServiceProviderEarningsReport,
  })),
);

type AccountState =
  | "loading"
  | "service"
  | "product"
  | "anonymous"
  | "denied"
  | "error";

export function SellerFinanceRoute({ schedule = false }: { schedule?: boolean }) {
  const [account, setAccount] = useState<AccountState>("loading");

  useEffect(() => {
    let live = true;
    let version = 0;

    const refresh = () => {
      const request = ++version;
      setAccount("loading");
      void getAuthSession()
        .then((session) => {
          if (!live || request !== version) return;
          setAccount(
            !session.authenticated
              ? "anonymous"
              : session.user?.role !== "seller"
                ? "denied"
                : session.user?.account_type === "service"
                  ? "service"
                  : "product",
          );
        })
        .catch(() => {
          if (live && request === version) setAccount("error");
        });
    };

    refresh();
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, refresh);
    return () => {
      live = false;
      window.removeEventListener(JWT_AUTH_CHANGED_EVENT, refresh);
    };
  }, []);

  if (account === "loading") return null;
  if (account === "anonymous") {
    const next = schedule ? "/seller/payment-schedule" : "/seller/earnings";
    return <Navigate replace to={`/react/login?next=${encodeURIComponent(next)}`} />;
  }
  if (account === "denied") return <Navigate replace to="/dashboard" />;
  if (account === "error") {
    return (
      <main className="settlement-page">
        Unable to verify your account. <button onClick={() => window.location.reload()}>Retry</button>
      </main>
    );
  }
  if (schedule) return <SellerPaymentSchedulePage serviceProvider={account === "service"} />;
  return account === "service" ? <ServiceProviderEarningsReport /> : <SellerEarningsPage />;
}
