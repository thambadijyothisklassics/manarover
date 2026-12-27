import { useCallback, useEffect, useMemo, useState } from "react";

import { Link, useNavigate } from "react-router-dom";

import "../styles/support-tickets.css";



type RequesterRole = "user" | "seller" | "delivery" | string;



type Agent = {

  name?: string;

  employee_id?: string;

};



type TicketUpdate = {

  id: string;

  status: string;

  message: string;

  created_at: string;

  customer_contacted?: boolean;

  requester_contacted?: boolean;

  agent?: Agent | null;

};



type Ticket = {

  id: string;

  ticket_number: string;

  requester_role?: RequesterRole;

  support_channel?: string;

  context_type?: string;

  context_id?: string;

  booking_id?: string;

  batch_id?: string;

  batch_number?: string;

  order_id: string;

  order_number?: string;

  order_customer_name?: string;

  item_name?: string;

  issue_type: string;

  subject: string;

  description: string;

  priority: string;

  status: string;

  created_at: string;

  updated_at: string;

  updates?: TicketUpdate[];

  last_customer_contact?: (Agent & { contacted_at?: string }) | null;

  last_requester_contact?: (Agent & { contacted_at?: string }) | null;

};



type Payload = {

  success: boolean;

  authenticated?: boolean;

  requester_role?: RequesterRole;

  support_channel?: string;

  tickets?: Ticket[];

  csrf_token?: string;

  login_url?: string;

  message?: string;

};




function roleLabel(role: RequesterRole | undefined): string {

  if (role === "seller") return "Seller Support";

  if (role === "delivery") return "Delivery Support";

  return "Customer Support";

}



function roleNoun(role: RequesterRole | undefined): string {

  if (role === "seller") return "seller";

  if (role === "delivery") return "delivery person";

  return "customer";

}



function raiseIssueUrl(role: RequesterRole | undefined): string {

  if (role === "seller") return "/seller/bookings";

  if (role === "delivery") return "/delivery/batches";

  return "/orders";

}



function raiseIssueLabel(role: RequesterRole | undefined): string {

  if (role === "seller") return "Go to Seller Bookings";

  if (role === "delivery") return "Go to Delivery Batches";

  return "Raise New Issue";

}



