"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import AppSidebar from "@/components/AppSidebar";
import ProtectedRoute from "@/components/ProtectedRoute";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

const PAGE_SIZE = 10;

interface Order {
  order_id: string;
  user_id?: string;
  product_id: string;
  quantity: number;
  status: string;
  delivery?: {
    delivery_id?: string;
    status?: string;
  } | null;
}

interface OrdersResponse {
  orders: Order[];
  total: number;
  page: number;
  page_size: number;
}

function formatStatus(status?: string) {
  if (!status) return "N/A";

  return status
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function StatusBadge({ status }: { status?: string }) {
  const normalizedStatus = status?.toUpperCase() ?? "";

  let styles = "border-border bg-surface-muted text-muted-foreground";

  if (
    ["DELIVERED", "COMPLETED", "CONFIRMED", "SUCCESS"].includes(
      normalizedStatus,
    )
  ) {
    styles = "border-success/20 bg-success/10 text-success";
  } else if (
    ["PENDING", "PROCESSING", "ASSIGNED", "IN_TRANSIT"].includes(
      normalizedStatus,
    )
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

export default function OrdersPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [paginationError, setPaginationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchOrders = useCallback(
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

      try {
        const response = await fetch(
          `${API_URL}/orders?page=${page}&page_size=${PAGE_SIZE}`,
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
          let message = "Unable to load orders.";

          try {
            const data = await response.json();
            message = data.detail || data.message || message;
          } catch {
            // Keep the default error message.
          }

          throw new Error(message);
        }

        const data: OrdersResponse = await response.json();

        setOrders(data.orders ?? []);
        setTotal(data.total ?? 0);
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
    const controller = new AbortController();

    fetchOrders(controller.signal);

    return () => controller.abort();
  }, [fetchOrders, refreshKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Keep the page input synchronized with Previous and Next navigation.
  useEffect(() => {
    setPageInput(String(page));
    setPaginationError("");
  }, [page]);

  function handlePageNavigation(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const requestedPage = Number(pageInput);

    if (
      pageInput.trim() === "" ||
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > totalPages
    ) {
      setPaginationError(`Enter a page number between 1 and ${totalPages}.`);
      return;
    }

    setPaginationError("");

    if (requestedPage !== page) {
      setPage(requestedPage);
    }
  }

  return (
    <ProtectedRoute>
      <main className="min-h-screen bg-background text-foreground">
        <div className="flex min-h-screen">
          {/* Desktop Sidebar */}
          <aside className="hidden w-60 shrink-0 border-r border-border bg-surface lg:flex lg:flex-col">
            <AppSidebar activeItem="Orders" />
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
                  activeItem="Orders"
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </aside>
            </div>
          )}

          {/* Main Content */}
          <section className="min-w-0 flex-1">
            {/* Header */}
            <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-4 backdrop-blur sm:px-6 lg:px-8">
              <button
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-lg text-muted-foreground hover:bg-surface-hover lg:hidden"
              >
                ☰
              </button>

              <div>
                <p className="text-xs text-muted">Operations</p>
                <h1 className="mt-0.5 text-lg font-semibold tracking-tight sm:text-xl">
                  Orders
                </h1>
              </div>
            </header>

            {/* Orders Content */}
            <div className="mx-auto max-w-[1600px] space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
              <section className="flex flex-col justify-between gap-4 border-b border-border pb-7 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-accent">
                    FlowMesh / Operations
                  </p>

                  <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                    Order Management
                  </h2>

                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                    Track orders, monitor processing status, and follow delivery
                    progress across the order pipeline.
                  </p>
                </div>

                <button
                  onClick={() => setRefreshKey((current) => current + 1)}
                  disabled={loading}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-sm font-medium text-foreground transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{loading ? "Loading..." : "↻ Refresh"}</span>
                </button>
              </section>

              {/* Order Summary */}
              <section className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-surface p-5">
                  <p className="text-sm text-muted-foreground">Total Orders</p>

                  <p className="mt-2 text-3xl font-semibold tracking-tight">
                    {loading ? "—" : total}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-surface p-5">
                  <p className="text-sm text-muted-foreground">
                    Orders on This Page
                  </p>

                  <p className="mt-2 text-3xl font-semibold tracking-tight">
                    {loading ? "—" : orders.length}
                  </p>
                </div>
              </section>

              {/* Orders Table */}
              <section className="overflow-hidden rounded-lg border border-border bg-surface">
                <div className="flex flex-col gap-1 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">Orders Workspace</h3>

                    <p className="mt-1 text-xs text-muted-foreground">
                      Live order data from the FlowMesh API
                    </p>
                  </div>

                  <span className="text-xs text-muted-foreground">
                    {loading ? "Fetching orders..." : `${total} total records`}
                  </span>
                </div>

                {error && (
                  <div className="m-5 rounded-md border border-danger/20 bg-danger/10 p-4">
                    <p className="text-sm font-medium text-danger">
                      Could not load orders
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

                {!error && !loading && orders.length === 0 && (
                  <div className="px-5 py-16 text-center">
                    <p className="text-sm font-medium">No orders found</p>

                    <p className="mt-2 text-sm text-muted-foreground">
                      Orders will appear here when they are created.
                    </p>
                  </div>
                )}

                {!error && !loading && orders.length > 0 && (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[950px] text-left text-sm">
                        <thead className="border-b border-border bg-surface-muted/50">
                          <tr className="text-xs text-muted-foreground">
                            <th className="px-5 py-3 font-medium">Order ID</th>

                            <th className="px-5 py-3 font-medium">
                              Product ID
                            </th>

                            <th className="px-5 py-3 font-medium">Quantity</th>

                            <th className="px-5 py-3 font-medium">
                              Order Status
                            </th>

                            <th className="px-5 py-3 font-medium">
                              Delivery Status
                            </th>

                            <th className="px-5 py-3 font-medium">Actions</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-border">
                          {orders.map((order) => (
                            <tr
                              key={order.order_id}
                              className="transition hover:bg-surface-hover/50"
                            >
                              <td className="px-5 py-4 font-mono text-xs text-accent">
                                {order.order_id}
                              </td>

                              <td className="px-5 py-4 font-mono text-xs text-muted-foreground">
                                {order.product_id}
                              </td>

                              <td className="px-5 py-4 tabular-nums">
                                {order.quantity}
                              </td>

                              <td className="px-5 py-4">
                                <StatusBadge status={order.status} />
                              </td>

                              <td className="px-5 py-4">
                                <StatusBadge status={order.delivery?.status} />
                              </td>

                              <td className="px-5 py-4">
                                <Link
                                  href={`/orders/${order.order_id}/tracking`}
                                  className="inline-flex items-center justify-center rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-xs font-medium text-accent transition hover:bg-accent/20"
                                >
                                  Track Delivery →
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination */}
                    <div className="flex flex-col gap-4 border-t border-border px-5 py-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-muted-foreground">
                          Showing {(page - 1) * PAGE_SIZE + 1}–
                          {Math.min(page * PAGE_SIZE, total)} of {total} orders
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => setPage((current) => current - 1)}
                            disabled={page <= 1 || loading}
                            className="rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Previous
                          </button>

                          <span className="px-2 text-xs tabular-nums text-muted-foreground">
                            Page {page} of {totalPages}
                          </span>

                          <button
                            onClick={() => setPage((current) => current + 1)}
                            disabled={page >= totalPages || loading}
                            className="rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>

                      <form
                        onSubmit={handlePageNavigation}
                        className="flex flex-wrap items-center justify-center gap-2 sm:justify-end"
                      >
                        <label
                          htmlFor="page-number"
                          className="text-xs text-muted-foreground"
                        >
                          Go to page:
                        </label>

                        <input
                          id="page-number"
                          type="number"
                          min={1}
                          max={totalPages}
                          step={1}
                          value={pageInput}
                          onChange={(e) => {
                            setPageInput(e.target.value);
                            setPaginationError("");
                          }}
                          disabled={loading}
                          className="h-9 w-20 rounded-md border border-border bg-surface-muted px-3 text-center text-sm outline-none focus:border-accent disabled:opacity-50"
                        />

                        <button
                          type="submit"
                          disabled={loading}
                          className="h-9 rounded-md border border-accent/30 bg-accent/10 px-4 text-xs font-medium text-accent transition hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Go
                        </button>
                      </form>

                      {paginationError && (
                        <p className="text-center text-xs text-danger sm:text-right">
                          {paginationError}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </section>
            </div>
          </section>
        </div>
      </main>
    </ProtectedRoute>
  );
}
