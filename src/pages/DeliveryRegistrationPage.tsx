import {clearIncomingReferral} from "../services/associateApi";
import {RegistrationReferralField, useRegistrationReferral} from "../components/RegistrationReferralField";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

import {
  errorMessage,
  loadDeliveryRegistrationSession,
  parseDeliveryLocation,
  registerDeliveryPerson,
  reverseDeliveryLocation,
  suggestDeliveryLocations,
  type DeliveryLocation,
} from "../services/deliveryDispatchApi";
import "../styles/delivery-dispatch.css";

interface RegistrationForm {
  full_name: string;
  email: string;
  phone: string;
  vehicle_type: string;
  vehicle_number: string;
  license_number: string;
  service_area: string;
  service_radius_km: number;
  max_bulk_orders: number;
  max_active_orders: number;
  latitude: number | null;
  longitude: number | null;
  maps_url: string;
  location_name: string;
  location_source: string;
  accuracy_meters: number | null;
}

const INITIAL_FORM: RegistrationForm = {
  full_name: "",
  email: "",
  phone: "",
  vehicle_type: "",
  vehicle_number: "",
  license_number: "",
  service_area: "",
  service_radius_km: 25,
  max_bulk_orders: 5,
  max_active_orders: 20,
  latitude: null,
  longitude: null,
  maps_url: "",
  location_name: "",
  location_source: "",
  accuracy_meters: null,
};

