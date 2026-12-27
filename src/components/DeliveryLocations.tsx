import React, { useEffect, useState } from "react";
import { FaMapMarkerAlt } from "react-icons/fa";
import "../styles/delivery-locations.css";

type DeliveryLocation = {
    id: string | number;
    name: string;
    city?: string;
};

type DeliveryLocationsResponse = {
    success: boolean;
    title?: string;
    description?: string;
    locations?: DeliveryLocation[];
};

const DeliveryLocations: React.FC = () => {
    const [data, setData] = useState<DeliveryLocationsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        fetch("/react/api/homepage/delivery-locations", {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error(
                        `Unable to load delivery locations (${response.status}).`,
                    );
                }
                return (await response.json()) as DeliveryLocationsResponse;
            })
            .then((payload) => {
                if (!payload.success) {
                    throw new Error("Unable to load delivery locations.");
                }
                setData(payload);
            })
            .catch((requestError: unknown) => {
                if (
                    requestError instanceof DOMException &&
                    requestError.name === "AbortError"
                ) {
                    return;
                }
                setError(
                    requestError instanceof Error
                        ? requestError.message
                        : "Unable to load delivery locations.",
                );
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, []);

    const locations = data?.locations || [];

    return (
        <>

            <section className="delivery-locations-section">
                <div className="delivery-locations-container">
                    <h2>{data?.title || "Delivery Locations"}</h2>
                    <p>
                        {data?.description ||
                            "See the areas where delivery is currently available."}
                    </p>

                    <div className="delivery-locations-grid" aria-live="polite">
                        {loading ? (
                            <p className="delivery-locations-state">
                                Loading delivery locations…
                            </p>
                        ) : error ? (
                            <p className="delivery-locations-state error">{error}</p>
                        ) : locations.length === 0 ? (
                            <p className="delivery-locations-state">
                                Delivery locations will be updated soon.
                            </p>
                        ) : (
                            locations.map((location) => (
                                <div
                                    className="delivery-location-card"
                                    key={location.id}
                                >
                                    <FaMapMarkerAlt aria-hidden="true" />
                                    <span>{location.name}</span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </section>
        </>
    );
};

export default DeliveryLocations;
