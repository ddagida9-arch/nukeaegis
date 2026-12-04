'use client';
// Risk trend (ECharts): event count per hour/day coloured by the highest grade, plus average grade line.
import { useEffect, useRef } from 'react';
import type { Stats } from '@/lib/monitor/types';
import { RISK_COLORS, type MLang } from './i18n';

export default function TrendChart({ stats, lang, title }: { stats: Stats | null; lang: MLang; title: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<import('echarts/core').ECharts | null>(null);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      const echarts = await import('echarts/core');
      const { BarChart, LineChart } = await import('echarts/charts');
      const { GridComponent, TooltipComponent } = await import('echarts/components');
      const { CanvasRenderer } = await import('echarts/renderers');
      echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
      if (disposed || !el.current) return;
      chart.current = echarts.init(el.current, undefined, { renderer: 'canvas' });
      ro = new ResizeObserver(() => chart.current?.resize());
      ro.observe(el.current);
      draw();
    })();
    return () => {
      disposed = true;
      ro?.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = () => {
    const c = chart.current;
    if (!c) return;
    const s = stats?.series ?? [];
    const fmt = new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-GB', stats?.bucket === 'hour' ? { timeZone: 'Asia/Seoul', day: '2-digit', hour: '2-digit', hour12: false } : { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' });
    c.setOption({
      animation: false,
      grid: { left: 30, right: 30, top: 18, bottom: 20 },
      tooltip: { trigger: 'axis', backgroundColor: '#111827', borderColor: '#e2e8f0', textStyle: { color: '#0f172a', fontSize: 11 } },
      xAxis: { type: 'category', data: s.map((p) => fmt.format(new Date(p.t))), axisLabel: { color: '#64748b', fontSize: 10 }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
      yAxis: [
        { type: 'value', minInterval: 1, axisLabel: { color: '#64748b', fontSize: 10 }, splitLine: { lineStyle: { color: '#e2e8f0' } } },
        { type: 'value', min: 1, max: 5, interval: 1, axisLabel: { color: '#64748b', fontSize: 10 }, splitLine: { show: false } },
      ],
      series: [
        { name: title, type: 'bar', data: s.map((p) => ({ value: p.n, itemStyle: { color: RISK_COLORS[p.max_risk] } })), barMaxWidth: 14 },
        { name: lang === 'ko' ? '평균 등급' : 'Avg grade', type: 'line', yAxisIndex: 1, data: s.map((p) => p.avg_risk), symbol: 'none', lineStyle: { color: '#2563eb', width: 1.5 } },
      ],
    });
  };
  useEffect(draw); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} style={{ width: '100%', height: '100%', minHeight: 80 }} aria-label={title} role="img" />;
}