export default function SupportTicketsPage() {

  const navigate = useNavigate();

  const [tickets, setTickets] = useState<Ticket[]>([]);

  const [requesterRole, setRequesterRole] = useState<RequesterRole>("user");

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");



  const load = useCallback(async () => {

    setLoading(true);

    setError("");



    try {

      const response = await fetch("/react/api/support/tickets", {

        credentials: "include",

        headers: { Accept: "application/json" },

      });



      const payload = (await response

        .json()

        .catch(() => ({}))) as Payload;



      if (response.status === 401) {

        navigate(payload.login_url || "/react/login", {

          replace: true,

        });

        return;

      }



      if (!response.ok || payload.success !== true) {

        throw new Error(

          payload.message || "Unable to load support tickets.",

        );

      }



      setRequesterRole(payload.requester_role || "user");

      setTickets(payload.tickets || []);

    } catch (err) {

      setError(

        err instanceof Error

          ? err.message

          : "Unable to load support tickets.",

      );

    } finally {

      setLoading(false);

    }

  }, [navigate]);



  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);



  const noun = roleNoun(requesterRole);

  const supportName = roleLabel(requesterRole);

  const issueUrl = raiseIssueUrl(requesterRole);



  const activeCount = useMemo(

    () =>

      tickets.filter(

        (ticket) =>

          !["resolved", "closed"].includes(

            String(ticket.status || "").toLowerCase(),

          ),

      ).length,

    [tickets],

  );



  return (

    <>

      <main className="support-tickets-page">

        <div className="st-shell">

          <section className="st-head">

            <div>

              <span className="st-number">Help & Support</span>

              <h1>My Tickets</h1>

              <p>

                Track your support requests and see updates from the complaint-management team.

              </p>

            </div>



            <div className="st-actions">

              <Link className="st-btn" to={issueUrl}>

                {raiseIssueLabel(requesterRole)}

              </Link>



              {requesterRole === "user" ? (

                <Link className="st-btn secondary" to="/contact-us">

                  Contact Us

                </Link>

              ) : null}

            </div>

          </section>



          <section className="st-summary" aria-label="Support ticket summary">
            <article className="st-summary-card">
              <span>Support channel</span>
              <strong>{supportName}</strong>
            </article>
            <article className="st-summary-card">
              <span>Active tickets</span>
              <strong>{activeCount}</strong>
            </article>
            <article className="st-summary-card">
              <span>Total tickets</span>
              <strong>{tickets.length}</strong>
            </article>
          </section>



          {error ? (

            <div className="st-alert" role="alert">

              {error}

            </div>

          ) : null}



          {loading ? (

            <div className="st-empty st-loading">Loading your tickets…</div>

          ) : tickets.length ? (

            <section className="st-grid">

              {tickets.map((ticket) => {

                const lastContact =

                  ticket.last_requester_contact ||

                  ticket.last_customer_contact;



                return (

                  <article className="st-ticket" key={ticket.id}>

                    <div className="st-ticket-top">

                      <div>

                        <span className="st-number">

                          {ticket.ticket_number}

                        </span>

                        <h2>{ticket.subject}</h2>

                      </div>



                      <span className="st-chip">

                        {ticket.status.replaceAll("_", " ")}

                      </span>

                    </div>



                    <div className="st-meta">

                      <span>

                        {ticket.context_type

                          ? ticket.context_type.replaceAll("_", " ")

                          : supportName}

                      </span>



                      {ticket.order_number || ticket.order_id ? (

                        <span>

                          Order {ticket.order_number || ticket.order_id}

                        </span>

                      ) : null}



                      {ticket.batch_number ? (

                        <span>Batch {ticket.batch_number}</span>

                      ) : null}



                      {ticket.item_name ? (

                        <span>Item: {ticket.item_name}</span>

                      ) : null}



                      <span>{ticket.issue_type.replaceAll("_", " ")}</span>

                      <span>Priority: {ticket.priority}</span>

                    </div>



                    {ticket.order_customer_name &&

                    requesterRole !== "user" ? (

                      <p>

                        <strong>Related customer:</strong>{" "}

                        {ticket.order_customer_name}

                      </p>

                    ) : null}



                    <p className="st-desc">{ticket.description}</p>



                    {lastContact ? (

                      <p>

                        <strong>Support contacted this {noun}:</strong>{" "}

                        {lastContact.name || "Support employee"} (

                        {lastContact.employee_id ||

                          "Employee ID unavailable"}

                        )

                      </p>

                    ) : null}



                    {ticket.updates?.length ? (

                      <div className="st-updates">

                        <strong>Support updates</strong>



                        {ticket.updates.map((update) => (

                          <div className="st-update" key={update.id}>

                            <div>

                              <strong>

                                {update.agent?.name || "Support team"}

                              </strong>

                              {update.agent?.employee_id

                                ? ` (${update.agent.employee_id})`

                                : ""}{" "}

                              ·{" "}

                              {new Date(

                                update.created_at,

                              ).toLocaleString()}

                            </div>



                            {update.message ? (

                              <div>{update.message}</div>

                            ) : null}

                          </div>

                        ))}

                      </div>

                    ) : null}

                  </article>

                );

              })}

            </section>

          ) : (

            <section className="st-empty">

              <span className="st-empty-icon" aria-hidden="true">0</span>

              <h2>No tickets yet</h2>

              <p>

                New {supportName.toLowerCase()} tickets should start from the related{" "}

                {requesterRole === "delivery"

                  ? "delivery batch/order"

                  : requesterRole === "seller"

                    ? "seller booking/order"

                    : "customer order"}{" "}

                so the complaint-management team receives the correct context.

              </p>

            </section>

          )}

        </div>

      </main>

    </>

  );

}
