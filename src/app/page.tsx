export default function HomePage() {
  return (
    <main style={{ maxWidth: "720px" }}>
      <h1>GTA Real Estate Leads API</h1>
      <p>
        REST API for capturing, deduplicating, and managing real estate leads across
        website forms, social ads, phone calls, and referrals.
      </p>
      <h2>Endpoints (require <code>x-api-key</code> header)</h2>
      <ul>
        <li><code>POST /api/leads</code> — Create or merge a lead</li>
        <li><code>GET /api/leads</code> — List leads with <code>status</code>, <code>source</code>, <code>limit</code>, and <code>cursor</code></li>
        <li><code>GET /api/leads/:id</code> — Get a single lead with notes</li>
        <li><code>PATCH /api/leads/:id</code> — Update lead status and/or append a note</li>
      </ul>
    </main>
  );
}
