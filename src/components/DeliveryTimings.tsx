import React, { useEffect, useState } from "react";
import "../styles/delivery-timings.css";

type DeliverySlot = {
    id: number | string;
    label: string;
    type: "morning" | "night" | "neutral" | string;
    icon: string;
    time: string;
    start_time?: string;
    end_time?: string;
};

type DeliveryTimingsResponse = {
    success: boolean;
    title?: string;
    description?: string;
    slots?: DeliverySlot[];
};

const DeliveryTimings: React.FC = () => {
    const [data, setData] = useState<DeliveryTimingsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        fetch("/react/api/homepage/delivery-timings", {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error(
                        `Unable to load delivery timings (${response.status}).`,
                    );
                }
                return (await response.json()) as DeliveryTimingsResponse;
            })
            .then((payload) => {
                if (!payload.success) {
                    throw new Error("Unable to load delivery timings.");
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
                        : "Unable to load delivery timings.",
                );
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, []);

    const slots = data?.slots || [];

    return (
        <>

            <section className="delivery-timings-section">
                <div className="delivery-timings-container">
                    <h2>{data?.title || "Delivery Slot Timings"}</h2>
                    <p>
                        {data?.description ||
                            "Choose a convenient delivery time for your order."}
                    </p>

                    <div className="delivery-timings-list" aria-live="polite">
                        {loading ? (
                            <p className="delivery-timings-state">
                                Loading delivery timings…
                            </p>
                        ) : error ? (
                            <p className="delivery-timings-state error">{error}</p>
                        ) : slots.length === 0 ? (
                            <p className="delivery-timings-state">
                                Delivery timings will be updated soon.
                            </p>
                        ) : (
                            slots.map((slot) => {
                                const slotStyle = [
                                    "morning",
                                    "night",
                                    "neutral",
                                ].includes(slot.type)
                                    ? slot.type
                                    : "neutral";

                                return (
                                    <div
                                        key={slot.id}
                                        className={`delivery-timing-card delivery-timing-card--${slotStyle}`}
                                    >
                                        {slot.icon ? (
                                            <img loading="lazy" decoding="async"
                                                src={slot.icon}
                                                alt=""
                                                aria-hidden="true"
                                                className="delivery-timing-icon"
                                            />
                                        ) : (
                                            <span
                                                className="delivery-timing-fallback-icon"
                                                aria-hidden="true"
                                            >
                                                {slotStyle === "night" ? "☾" : "☀"}
                                            </span>
                                        )}
                                        <span className="delivery-timing-content">
                                            <span className="delivery-timing-label">
                                                {slot.label}
                                            </span>
                                            <span className="delivery-timing-time">
                                                {slot.time}
                                            </span>
                                        </span>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </section>
        </>
    );
};

export default DeliveryTimings;
