"use client";
export default function ErrorBoundary({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel" role="alert" style={{ maxWidth: 560 }}>
      <h1 className="h2">Something went wrong on this page</h1>
      <p className="muted" style={{ margin: "8px 0 16px" }}>{error.message || "Unexpected error."} Your saved plans and check-ins are not affected.</p>
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
