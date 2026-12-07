'use client';

import { Bar } from '@/components/charts/bar';
import { BarChart } from '@/components/charts/bar-chart';
import { BarYAxis } from '@/components/charts/bar-y-axis';
import { ChartFrame, SERIES } from '@/components/charts/chart';
import { ChartTooltip } from '@/components/charts/tooltip/chart-tooltip';
import { inr } from '@/components/performance/perf-ui';
import { useReducedMotion } from '@/lib/use-reduced-motion';

export type PobBar = { name: string; value: number; quantity: number };

export function PobBars({ bars, label }: { bars: PobBar[]; label: string }) {
  const reduced = useReducedMotion();
  if (!bars.length) return null;
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4 shadow-xs">
      <ChartFrame
        height={Math.max(180, bars.length * 48 + 36)}
        label={label}
        rows={bars.map((bar) => ({
          name: bar.name,
          cells: [
            { label: 'Value', value: inr(bar.value) },
            { label: 'Quantity', value: bar.quantity.toLocaleString('en-IN') },
          ],
        }))}
      >
        <BarChart
          data={bars}
          xDataKey="name"
          orientation="horizontal"
          aspectRatio=""
          className="h-full"
          animationDuration={reduced ? 0 : 700}
          margin={{ top: 8, right: 16, bottom: 8, left: 128 }}
        >
          <Bar dataKey="value" fill={SERIES[6]} />
          <BarYAxis />
          <ChartTooltip
            showDatePill={false}
            rows={(point) => [
              { color: SERIES[6], label: 'Value', value: inr(Number(point.value ?? 0)) },
              {
                color: SERIES[0],
                label: 'Quantity',
                value: Number(point.quantity ?? 0).toLocaleString('en-IN'),
              },
            ]}
          />
        </BarChart>
      </ChartFrame>
    </section>
  );
}
