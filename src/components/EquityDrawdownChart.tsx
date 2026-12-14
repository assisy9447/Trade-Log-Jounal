import { useId, useState } from 'react';
import { EquityPoint } from '../types';
import { formatCurrency } from '../utils/analytics';

interface EquityDrawdownChartProps {
  equityCurve: EquityPoint[];
  mode: '$' | 'R';
  setMode: (mode: '$' | 'R') => void;
}

export function EquityDrawdownChart({
  equityCurve,
  mode,
  setMode,
}: EquityDrawdownChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const eqGradId = `eqGrad-${uid}`;
  const ddGradId = `ddGrad-${uid}`;

  if (!equityCurve || equityCurve.length < 2) {
    return (
      <div className="h-72 flex items-center justify-center text-slate-500 font-mono text-sm">
        Insufficient trade data to plot equity curve. Log or import trades to render telemetry.
      </div>
    );
  }

  const width = 900;
  const eqHeight = 200;
  const ddHeight = 75;
  const padLeft = 65;
  const padRight = 20;
  const plotW = width - padLeft - padRight;

  const values = equityCurve.map((d) =>
    mode === '$' ? Number(d.equity || 0) : Number(d.cumR || 0)
  );
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(1, maxVal - minVal);

  const ddValues = equityCurve.map((d) => Number(d.drawdown || 0));
  const minDD = Math.min(0, ...ddValues);
  const ddRange = Math.max(1, Math.abs(minDD));

  const getX = (i: number) => padLeft + (i / (equityCurve.length - 1)) * plotW;
  const getEqY = (v: number) => 16 + ((maxVal - v) / range) * (eqHeight - 32);
  const getDdY = (v: number) => 8 + (Math.abs(v) / ddRange) * (ddHeight - 18);

  const eqPoints = equityCurve
    .map(
      (d, i) =>
        `${getX(i)},${getEqY(mode === '$' ? Number(d.equity || 0) : Number(d.cumR || 0))}`
    )
    .join(' ');
  const eqArea = `${getX(0)},${eqHeight} ${eqPoints} ${getX(equityCurve.length - 1)},${eqHeight}`;

  const ddPoints = equityCurve
    .map((d, i) => `${getX(i)},${getDdY(Number(d.drawdown || 0))}`)
    .join(' ');
  const ddArea = `${getX(0)},8 ${ddPoints} ${getX(equityCurve.length - 1)},8`;

  const safeHoverIdx =
    hoverIdx !== null && equityCurve[hoverIdx] ? hoverIdx : equityCurve.length - 1;
  const hovered = equityCurve[safeHoverIdx];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-4">
          <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
            Equity &amp; Underwater Drawdown
          </span>
          {hovered && (
            <div className="flex items-center gap-3 text-xs font-mono bg-slate-900/90 px-3 py-1 rounded border border-slate-800">
              <span className="text-slate-400">{hovered.label}</span>
              <span className="text-sky-400 font-semibold">
                {mode === '$'
                  ? formatCurrency(hovered.equity)
                  : `${Number(hovered.cumR || 0).toFixed(2)}R`}
              </span>
              <span className="text-rose-400">DD: {formatCurrency(hovered.drawdown)}</span>
            </div>
          )}
        </div>
        <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setMode('$')}
            className={`px-2.5 py-1 text-xs font-mono rounded-md transition ${
              mode === '$'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            USD ($)
          </button>
          <button
            type="button"
            onClick={() => setMode('R')}
            className={`px-2.5 py-1 text-xs font-mono rounded-md transition ${
              mode === 'R'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            R-Multiple
          </button>
        </div>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${eqHeight + ddHeight + 16}`}
          className="w-full h-auto select-none"
        >
          <defs>
            <linearGradient id={eqGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--chart-line)' }} stopOpacity="0.32" />
              <stop offset="100%" style={{ stopColor: 'var(--chart-line)' }} stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id={ddGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--chart-dd)' }} stopOpacity="0.35" />
              <stop offset="100%" style={{ stopColor: 'var(--chart-dd)' }} stopOpacity="0.05" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
            const val = maxVal - t * range;
            const y = 16 + t * (eqHeight - 32);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--chart-axis)"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {mode === '$'
                    ? `$${Math.round(val).toLocaleString()}`
                    : `${val.toFixed(1)}R`}
                </text>
              </g>
            );
          })}

          <polygon points={eqArea} fill={`url(#${eqGradId})`} />
          <polyline fill="none" stroke="var(--chart-line)" strokeWidth="2.2" points={eqPoints} />

          <line
            x1={padLeft}
            y1={eqHeight + 6}
            x2={width - padRight}
            y2={eqHeight + 6}
            stroke="var(--chart-divider)"
          />

          <g transform={`translate(0, ${eqHeight + 6})`}>
            <text
              x={padLeft - 8}
              y={14}
              textAnchor="end"
              fill="var(--chart-axis)"
              fontSize="9"
              fontFamily="JetBrains Mono"
            >
              $0
            </text>
            <text
              x={padLeft - 8}
              y={ddHeight - 6}
              textAnchor="end"
              fill="var(--chart-dd)"
              fontSize="9"
              fontFamily="JetBrains Mono"
            >
              -${Math.round(ddRange)}
            </text>
            <polygon points={ddArea} fill={`url(#${ddGradId})`} />
            <polyline fill="none" stroke="var(--chart-dd)" strokeWidth="1.5" points={ddPoints} />
          </g>

          {hoverIdx !== null && equityCurve[hoverIdx] && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={10}
                x2={getX(hoverIdx)}
                y2={eqHeight + ddHeight + 6}
                stroke="var(--chart-line)"
                strokeOpacity="0.55"
                strokeDasharray="3 3"
              />
              <circle
                cx={getX(hoverIdx)}
                cy={getEqY(
                  mode === '$'
                    ? equityCurve[hoverIdx].equity
                    : equityCurve[hoverIdx].cumR
                )}
                r="4.5"
                fill="var(--chart-line)"
                stroke="var(--bg-canvas)"
                strokeWidth="2"
              />
            </g>
          )}

          {equityCurve.map((_, i) => {
            const sliceW = plotW / equityCurve.length;
            return (
              <rect
                key={i}
                x={getX(i) - sliceW / 2}
                y={0}
                width={sliceW}
                height={eqHeight + ddHeight + 16}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}
