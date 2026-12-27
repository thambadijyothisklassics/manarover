import { Suspense, useDeferredValue } from "react";
import { useOutlet } from "react-router-dom";

/**
 * Keeps the resolved child page visible while the next lazy route module loads.
 * It changes presentation timing only; route matching and page behavior stay intact.
 */
export function DeferredOutlet() {
  const outlet = useOutlet();
  const visibleOutlet = useDeferredValue(outlet);

  return <Suspense fallback={null}>{visibleOutlet}</Suspense>;
}
