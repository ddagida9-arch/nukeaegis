'use client';
import dynamic from 'next/dynamic';

export const NuclearDash = dynamic(() => import('./nuclear/NuclearDash'), { ssr: false });
export const ClimateDash = dynamic(() => import('./climate/ClimateDash'), { ssr: false });
export const CarbonDash = dynamic(() => import('./carbon/CarbonDash'), { ssr: false });
export const GlobalWatchDash = dynamic(() => import('./globalwatch/GlobalWatchDash'), { ssr: false });
export const DashHub = dynamic(() => import('./DashHub'), { ssr: false });
