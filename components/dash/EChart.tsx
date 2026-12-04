'use client';
// Minimal ECharts wrapper (tree-shaken: bar, line, scatter, custom bars). The option is replaced on every change.
import { useEffect, useRef } from 'react';
import type { EChartsCoreOption } from 'echarts/core';

export default function EChart({ option, className, label }: { option: EChartsCoreOption; className?: string; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<import('echarts/core').ECharts | null>(null);
  const opt = useRef(option);
  opt.current = option;
  useEffect(() => {
    let disposed = false, ro: ResizeObserver | null = null;
    (async () => {
      const echarts = await import('echarts/core');
      const { BarChart, LineChart } = await import('echarts/charts');
      const { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent } = await import('echarts/components');
      const { CanvasRenderer } = await import('echarts/renderers');
      echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, CanvasRenderer]);
      if (disposed || !el.current) return;
      chart.current = echarts.init(el.current, undefined, { renderer: 'canvas' });
      chart.current.setOption(opt.current, true);
      ro = new ResizeObserver(() => chart.current?.resize());
      ro.observe(el.current);
    })();
    return () => { disposed = true; ro?.disconnect(); chart.current?.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(option, true); }, [option]);
  return <div ref={el} className={className} role="img" aria-label={label} />;
}

/** Theme-aware axis/text colours for chart options. */
export const chartColors = (theme: 'dark' | 'light') => theme === 'dark'
  ? { text: '#9bacbf', line: 'rgba(120,160,210,0.18)', strong: '#f5f8ff', a: '#4cd9ff', b: '#00dba5', c: '#ffb347', d: '#ff5b64', e: '#b48aff', f: '#f2c16b' }
  : { text: '#4d5f78', line: 'rgba(30,60,110,0.12)', strong: '#0c1a33', a: '#0b5cd6', b: '#08916d', c: '#b36200', d: '#d62839', e: '#7a4fd6', f: '#946b00' };
