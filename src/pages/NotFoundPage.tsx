import { Link, useLocation } from "react-router-dom";

/** Unexpected paths should not silently bounce to Home and hide broken links. */
export function NotFoundPage() {
  const location = useLocation();
  return (
    <main style={{ maxWidth: 740, margin: "70px auto", padding: "28px 20px", textAlign: "center" }}>
      <h1>Page not found</h1>
      <p>The requested page is not registered in this version of ManaRover.</p>
      <p style={{ overflowWrap: "anywhere", color: "#697182" }}><code>{location.pathname}</code></p>
      <Link to="/">Go to Home</Link>
    </main>
  );
}
