import { ArticleBySlug } from '@/components/safe72/Magazine';
import JsonLd from '@/components/safe72/JsonLd';
import { ARTICLES } from '@/lib/safe72/magazine';
import { safe72Meta } from '@/lib/safe72/seo';

export const dynamicParams = false;
export function generateStaticParams() { return ARTICLES.map((a) => ({ slug: a.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = ARTICLES.find((x) => x.slug === slug)!;
  return safe72Meta(a.title, a.lead, `/safe72/magazine/${a.slug}/`);
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = ARTICLES.find((x) => x.slug === slug)!;
  return (<>
    <JsonLd data={{ '@type': 'Article', headline: a.title, description: a.lead, datePublished: a.published, dateModified: a.meta.reviewed, author: { '@type': 'Organization', name: a.author }, inLanguage: 'ko' }} />
    <ArticleBySlug slug={slug} />
  </>);
}
