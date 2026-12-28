import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { formatCurrency } from '../utils/formatters';

export interface AccountingCandlePoint {
  dateKey: string;
  label: string;
  grossSales: number;
  expenses: number;
  loggedLosses: number;
  cancelledValue: number;
  netDay: number;
  open: number;
  high: number;
  low: number;
  close: number;
  orderCount: number;
}

interface AccountingStockChartProps {
  data: AccountingCandlePoint[];
  mode: 'cumulative' | 'daily';
  onModeChange: (mode: 'cumulative' | 'daily') => void;
  chartStyle: 'candlestick' | 'area';
  onChartStyleChange: (style: 'candlestick' | 'area') => void;
}

const CHART_HEIGHT = 380;
const PAD_LEFT = 16;
const PAD_RIGHT = 78;
const PAD_TOP = 18;
const PRICE_HEIGHT = 228;
const GAP_BETWEEN_PANES = 24;
const VOLUME_TOP = PAD_TOP + PRICE_HEIGHT + GAP_BETWEEN_PANES;
const VOLUME_HEIGHT = 76;

const formatCompactAxisValue = (val: number): string => {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}₱${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}₱${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}₱${Math.round(abs)}`;
};

const AccountingStockChart: React.FC<AccountingStockChartProps> = ({
  data,
  mode,
  onModeChange,
  chartStyle,
  onChartStyleChange
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(960);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = Math.floor(el.getBoundingClientRect().width);
      if (nextWidth > 200) {
        setContainerWidth(nextWidth);
      }
    };

    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const series = useMemo(() => {
    let runningBalance = 0;
    return data.map((point, index) => {
      const dayDeductions = point.expenses + point.loggedLosses;
      if (mode === 'cumulative') {
        const open = runningBalance;
        const close = runningBalance + point.netDay;
        const high = Math.max(open, close, runningBalance + point.grossSales);
        const low = Math.min(open, close, runningBalance - dayDeductions);
        runningBalance = close;
        return { ...point, open, high, low, close, index };
      }

      const close = point.netDay;
      return {
        ...point,
        open: 0,
        high: Math.max(0, point.grossSales, close),
        low: Math.min(0, -dayDeductions, close),
        close,
        index
      };
    });
  }, [data, mode]);

  // O(N) sliding window 5-period Simple Moving Average on Close
  const smaValues = useMemo(() => {
    const result = new Array<number>(series.length);
    let windowSum = 0;
    for (let i = 0; i < series.length; i++) {
      windowSum += series[i].close;
      if (i >= 5) {
        windowSum -= series[i - 5].close;
      }
      result[i] = windowSum / Math.min(5, i + 1);
    }
    return result;
  }, [series]);

  const plotWidth = Math.max(240, containerWidth - PAD_LEFT - PAD_RIGHT);

  // Single-pass Y-axis scales
  const { minPrice, maxPrice, priceTicks, maxVolume, volumeTicks } = useMemo(() => {
    if (series.length === 0) {
      return {
        minPrice: -1000,
        maxPrice: 1000,
        priceTicks: [-1000, -500, 0, 500, 1000],
        maxVolume: 1000,
        volumeTicks: [0, 500, 1000]
      };
    }

    let rawMin = 0;
    let rawMax = 0;
    let rawMaxVol = 100;

    for (const pt of series) {
      if (pt.low < rawMin) rawMin = pt.low;
      if (pt.high > rawMax) rawMax = pt.high;
      const vol = Math.max(pt.grossSales, pt.expenses + pt.loggedLosses);
      if (vol > rawMaxVol) rawMaxVol = vol;
    }

    if (Math.abs(rawMax - rawMin) < 10) {
      rawMin -= 500;
      rawMax += 500;
    }

    const span = rawMax - rawMin;
    const minP = rawMin - span * 0.08;
    const maxP = rawMax + span * 0.08;
    const pTicks = Array.from({ length: 5 }, (_, i) => minP + ((maxP - minP) * i) / 4);
    const maxV = rawMaxVol * 1.15;

    return {
      minPrice: minP,
      maxPrice: maxP,
      priceTicks: pTicks,
      maxVolume: maxV,
      volumeTicks: [0, maxV / 2, maxV]
    };
  }, [series]);

  const count = Math.max(1, series.length);
  const stepX = plotWidth / count;
  const priceRange = Math.max(1e-6, maxPrice - minPrice);
  const safeMaxVolume = Math.max(1e-6, maxVolume);

  const xForIndex = useCallback((i: number) => PAD_LEFT + stepX * i + stepX / 2, [stepX]);
  const yForPrice = useCallback(
    (val: number) => PAD_TOP + PRICE_HEIGHT - ((val - minPrice) / priceRange) * PRICE_HEIGHT,
    [minPrice, priceRange]
  );
  const yForVolume = useCallback(
    (val: number) => VOLUME_TOP + VOLUME_HEIGHT - (Math.max(0, val) / safeMaxVolume) * VOLUME_HEIGHT,
    [safeMaxVolume]
  );

  // Precompute SVG geometry independent of hover state
  const geometry = useMemo(() => {
    if (series.length === 0) {
      return {
        candleGeometries: [],
        volumeGeometries: [],
        xLabels: [],
        closeLinePath: '',
        areaFillPath: '',
        smaLinePath: '',
        zeroY: yForPrice(0),
        showZeroLine: false
      };
    }

    const candleWidth = Math.max(5, Math.min(20, stepX * 0.54));
    const barW = Math.max(3, Math.min(12, stepX * 0.34));
    const xLabelStride = Math.max(1, Math.ceil(series.length / Math.max(4, Math.floor(plotWidth / 82))));
    const zeroY = yForPrice(0);
    const showZeroLine = zeroY >= PAD_TOP && zeroY <= PAD_TOP + PRICE_HEIGHT;

    const closeCmds: string[] = [];
    const smaCmds: string[] = [];
    const candleGeometries = [];
    const volumeGeometries = [];
    const xLabels = [];

    for (let i = 0; i < series.length; i++) {
      const d = series[i];
      const cx = xForIndex(i);
      const openY = yForPrice(d.open);
      const closeY = yForPrice(d.close);
      const highY = yForPrice(d.high);
      const lowY = yForPrice(d.low);
      const color = d.close >= d.open ? '#16a34a' : '#dc2626';

      candleGeometries.push({
        dateKey: d.dateKey,
        cx,
        slotX: PAD_LEFT + stepX * i,
        bodyX: cx - candleWidth / 2,
        candleWidth,
        highY,
        lowY,
        bodyTop: Math.min(openY, closeY),
        bodyHeight: Math.max(2.5, Math.abs(closeY - openY)),
        color
      });

      const salesY = yForVolume(d.grossSales);
      const salesH = Math.max(d.grossSales > 0 ? 2 : 0, VOLUME_TOP + VOLUME_HEIGHT - salesY);
      const deductionTotal = d.expenses + d.loggedLosses;
      const dedY = yForVolume(deductionTotal);
      const dedH = Math.max(deductionTotal > 0 ? 2 : 0, VOLUME_TOP + VOLUME_HEIGHT - dedY);

      volumeGeometries.push({
        dateKey: d.dateKey,
        salesX: cx - barW - 0.5,
        salesY,
        salesH,
        dedX: cx + 0.5,
        dedY,
        dedH,
        barW
      });

      const prefix = i === 0 ? 'M' : 'L';
      closeCmds.push(`${prefix} ${cx.toFixed(1)} ${closeY.toFixed(1)}`);
      smaCmds.push(`${prefix} ${cx.toFixed(1)} ${yForPrice(smaValues[i]).toFixed(1)}`);

      if (i % xLabelStride === 0 || i === series.length - 1) {
        xLabels.push({ dateKey: d.dateKey, x: cx, label: d.label });
      }
    }

    const closeLinePath = closeCmds.join(' ');
    const baseLineY = Math.min(PAD_TOP + PRICE_HEIGHT, Math.max(PAD_TOP, zeroY));
    const firstX = xForIndex(0).toFixed(1);
    const lastX = xForIndex(series.length - 1).toFixed(1);
    const areaFillPath = `${closeLinePath} L ${lastX} ${baseLineY.toFixed(1)} L ${firstX} ${baseLineY.toFixed(1)} Z`;

    return {
      candleGeometries,
      volumeGeometries,
      xLabels,
      closeLinePath,
      areaFillPath,
      smaLinePath: smaCmds.join(' '),
      zeroY,
      showZeroLine
    };
  }, [series, smaValues, stepX, plotWidth, xForIndex, yForPrice, yForVolume]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (series.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left - PAD_LEFT;
    if (relX < 0 || relX > plotWidth) {
      setHoveredIndex(null);
      return;
    }
    setHoveredIndex(Math.min(series.length - 1, Math.max(0, Math.floor(relX / stepX))));
  };

  const hoveredPoint = hoveredIndex !== null ? series[hoveredIndex] ?? null : null;
  const activePoint = hoveredPoint ?? series[series.length - 1] ?? null;
  const firstOpen = series.length > 0 ? series[0].open : 0;
  const lastClose = series.length > 0 ? series[series.length - 1].close : 0;
  const isOverallPositive = lastClose - firstOpen >= 0;

  const activeX = hoveredIndex !== null ? xForIndex(hoveredIndex) : null;
  const activeY = hoveredPoint ? yForPrice(hoveredPoint.close) : null;
  const lastPriceY = series.length > 0 ? yForPrice(lastClose) : PAD_TOP + PRICE_HEIGHT / 2;

  const tooltipLeft =
    activeX !== null
      ? activeX > containerWidth * 0.58
        ? Math.max(8, activeX - 236)
        : Math.min(containerWidth - 236, activeX + 14)
      : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">
              Accounting Balance Stock Chart
            </h2>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-medium text-slate-500">
              {mode === 'cumulative' ? 'Cumulative Equity & Intraday Range' : 'Daily Net Balance vs Break-Even'}
            </span>
          </div>

          {activePoint && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
              <span className="font-sans font-semibold text-slate-700">
                {activePoint.label}
              </span>
              <span className="text-slate-500">
                O <strong className="text-slate-800">{formatCurrency(activePoint.open)}</strong>
              </span>
              <span className="text-slate-500">
                H <strong className="text-emerald-700">{formatCurrency(activePoint.high)}</strong>
              </span>
              <span className="text-slate-500">
                L <strong className="text-red-600">{formatCurrency(activePoint.low)}</strong>
              </span>
              <span className="text-slate-500">
                C{' '}
                <strong className={activePoint.netDay >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                  {formatCurrency(activePoint.close)}
                </strong>
              </span>
              <span
                className={`font-semibold ${
                  activePoint.netDay >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {activePoint.netDay >= 0 ? '+' : ''}
                {formatCurrency(activePoint.netDay)} net
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => onChartStyleChange('candlestick')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                chartStyle === 'candlestick'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Candlestick
            </button>
            <button
              type="button"
              onClick={() => onChartStyleChange('area')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                chartStyle === 'area'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Area Trend
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => onModeChange('cumulative')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                mode === 'cumulative'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cumulative
            </button>
            <button
              type="button"
              onClick={() => onModeChange('daily')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                mode === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily Net
            </button>
          </div>
        </div>
      </div>

      {/* Legend Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-[11px] font-medium text-slate-500">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" aria-hidden="true" />
            <span>Surplus / Balanced Candle</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" aria-hidden="true" />
            <span>Loss / Deficit Candle</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-amber-500 inline-block" aria-hidden="true" />
            <span>5-Day Moving Average</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/35 border border-emerald-600/40 inline-block" aria-hidden="true" />
            <span>Sales Volume</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500/70 inline-block" aria-hidden="true" />
            <span>Expenses &amp; Losses</span>
          </span>
        </div>
      </div>

      {/* Chart Canvas */}
      <div ref={containerRef} className="relative w-full select-none">
        {series.length > 0 ? (
          <>
            <svg
              width={containerWidth}
              height={CHART_HEIGHT}
              onMouseMove={handlePointerMove}
              onMouseLeave={() => setHoveredIndex(null)}
              className="block overflow-visible cursor-crosshair"
              role="img"
              aria-label="Accounting Stock Chart showing sales balance, expenses, and tracked losses"
            >
              <defs>
                <linearGradient id="stockBalanceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={isOverallPositive ? '#16a34a' : '#dc2626'}
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="100%"
                    stopColor={isOverallPositive ? '#16a34a' : '#dc2626'}
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>

              {/* Price Grid Lines & Right Axis Labels */}
              {priceTicks.map((tick, idx) => {
                const y = yForPrice(tick);
                return (
                  <g key={`p-tick-${idx}`}>
                    <line
                      x1={PAD_LEFT}
                      x2={PAD_LEFT + plotWidth}
                      y1={y}
                      y2={y}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                    <text
                      x={PAD_LEFT + plotWidth + 8}
                      y={y + 3.5}
                      fontSize={10}
                      className="fill-slate-400 font-mono tabular-nums"
                    >
                      {formatCompactAxisValue(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Break-Even Zero Reference Line */}
              {geometry.showZeroLine && (
                <line
                  x1={PAD_LEFT}
                  x2={PAD_LEFT + plotWidth}
                  y1={geometry.zeroY}
                  y2={geometry.zeroY}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
              )}

              {/* Area Style */}
              {chartStyle === 'area' && (
                <>
                  <path d={geometry.areaFillPath} fill="url(#stockBalanceAreaGrad)" />
                  <path
                    d={geometry.closeLinePath}
                    fill="none"
                    stroke={isOverallPositive ? '#16a34a' : '#dc2626'}
                    strokeWidth={2.25}
                  />
                </>
              )}

              {/* Candlestick Style */}
              {chartStyle === 'candlestick' &&
                geometry.candleGeometries.map((c, i) => {
                  const isHovered = hoveredIndex === i;
                  return (
                    <g key={`candle-${c.dateKey}`}>
                      {isHovered && (
                        <rect
                          x={c.slotX}
                          y={PAD_TOP}
                          width={stepX}
                          height={PRICE_HEIGHT + GAP_BETWEEN_PANES + VOLUME_HEIGHT}
                          fill="#f8fafc"
                        />
                      )}
                      <line
                        x1={c.cx}
                        x2={c.cx}
                        y1={c.highY}
                        y2={c.lowY}
                        stroke={c.color}
                        strokeWidth={isHovered ? 2 : 1.5}
                      />
                      <rect
                        x={c.bodyX}
                        y={c.bodyTop}
                        width={c.candleWidth}
                        height={c.bodyHeight}
                        rx={1.5}
                        fill={c.color}
                        fillOpacity={isHovered ? 1 : 0.88}
                      />
                    </g>
                  );
                })}

              {/* 5-Period Moving Average Line */}
              <path
                d={geometry.smaLinePath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />

              {/* Latest Balance Marker on Right Axis */}
              <g
                transform={`translate(${PAD_LEFT + plotWidth + 2}, ${Math.min(
                  PAD_TOP + PRICE_HEIGHT - 10,
                  Math.max(PAD_TOP + 10, lastPriceY)
                )})`}
              >
                <rect
                  x={0}
                  y={-9}
                  width={PAD_RIGHT - 6}
                  height={18}
                  rx={4}
                  fill={isOverallPositive ? '#16a34a' : '#dc2626'}
                />
                <text
                  x={(PAD_RIGHT - 6) / 2}
                  y={3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  className="fill-white font-mono tabular-nums"
                >
                  {formatCompactAxisValue(lastClose)}
                </text>
              </g>

              {/* Volume / Expense & Loss Sub-Chart Divider */}
              <line
                x1={PAD_LEFT}
                x2={PAD_LEFT + plotWidth}
                y1={VOLUME_TOP - 10}
                y2={VOLUME_TOP - 10}
                stroke="#e2e8f0"
                strokeWidth={1}
              />

              {/* Volume Sub-Chart Grid */}
              {volumeTicks.map((tick, idx) => {
                const y = yForVolume(tick);
                return (
                  <g key={`v-tick-${idx}`}>
                    <line
                      x1={PAD_LEFT}
                      x2={PAD_LEFT + plotWidth}
                      y1={y}
                      y2={y}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                    {idx > 0 && (
                      <text
                        x={PAD_LEFT + plotWidth + 8}
                        y={y + 3}
                        fontSize={9}
                        className="fill-slate-400 font-mono tabular-nums"
                      >
                        {formatCompactAxisValue(tick)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Volume Sub-Chart Bars (Sales vs Expenses & Losses) */}
              {geometry.volumeGeometries.map(v => (
                <g key={`vol-${v.dateKey}`}>
                  {v.salesH > 0 && (
                    <rect
                      x={v.salesX}
                      y={v.salesY}
                      width={v.barW}
                      height={v.salesH}
                      rx={1}
                      fill="#10b981"
                      fillOpacity={0.38}
                    />
                  )}
                  {v.dedH > 0 && (
                    <rect
                      x={v.dedX}
                      y={v.dedY}
                      width={v.barW}
                      height={v.dedH}
                      rx={1}
                      fill="#ef4444"
                      fillOpacity={0.72}
                    />
                  )}
                </g>
              ))}

              {/* X-Axis Labels */}
              {geometry.xLabels.map(lbl => (
                <text
                  key={`xlabel-${lbl.dateKey}`}
                  x={lbl.x}
                  y={CHART_HEIGHT - 8}
                  textAnchor="middle"
                  fontSize={10}
                  className="fill-slate-400 tabular-nums"
                >
                  {lbl.label}
                </text>
              ))}

              {/* Hover Crosshair */}
              {activeX !== null && activeY !== null && hoveredPoint && (
                <g pointerEvents="none">
                  <line
                    x1={activeX}
                    x2={activeX}
                    y1={PAD_TOP}
                    y2={VOLUME_TOP + VOLUME_HEIGHT}
                    stroke="#64748b"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <line
                    x1={PAD_LEFT}
                    x2={PAD_LEFT + plotWidth}
                    y1={activeY}
                    y2={activeY}
                    stroke="#64748b"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <circle
                    cx={activeX}
                    cy={activeY}
                    r={4}
                    fill={hoveredPoint.netDay >= 0 ? '#16a34a' : '#dc2626'}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                </g>
              )}
            </svg>

            {/* Floating Interactive Tooltip */}
            {hoveredPoint && (
              <div
                style={{ left: tooltipLeft, top: 12 }}
                className="pointer-events-none absolute z-20 w-56 rounded-xl border border-slate-200 bg-white/95 backdrop-blur-sm p-3 shadow-lg text-xs"
              >
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
                  <span className="font-bold text-slate-900">{hoveredPoint.label}</span>
                  <span
                    className={`font-semibold ${
                      hoveredPoint.netDay >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {hoveredPoint.netDay >= 0 ? 'Surplus' : 'Deficit'}
                  </span>
                </div>
                <div className="space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Gross Sales</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(hoveredPoint.grossSales)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Expenses</span>
                    <span className="font-semibold text-amber-700">
                      -{formatCurrency(hoveredPoint.expenses)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Tracked Losses</span>
                    <span className="font-semibold text-red-600">
                      -{formatCurrency(hoveredPoint.loggedLosses)}
                    </span>
                  </div>
                  {hoveredPoint.cancelledValue > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Cancelled (Memo)</span>
                      <span className="font-medium text-slate-500">
                        {formatCurrency(hoveredPoint.cancelledValue)}
                      </span>
                    </div>
                  )}
                  <div className="pt-1.5 mt-1.5 border-t border-slate-100 flex justify-between font-bold">
                    <span className="text-slate-700">Day Net</span>
                    <span className={hoveredPoint.netDay >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                      {hoveredPoint.netDay >= 0 ? '+' : ''}
                      {formatCurrency(hoveredPoint.netDay)}
                    </span>
                  </div>
                  {mode === 'cumulative' && (
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">Running Balance</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {formatCurrency(hoveredPoint.close)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[11px] text-slate-400 pt-0.5">
                    <span>Orders / Outflow</span>
                    <span>
                      {hoveredPoint.orderCount} ·{' '}
                      {formatCurrency(hoveredPoint.expenses + hoveredPoint.loggedLosses)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="h-72 flex items-center justify-center text-sm text-slate-400">
            No accounting activity recorded in this window yet.
          </div>
        )}
      </div>
    </div>
  );
};

export default AccountingStockChart;
