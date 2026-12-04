'use client';
import dynamic from 'next/dynamic';

const ScenarioApp = dynamic(() => import('./ScenarioApp'), { ssr: false });
const ReviewApp = dynamic(() => import('./ReviewApp'), { ssr: false });
export default function Scenario() {
  return <ScenarioApp />;
}
export function ScenarioReview() {
  return <ReviewApp />;
}
