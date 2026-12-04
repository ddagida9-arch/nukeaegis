import { ProductList } from '@/components/safe72/Products';
import JsonLd from '@/components/safe72/JsonLd';
import { PRODUCTS } from '@/lib/safe72/products';
import { safe72Meta } from '@/lib/safe72/seo';

export const metadata = safe72Meta('SAFE72 생존배낭 라인업', 'SAFE72 BASIC부터 CORPORATE까지 9개 라인업(기획안)과 상품 비교.', '/safe72/products/');
export default function Page() {
  return (<>
    <JsonLd data={{ '@type': 'ItemList', name: 'SAFE72 생존배낭 라인업', itemListElement: PRODUCTS.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `/safe72/products/${p.id}/` })) }} />
    <ProductList />
  </>);
}
