import { CourseView } from '@/components/safe72/Academy';
import JsonLd from '@/components/safe72/JsonLd';
import { COURSES } from '@/lib/safe72/academy';
import { safe72Meta } from '@/lib/safe72/seo';

export const dynamicParams = false;
export function generateStaticParams() { return COURSES.map((c) => ({ course: c.key })); }
export async function generateMetadata({ params }: { params: Promise<{ course: string }> }) {
  const { course } = await params;
  const c = COURSES.find((x) => x.key === course)!;
  return safe72Meta(`${c.title} — 생존 아카데미`, c.summary, `/safe72/academy/${c.key}/`);
}
export default async function Page({ params }: { params: Promise<{ course: string }> }) {
  const { course } = await params;
  const c = COURSES.find((x) => x.key === course)!;
  return (<>
    <JsonLd data={{ '@type': 'Course', name: c.title, description: c.summary, inLanguage: 'ko', isAccessibleForFree: true, provider: { '@type': 'Organization', name: 'SAFE72' } }} />
    <CourseView k={course} />
  </>);
}
