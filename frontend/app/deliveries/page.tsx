"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

import AppSidebar from "@/components/AppSidebar";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/contexts/AuthContext";

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const PAGE_SIZE = 10;

interface Delivery {
  delivery_id: string;
  order_id: string;
  status: string;
}

interface DeliveryStatusCounts {
  assigned: number;
  picked_up: number;
  in_transit: number;
  delivered: number;
}

interface DeliveriesResponse {
  deliveries: Delivery[];
  total: number;
  page: number;
  page_size: number;
  status_counts: DeliveryStatusCounts;
}

type UpdateableStatus = "PICKED_UP" | "IN_TRANSIT" | "DELIVERED";

interface ActionMessage {
  type: "success" | "error";
  message: string;
}

const EMPTY_STATUS_COUNTS: DeliveryStatusCounts = {
  assigned: 0,
  picked_up: 0,
  in_transit: 0,
  delivered: 0,
};

function formatStatus(status?: string) {
  if (!status) return "N/A";

  return status
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function getStatusCountKey(status?: string): keyof DeliveryStatusCounts | null {
  switch (status?.toUpperCase()) {
    case "ASSIGNED":
      return "assigned";

    case "PICKED_UP":
      return "picked_up";

    case "IN_TRANSIT":
      return "in_transit";

    case "DELIVERED":
      return "delivered";

    default:
      return null;
  }
}

function getNextStatuses(status?: string): UpdateableStatus[] {
  switch (status?.toUpperCase()) {
    case "ASSIGNED":
      return ["PICKED_UP"];

    case "PICKED_UP":
      return ["IN_TRANSIT"];

    case "IN_TRANSIT":
      return ["DELIVERED"];

    default:
      return [];
  }
}

function StatusBadge({ status }: { status?: string }) {
  const normalizedStatus = status?.toUpperCase() ?? "";

  let styles = "border-border bg-surface-muted text-muted-foreground";

  if (normalizedStatus === "DELIVERED") {
    styles = "border-success/20 bg-success/10 text-success";
  } else if (
    ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(normalizedStatus)
  ) {
    styles = "border-warning/20 bg-warning/10 text-warning";
  } else if (["CANCELLED", "FAILED", "REJECTED"].includes(normalizedStatus)) {
    styles = "border-danger/20 bg-danger/10 text-danger";
  }

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium ${styles}`}
    >
      {formatStatus(status)}
    </span>
  );
}

export default function DeliveriesPage() {
  const { user } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [paginationError, setPaginationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [statusCounts, setStatusCounts] =
    useState<DeliveryStatusCounts>(EMPTY_STATUS_COUNTS);

  const [selectedStatuses, setSelectedStatuses] = useState<
    Record<string, string>
  >({});

  const [updatingDeliveryId, setUpdatingDeliveryId] = useState<string | null>(
    null,
  );

  const [actionMessage, setActionMessage] = useState<ActionMessage | null>(
    null,
  );

  const isAdmin = user?.role === "ADMIN";

  const fetchDeliveries = useCallback(
    async (signal: AbortSignal) => {
      if (!API_URL) {
        setError(
          "API URL is not configured. Check your frontend environment variables.",
        );
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");
      setActionMessage(null);

      try {
        const response = await fetch(
          `${API_URL}/deliveries?page=${page}&page_size=${PAGE_SIZE}`,
          {
            method: "GET",
            credentials: "include",
            headers: {
              Accept: "application/json",
            },
            signal,
          },
        );

        if (!response.ok) {
          let message = "Unable to load deliveries.";

          try {
            const data = await response.json();

            if (response.status === 403) {
              message = "Admin access required.";
            } else {
              message = data.detail || data.message || message;
            }
          } catch {
            // Keep the default error message.
          }

          throw new Error(message);
        }

        const data: DeliveriesResponse = await response.json();

        const records = data.deliveries ?? [];

        setDeliveries(records);
        setTotal(data.total ?? 0);
        setStatusCounts(data.status_counts ?? EMPTY_STATUS_COUNTS);

        setSelectedStatuses(
          Object.fromEntries(
            records.map((delivery) => [delivery.delivery_id, delivery.status]),
          ),
        );
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;

        setError(err instanceof Error ? err.message : "Something went wrong.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [page],
  );

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    fetchDeliveries(controller.signal);

    return () => controller.abort();
  }, [fetchDeliveries, refreshKey, isAdmin]);

  const handleStatusUpdate = async (delivery: Delivery) => {
    if (!API_URL) {
      setActionMessage({
        type: "error",
        message: "API URL is not configured.",
      });
      return;
    }

    const newStatus = selectedStatuses[delivery.delivery_id];

    if (!newStatus || newStatus === delivery.status) {
      return;
    }

    const allowedStatuses = getNextStatuses(delivery.status);

    if (!allowedStatuses.includes(newStatus as UpdateableStatus)) {
      setActionMessage({
        type: "error",
        message: "Invalid status transition. Select the next valid status.",
      });
      return;
    }

    setUpdatingDeliveryId(delivery.delivery_id);
    setActionMessage(null);

    try {
      const response = await fetch(
        `${API_URL}/deliveries/${encodeURIComponent(
          delivery.delivery_id,
        )}/status`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: newStatus,
          }),
        },
      );

      if (!response.ok) {
        let message = "Unable to update delivery status.";

        try {
          const data = await response.json();
          message = data.detail || data.message || message;
        } catch {
          // Keep the default error message.
        }

        throw new Error(message);
      }

      setDeliveries((current) =>
        current.map((item) =>
          item.delivery_id === delivery.delivery_id
            ? { ...item, status: newStatus }
            : item,
        ),
      );

      setSelectedStatuses((current) => ({
        ...current,
        [delivery.delivery_id]: newStatus,
      }));

      // Update global status counts immediately after a successful update.
      setStatusCounts((current) => {
        const next = { ...current };

        const previousKey = getStatusCountKey(delivery.status);
        const nextKey = getStatusCountKey(newStatus);

        if (previousKey) {
          next[previousKey] = Math.max(0, next[previousKey] - 1);
        }

        if (nextKey) {
          next[nextKey] += 1;
        }

        return next;
      });

      setActionMessage({
        type: "success",
        message: `Delivery status updated to ${formatStatus(newStatus)}.`,
      });
    } catch (err) {
      setActionMessage({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Something went wrong while updating the delivery.",
      });
    } finally {
      setUpdatingDeliveryId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    setPageInput(String(page));
    setPaginationError("");
  }, [page]);

  const handlePageNavigation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const requestedPage = Number(pageInput);

    if (
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > totalPages
    ) {
      setPaginationError(`Enter a page number between 1 and ${totalPages}.`);
      return;
    }

    setPaginationError("");
    setPage(requestedPage);
  };

  return (
    <ProtectedRoute>
      <main className="min-h-screen bg-background text-foreground">
        {!isAdmin ? (
          <div className="flex min-h-screen items-center justify-center px-4">
            <div className="max-w-md rounded-lg border border-border bg-surface p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-xl text-danger">
                !
              </div>

              <h1 className="mt-4 text-xl font-semibold">Access restricted</h1>

              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Delivery management is available to FlowMesh administrators
                only.
              </p>

              <Link
                href="/"
                className="mt-6 inline-flex items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-background transition hover:bg-accent-hover"
              >
                Return to Dashboard
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex min-h-screen">
            {/* Desktop Sidebar */}
            <aside className="hidden w-60 shrink-0 border-r border-border bg-surface lg:flex lg:flex-col">
              <AppSidebar activeItem="Deliveries" />
            </aside>

            {/* Mobile Navigation */}
            {mobileMenuOpen && (
              <div className="fixed inset-0 z-50 lg:hidden">
                <button
                  aria-label="Close navigation menu"
                  className="absolute inset-0 bg-black/60"
                  onClick={() => setMobileMenuOpen(false)}
                />

                <aside className="relative flex h-full w-[85%] max-w-72 flex-col border-r border-border bg-surface">
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="absolute right-4 top-5 z-10 flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-surface-hover"
                  >
                    ×
                  </button>

                  <AppSidebar
                    activeItem="Deliveries"
                    onNavigate={() => setMobileMenuOpen(false)}
                  />
                </aside>
              </div>
            )}

            {/* Main Content */}
            <section className="min-w-0 flex-1">
              {/* Delivery Content */}
              <div className="mx-auto max-w-[1600px] space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
                {/* Page Introduction */}
                <section className="flex flex-col justify-between gap-4 border-b border-border pb-7 sm:flex-row sm:items-end">
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => setMobileMenuOpen(true)}
                      aria-label="Open navigation menu"
                      className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-lg text-muted-foreground transition hover:bg-surface-hover lg:hidden"
                    >
                      ☰
                    </button>

                    <div>
                      <p className="text-sm font-medium text-accent">
                        FlowMesh / Operations
                      </p>

                      <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                        Delivery Management
                      </h2>

                      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                        Monitor delivery assignments, track fulfillment
                        progress, and manage delivery statuses across FlowMesh.
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setRefreshKey((current) => current + 1)}
                    disabled={loading || updatingDeliveryId !== null}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-sm font-medium text-foreground transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>{loading ? "Loading..." : "↻ Refresh"}</span>
                  </button>
                </section>

                {/* Delivery Summary */}
                <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                  <div className="rounded-lg border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">
                      Total Deliveries
                    </p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
                      {loading ? "—" : total}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">Assigned</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-warning">
                      {loading ? "—" : statusCounts.assigned}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">Picked Up</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
                      {loading ? "—" : statusCounts.picked_up}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">In Transit</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-accent">
                      {loading ? "—" : statusCounts.in_transit}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">Delivered</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-success">
                      {loading ? "—" : statusCounts.delivered}
                    </p>
                  </div>
                </section>

                {/* Deliveries Table */}
                <section className="overflow-hidden rounded-lg border border-border bg-surface">
                  <div className="flex flex-col gap-1 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-sm font-semibold">
                        Deliveries Workspace
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Live delivery data from the FlowMesh API
                      </p>
                    </div>

                    <span className="text-xs text-muted-foreground">
                      {loading
                        ? "Fetching deliveries..."
                        : `${total} total records`}
                    </span>
                  </div>

                  {/* Error */}
                  {error && (
                    <div className="m-5 rounded-md border border-danger/20 bg-danger/10 p-4">
                      <p className="text-sm font-medium text-danger">
                        Could not load deliveries
                      </p>

                      <p className="mt-1 text-sm text-muted-foreground">
                        {error}
                      </p>

                      <button
                        onClick={() => setRefreshKey((current) => current + 1)}
                        className="mt-3 text-sm font-medium text-accent hover:underline"
                      >
                        Try again
                      </button>
                    </div>
                  )}

                  {/* Update Feedback */}
                  {actionMessage && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`mx-5 mt-5 rounded-md border p-4 ${
                        actionMessage.type === "success"
                          ? "border-success/20 bg-success/10 text-success"
                          : "border-danger/20 bg-danger/10 text-danger"
                      }`}
                    >
                      <p className="text-sm font-medium">
                        {actionMessage.message}
                      </p>
                    </div>
                  )}

                  {/* Loading */}
                  {!error && loading && (
                    <div className="space-y-3 p-5">
                      {[1, 2, 3, 4].map((item) => (
                        <div
                          key={item}
                          className="h-12 animate-pulse rounded-md bg-surface-muted"
                        />
                      ))}
                    </div>
                  )}

                  {/* Empty State */}
                  {!error && !loading && deliveries.length === 0 && (
                    <div className="px-5 py-16 text-center">
                      <p className="text-sm font-medium">No deliveries found</p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        Deliveries will appear here when they are created.
                      </p>
                    </div>
                  )}

                  {/* Delivery Records */}
                  {!error && !loading && deliveries.length > 0 && (
                    <>
                      <div className="flowmesh-table-scroll">
                        <table className="w-full min-w-[1000px] text-left text-sm">
                          <thead className="border-b border-border bg-surface-muted/50">
                            <tr className="text-xs text-muted-foreground">
                              <th className="px-5 py-3 font-medium">
                                Delivery ID
                              </th>
                              <th className="px-5 py-3 font-medium">
                                Order ID
                              </th>
                              <th className="px-5 py-3 font-medium">
                                Delivery Status
                              </th>
                              <th className="px-5 py-3 font-medium">
                                Update Status
                              </th>
                              <th className="px-5 py-3 text-right font-medium">
                                Action
                              </th>
                            </tr>
                          </thead>

                          <tbody className="divide-y divide-border">
                            {deliveries.map((delivery) => {
                              const nextStatuses = getNextStatuses(
                                delivery.status,
                              );

                              const selectedStatus =
                                selectedStatuses[delivery.delivery_id] ??
                                delivery.status;

                              const isUpdating =
                                updatingDeliveryId === delivery.delivery_id;

                              const hasChanged =
                                selectedStatus !== delivery.status;

                              return (
                                <tr
                                  key={delivery.delivery_id}
                                  className="transition hover:bg-surface-hover/50"
                                >
                                  <td className="px-5 py-4 font-mono text-xs text-accent">
                                    {delivery.delivery_id}
                                  </td>

                                  <td className="px-5 py-4 font-mono text-xs text-muted-foreground">
                                    {delivery.order_id}
                                  </td>

                                  <td className="px-5 py-4">
                                    <StatusBadge status={delivery.status} />
                                  </td>

                                  <td className="px-5 py-4">
                                    <select
                                      value={selectedStatus}
                                      disabled={
                                        nextStatuses.length === 0 || isUpdating
                                      }
                                      onChange={(event) => {
                                        setSelectedStatuses((current) => ({
                                          ...current,
                                          [delivery.delivery_id]:
                                            event.target.value,
                                        }));
                                        setActionMessage(null);
                                      }}
                                      className="h-9 min-w-36 rounded-md border border-border bg-background px-3 text-xs text-foreground outline-none transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      <option value={delivery.status}>
                                        {formatStatus(delivery.status)}
                                      </option>

                                      {nextStatuses.map((status) => (
                                        <option key={status} value={status}>
                                          {formatStatus(status)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  <td className="px-5 py-4 text-right">
                                    <button
                                      onClick={() =>
                                        handleStatusUpdate(delivery)
                                      }
                                      disabled={
                                        !hasChanged ||
                                        isUpdating ||
                                        updatingDeliveryId !== null
                                      }
                                      className="inline-flex min-w-24 items-center justify-center rounded-md bg-accent px-3 py-2 text-xs font-medium text-background transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      {isUpdating ? "Updating..." : "Update"}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination */}
                      <div className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-muted-foreground">
                          Showing {(page - 1) * PAGE_SIZE + 1}–
                          {Math.min(page * PAGE_SIZE, total)} of {total}{" "}
                          deliveries
                        </p>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setPage((current) => current - 1)}
                            disabled={page <= 1 || updatingDeliveryId !== null}
                            className="rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Previous
                          </button>

                          <form
                            onSubmit={handlePageNavigation}
                            className="flex items-center gap-2"
                          >
                            <label
                              htmlFor="delivery-page-input"
                              className="whitespace-nowrap text-xs text-muted-foreground"
                            >
                              Page
                            </label>
                            <input
                              id="delivery-page-input"
                              type="number"
                              min={1}
                              max={totalPages}
                              step={1}
                              value={pageInput}
                              onChange={(event) => {
                                setPageInput(event.target.value);
                                setPaginationError("");
                              }}
                              disabled={loading || updatingDeliveryId !== null}
                              aria-label="Go to delivery page"
                              className="h-8 w-16 rounded-md border border-border bg-background px-2 text-center text-xs tabular-nums text-foreground outline-none transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            <span className="whitespace-nowrap text-xs text-muted-foreground">
                              of {totalPages}
                            </span>
                            <button
                              type="submit"
                              disabled={loading || updatingDeliveryId !== null}
                              className="rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Go
                            </button>
                          </form>

                          <button
                            onClick={() => setPage((current) => current + 1)}
                            disabled={
                              page >= totalPages || updatingDeliveryId !== null
                            }
                            className="rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                      {paginationError && (
                        <p
                          role="alert"
                          className="px-5 pb-4 text-xs text-danger"
                        >
                          {paginationError}
                        </p>
                      )}
                    </>
                  )}
                </section>
              </div>
            </section>
          </div>
        )}
      </main>
    </ProtectedRoute>
  );
}
