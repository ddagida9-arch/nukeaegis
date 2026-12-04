import { ProductDetail } from '@/components/safe72/Products';
import { PRODUCTS } from '@/lib/safe72/products';
import { safe72Meta } from '@/lib/safe72/seo';

export const dynamicParams = false;
export function generateStaticParams() { return PRODUCTS.map((p) => ({ id: p.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = PRODUCTS.find((x) => x.id === id)!;
  return safe72Meta(p.name, `${p.name} (${p.tagline}) — ${p.intent}`, `/safe72/products/${p.id}/`);
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetail id={id} />;
}
