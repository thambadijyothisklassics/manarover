import {captureIncomingReferral} from "./services/associateApi";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { installReadOnlyRequestCoalescing } from "./lib/requestCoalescer";
import "./styles.css";

installReadOnlyRequestCoalescing();
captureIncomingReferral();
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
