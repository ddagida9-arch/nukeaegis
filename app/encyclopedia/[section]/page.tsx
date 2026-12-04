import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import EncyclopediaApp from '@/components/encyclopedia/EncyclopediaApp';
import { ENC_SECTIONS, type EncSlug } from '@/lib/encyclopedia';

export const dynamicParams = false;
export function generateStaticParams() { return ENC_SECTIONS.map((x) => ({ section: x.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const x = ENC_SECTIONS.find((v) => v.slug === section);
  return { title: x ? `${x.ko} — 핵무기 백과사전` : '핵무기 백과사전' };
}
export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!ENC_SECTIONS.some((x) => x.slug === section)) notFound();
  return <EncyclopediaApp section={section as EncSlug} />;
}
