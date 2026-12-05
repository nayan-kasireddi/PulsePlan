import Link from "next/link";
export default function NotFound() {
  return (
    <div style={{ maxWidth: 560 }}>
      <h1 className="h1">Off the plan</h1>
      <p className="lede">That page does not exist.</p>
      <p style={{ marginTop: 20 }}><Link className="btn btn-primary" href="/today">Back to Today</Link></p>
    </div>
  );
}