export function DeliveryRegistrationPage() {
  const [form, setForm] =
    useState<RegistrationForm>(INITIAL_FORM);
  const [csrfToken, setCsrfToken] = useState("");
  const referral = useRegistrationReferral(csrfToken);
  const [locationQuery, setLocationQuery] = useState("");
  const [suggestions, setSuggestions] = useState<
    DeliveryLocation[]
  >([]);
  const [loadingSuggestions, setLoadingSuggestions] =
    useState(false);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "warning";
    text: string;
  } | null>(null);
  const searchTimer = useRef<number | null>(null);

  useEffect(() => {
    loadDeliveryRegistrationSession()
      .then((response) => {
        setCsrfToken(response.csrf_token || "");
        setForm((current) => ({
          ...current,
          service_radius_km:
            response.defaults?.service_radius_km || 25,
          max_bulk_orders:
            response.defaults?.max_bulk_orders || 5,
          max_active_orders:
            response.defaults?.max_active_orders || 20,
        }));
      })
      .catch((error) => {
        setNotice({
          kind: "error",
          text: errorMessage(
            error,
            "Unable to initialize delivery registration.",
          ),
        });
      });
  }, []);

  useEffect(() => {
    if (searchTimer.current) {
      window.clearTimeout(searchTimer.current);
    }

    if (locationQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    searchTimer.current = window.setTimeout(() => {
      setLoadingSuggestions(true);

      suggestDeliveryLocations(locationQuery)
        .then((response) => {
          setSuggestions(response.suggestions || []);
        })
        .catch(() => {
          setSuggestions([]);
        })
        .finally(() => {
          setLoadingSuggestions(false);
        });
    }, 400);

    return () => {
      if (searchTimer.current) {
        window.clearTimeout(searchTimer.current);
      }
    };
  }, [locationQuery]);

  function applyLocation(
    location: DeliveryLocation,
    source = "place_search",
  ) {
    setForm((current) => ({
      ...current,
      latitude: location.latitude,
      longitude: location.longitude,
      maps_url: location.maps_url || "",
      location_name:
        location.name ||
        location.display_name ||
        `${location.latitude}, ${location.longitude}`,
      service_area:
        location.display_name || current.service_area,
      location_source:
        location.source || source,
    }));

    setLocationQuery(
      location.display_name ||
        location.name ||
        `${location.latitude}, ${location.longitude}`,
    );
    setSuggestions([]);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setNotice({
        kind: "error",
        text: "Geolocation is not supported by this browser.",
      });
      return;
    }

    setLocating(true);
    setNotice(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        try {
          const response = await reverseDeliveryLocation(
            latitude,
            longitude,
          );

          applyLocation(
            response.location || {
              latitude,
              longitude,
              name: `${latitude}, ${longitude}`,
            },
            "current_location",
          );
        } catch {
          applyLocation(
            {
              latitude,
              longitude,
              name: `${latitude}, ${longitude}`,
            },
            "current_location",
          );
        } finally {
          setForm((current) => ({
            ...current,
            accuracy_meters:
              position.coords.accuracy || null,
            location_source: "current_location",
          }));
          setLocating(false);
        }
      },
      (error) => {
        setLocating(false);
        setNotice({
          kind: "error",
          text:
            error.message ||
            "Unable to access the current location.",
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 30000,
      },
    );
  }

  async function parseMapValue() {
    if (!locationQuery.trim()) return;

    setLocating(true);
    setNotice(null);

    try {
      const response = await parseDeliveryLocation(
        locationQuery,
      );

      if (response.location) {
        applyLocation(
          response.location,
          response.location.source ||
            "manual_coordinates",
        );
      }
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorMessage(
          error,
          "Coordinates were not found in that value.",
        ),
      });
    } finally {
      setLocating(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (
      form.latitude === null ||
      form.longitude === null
    ) {
      setNotice({
        kind: "error",
        text:
          "Select the service-area location before submitting.",
      });
      return;
    }

    if (!referral.canSubmit) {
      setNotice({ kind: "error", text: "Verify your referral code or remove it before continuing." });
      return;
    }

    setSubmitting(true);
    setNotice(null);

    try {
      const response = await registerDeliveryPerson(
        csrfToken,
        {
          full_name: form.full_name,
          referral_code: referral.code,
          email: form.email,
          phone: form.phone,
          vehicle_type: form.vehicle_type,
          vehicle_number: form.vehicle_number,
          license_number: form.license_number,
          service_area: form.service_area,
          service_radius_km: form.service_radius_km,
          max_bulk_orders: form.max_bulk_orders,
          max_active_orders: form.max_active_orders,
          delivery_latitude: form.latitude,
          delivery_longitude: form.longitude,
          delivery_maps_url: form.maps_url,
          location_name: form.location_name,
          location_source:
            form.location_source ||
            "manual_coordinates",
          location_accuracy_meters:
            form.accuracy_meters,
          location_input: locationQuery,
        },
      );

      clearIncomingReferral();
      referral.change("");
      setCsrfToken(response.csrf_token || csrfToken);
      setNotice({
        kind: "success",
        text:
          response.message ||
          "Delivery registration submitted.",
      });
      setForm(INITIAL_FORM);
      setLocationQuery("");
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorMessage(
          error,
          "Unable to submit delivery registration.",
        ),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="dispatch-page">
      <div className="dispatch-page-container">
      <section className="dispatch-heading-react">
        <div>
          <span className="dispatch-eyebrow">
            Delivery registration
          </span>
          <h1>Register as a Delivery Partner</h1>
          <p>
            Submit vehicle, service-area, location, and
            route-capacity details for administrator approval.
          </p>
        </div>

        <Link
          className="dispatch-button secondary"
          to="/react/login"
        >
          Already Registered
        </Link>
      </section>

      {notice && (
        <div className={`dispatch-notice ${notice.kind}`}>
          {notice.text}
        </div>
      )}

      <form
        className="dispatch-card dispatch-registration-form"
        onSubmit={submit}
      >
        <section>
          <h2>Profile and Vehicle</h2>

          <div className="dispatch-form-grid">
            <label>
              Full name
              <input
                value={form.full_name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    full_name: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Phone
              <input
                value={form.phone}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    phone: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Vehicle type
              <select
                value={form.vehicle_type}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    vehicle_type: event.target.value,
                  }))
                }
                required
              >
                <option value="">Select vehicle</option>
                <option value="bike">Bike</option>
                <option value="scooter">Scooter</option>
                <option value="auto">Auto</option>
                <option value="car">Car</option>
                <option value="mini_truck">Mini Truck</option>
              </select>
            </label>

            <label>
              Vehicle number
              <input
                value={form.vehicle_number}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    vehicle_number: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Driving licence number
              <input
                value={form.license_number}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    license_number: event.target.value,
                  }))
                }
                required
              />
            </label>
          </div>
        </section>

        <section>
          <h2>Service Area Location</h2>

          <div className="dispatch-location-actions">
            <button
              className="dispatch-button primary"
              type="button"
              onClick={useCurrentLocation}
              disabled={locating}
            >
              {locating
                ? "Locating…"
                : "Use Current Location"}
            </button>

            <input
              value={locationQuery}
              onChange={(event) =>
                setLocationQuery(event.target.value)
              }
              placeholder="Search place, paste map URL, or enter latitude, longitude"
            />

            <button
              className="dispatch-button secondary"
              type="button"
              onClick={() => void parseMapValue()}
              disabled={locating}
            >
              Parse Map Location
            </button>
          </div>

          {loadingSuggestions && (
            <p className="dispatch-muted">
              Searching locations…
            </p>
          )}

          {suggestions.length > 0 && (
            <div className="dispatch-suggestion-list">
              {suggestions.map((suggestion, index) => (
                <button
                  type="button"
                  key={`${suggestion.latitude}-${suggestion.longitude}-${index}`}
                  onClick={() =>
                    applyLocation(suggestion)
                  }
                >
                  <strong>
                    {suggestion.name ||
                      suggestion.display_name}
                  </strong>
                  <span>
                    {suggestion.display_name}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="dispatch-form-grid">
            <label className="dispatch-span-two">
              Complete operating address
              <textarea
                rows={3}
                value={form.service_area}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    service_area: event.target.value,
                  }))
                }
                required
              />
            </label>

            <label>
              Latitude
              <input
                value={form.latitude ?? ""}
                readOnly
              />
            </label>

            <label>
              Longitude
              <input
                value={form.longitude ?? ""}
                readOnly
              />
            </label>

            <label>
              Service radius (km)
              <input
                type="number"
                min={1}
                max={500}
                value={form.service_radius_km}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    service_radius_km: Number(
                      event.target.value,
                    ),
                  }))
                }
              />
            </label>

            <label>
              Orders per batch
              <input
                type="number"
                min={1}
                max={100}
                value={form.max_bulk_orders}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    max_bulk_orders: Number(
                      event.target.value,
                    ),
                  }))
                }
              />
            </label>

            <label>
              Maximum active orders
              <input
                type="number"
                min={1}
                max={500}
                value={form.max_active_orders}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    max_active_orders: Number(
                      event.target.value,
                    ),
                  }))
                }
              />
            </label>
          </div>
        </section>

            <RegistrationReferralField referral={referral} disabled={submitting} />

        <button
          className="dispatch-button primary"
          type="submit"
          disabled={submitting || !csrfToken}
        >
          {submitting
            ? "Submitting…"
            : "Submit Delivery Registration"}
        </button>
      </form>
      </div>
    </main>
  );
}
