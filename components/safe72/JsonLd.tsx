// Structured data (schema.org) for SAFE72 pages. Rendered on the server into the static HTML.
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  // JSON.stringify output with "<" escaped cannot close the script element
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }} />;
}
