'use client';

import { useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Card } from '@/components/ui';
import { InfoTip } from '@/components/ui/InfoTip';
import { useLanguage } from '@/components/i18n/LanguageProvider';

export type WaitlistSummary = {
  total: number;
  last7Days: number;
  last30Days: number;
  byStatus: { pending: number; invited: number; active: number };
  topCountries: Array<{ country: string; count: number }>;
  series: Array<{ date: string; total: number }>;
};

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { left: 40, right: 16, top: 16, bottom: 28 };

const formatDay = (date: string, withYear = false) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).replace('.', '');

/** Arredonda o teto do gráfico para um número "redondo", para as linhas de grade ficarem legíveis. */
const niceMax = (value: number) => {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude * 4 >= value) ?? 10;
  return Math.ceil(value / (step * magnitude)) * step * magnitude;
};

/** Crescimento acumulado das inscrições pela landing, do primeiro cadastro até hoje. */
export default function WaitlistGrowthCard({ waitlist, loading, periodDays, periodCount }: { waitlist: WaitlistSummary | null; loading: boolean; periodDays?: number | null; periodCount?: number }) {
  const { tx } = useLanguage();
  const [hover, setHover] = useState<number | null>(null);
  const series = waitlist?.series ?? [];

  const chart = useMemo(() => {
    if (!series.length) return null;
    const max = niceMax(Math.max(...series.map((point) => point.total), 1));
    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const x = (index: number) => PAD.left + (series.length === 1 ? innerW : (index / (series.length - 1)) * innerW);
    const y = (value: number) => PAD.top + innerH - (value / max) * innerH;
    const line = series.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.total).toFixed(1)}`).join(' ');
    const area = `${line} L${x(series.length - 1).toFixed(1)},${(PAD.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(PAD.top + innerH).toFixed(1)} Z`;
    const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({ value: Math.round(max * ratio), y: y(max * ratio) }));
    return { x, y, line, area, grid, innerW };
  }, [series]);

  const active = hover !== null ? series[hover] : series[series.length - 1];
  const status = waitlist?.byStatus;

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!chart || series.length < 2) return;
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * WIDTH;
    const index = Math.round(((position - PAD.left) / chart.innerW) * (series.length - 1));
    setHover(Math.min(series.length - 1, Math.max(0, index)));
  };

  return (
    <Card className="rounded-2xl border border-slate-200 shadow-none">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#2B5DF5]"><UserPlus size={13} />{tx('Lista de interesse')}<InfoTip text={tx('Pessoas que se inscreveram pela landing. O gráfico é acumulado, do primeiro cadastro até hoje.')} /></p>
          <h2 className="mt-1 text-lg font-extrabold text-ink">{tx('Crescimento das inscrições')}</h2>
        </div>
        <div className="flex gap-6">
          <div><strong className="text-2xl text-ink">{waitlist?.total ?? 0}</strong><p className="text-xs text-slate-400">{tx('inscritos')}</p></div>
          {periodDays && periodCount !== undefined ? (
            <div><strong className="text-2xl text-emerald-600">+{periodCount}</strong><p className="text-xs text-slate-400">{tx('em')} {periodDays} {tx('dias')}</p></div>
          ) : (
            <>
              <div><strong className="text-2xl text-emerald-600">+{waitlist?.last7Days ?? 0}</strong><p className="text-xs text-slate-400">{tx('em 7 dias')}</p></div>
              <div><strong className="text-2xl text-[#2B5DF5]">+{waitlist?.last30Days ?? 0}</strong><p className="text-xs text-slate-400">{tx('em 30 dias')}</p></div>
            </>
          )}
        </div>
      </div>

      {loading && !waitlist ? <div className="mt-5 h-56 animate-pulse rounded-2xl bg-slate-50" /> : chart ? (
        <div className="mt-4">
          <p className="h-5 text-xs font-semibold text-slate-500" aria-live="polite">
            {active ? <><strong className="text-ink">{active.total}</strong> {tx('inscritos até')} {formatDay(active.date, true)}</> : null}
          </p>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mt-1 w-full touch-none select-none" role="img" aria-label={tx('Gráfico de crescimento acumulado das inscrições')} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <defs>
              <linearGradient id="waitlist-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2B5DF5" stopOpacity="0.28" /><stop offset="100%" stopColor="#2B5DF5" stopOpacity="0" /></linearGradient>
            </defs>
            {chart.grid.map((line) => (
              <g key={line.value}>
                <line x1={PAD.left} x2={WIDTH - PAD.right} y1={line.y} y2={line.y} className="stroke-slate-200" strokeWidth="1" strokeDasharray={line.value === 0 ? undefined : '3 4'} />
                <text x={PAD.left - 8} y={line.y + 3} textAnchor="end" className="fill-slate-400" fontSize="10">{line.value}</text>
              </g>
            ))}
            <path d={chart.area} fill="url(#waitlist-area)" />
            <path d={chart.line} fill="none" stroke="#2B5DF5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {hover !== null ? <line x1={chart.x(hover)} x2={chart.x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-slate-300" strokeWidth="1" /> : null}
            {active ? <circle cx={chart.x(hover ?? series.length - 1)} cy={chart.y(active.total)} r="5" fill="#2B5DF5" className="stroke-white" strokeWidth="2" /> : null}
            <text x={PAD.left} y={HEIGHT - 8} fontSize="10" className="fill-slate-400">{formatDay(series[0].date, true)}</text>
            {series.length > 2 ? <text x={(PAD.left + WIDTH - PAD.right) / 2} y={HEIGHT - 8} textAnchor="middle" fontSize="10" className="fill-slate-400">{formatDay(series[Math.floor(series.length / 2)].date)}</text> : null}
            <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" fontSize="10" className="fill-slate-400">{tx('Hoje')}</text>
          </svg>
        </div>
      ) : <p className="mt-6 rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-400">{tx('Ainda não há inscrições na lista de interesse.')}</p>}

      {status ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs">
          <span className="rounded-full bg-amber-50 px-3 py-1 font-bold text-amber-700">{status.pending} {tx('aguardando convite')}</span>
          <span className="rounded-full bg-blue-50 px-3 py-1 font-bold text-[#2B5DF5]">{status.invited} {tx('convidados')}</span>
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-bold text-emerald-700">{status.active} {tx('já entraram')}</span>
          {waitlist?.topCountries.length ? <span className="ml-auto text-slate-400">{waitlist.topCountries.map((item) => `${item.country} ${item.count}`).join(' · ')}</span> : null}
        </div>
      ) : null}
    </Card>
  );
}
