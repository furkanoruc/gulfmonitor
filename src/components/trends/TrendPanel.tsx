import { useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { TREND_RANGES } from "../../config";
import type { TrendPoint, TrendRange } from "../../types";

interface TrendPanelProps {
  data: TrendPoint[];
  range: TrendRange;
  loading: boolean;
  awaitingExternalData: boolean;
  sourceLabel: string;
  onRangeChange: (range: TrendRange) => void;
}

interface Point {
  x: number;
  lngY: number;
  crudeY: number;
}

function pctChange(current: number, baseline: number): number {
  if (baseline === 0) {
    return 0;
  }
  return ((current - baseline) / baseline) * 100;
}

function linePath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) {
    return "";
  }

  const [head, ...tail] = points;
  return `M ${head.x.toFixed(2)} ${head.y.toFixed(2)} ${tail
    .map((point) => `L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ")}`;
}

function computeSeries(data: TrendPoint[], width: number, height: number): Point[] {
  if (!data.length) {
    return [];
  }

  const allValues = data.flatMap((point) => [point.lngCount, point.crudeCount]);
  const min = Math.min(...allValues) * 0.9;
  const max = Math.max(...allValues) * 1.08;
  const xScale = width / Math.max(1, data.length - 1);

  const y = (value: number): number => {
    const normalized = (value - min) / Math.max(1, max - min);
    return height - normalized * height;
  };

  return data.map((point, index) => ({
    x: index * xScale,
    lngY: y(point.lngCount),
    crudeY: y(point.crudeCount)
  }));
}

function hoverIndexFromMouseEvent(
  event: ReactMouseEvent<SVGSVGElement>,
  dataLength: number,
  chartWidth: number,
  padding: number
): number | null {
  if (!dataLength) {
    return null;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width <= 0) {
    return null;
  }

  // Convert viewport pixels to the SVG viewBox coordinate system.
  const viewBoxX = ((event.clientX - rect.left) / rect.width) * chartWidth;
  const drawableWidth = chartWidth - padding * 2;
  const xInPlot = Math.max(0, Math.min(drawableWidth, viewBoxX - padding));
  const ratio = xInPlot / Math.max(1, drawableWidth);
  const index = Math.round(ratio * (dataLength - 1));
  return Number.isFinite(index) ? index : null;
}

export function TrendPanel({
  data,
  range,
  loading,
  awaitingExternalData,
  sourceLabel,
  onRangeChange
}: TrendPanelProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const chartWidth = 960;
  const chartHeight = 280;
  const padding = 30;

  const points = useMemo(
    () => computeSeries(data, chartWidth - padding * 2, chartHeight - padding * 2),
    [chartHeight, chartWidth, data, padding]
  );

  const latest = data[data.length - 1];
  const baselineOffset = range === "24H" ? 6 : 7;
  const baselineLabel = range === "24H" ? "vs prior 6h" : "vs prior 7d";
  const weekBack = data[Math.max(0, data.length - (baselineOffset + 1))] ?? latest;
  const hovered = hoverIndex == null ? latest : data[hoverIndex] ?? latest;
  const hoveredWeekBack =
    hoverIndex == null
      ? weekBack
      : data[Math.max(0, hoverIndex - baselineOffset)] ?? data[hoverIndex] ?? latest;

  const lngDelta = hovered ? pctChange(hovered.lngCount, hoveredWeekBack.lngCount) : 0;
  const crudeDelta = hovered
    ? pctChange(hovered.crudeCount, hoveredWeekBack.crudeCount)
    : 0;

  return (
    <div className="trend-layout">
      <div className="trend-toolbar">
        <div className="button-strip">
          {TREND_RANGES.map((timeframe) => (
            <button
              type="button"
              key={timeframe}
              className={timeframe === range ? "active" : ""}
              onClick={() => onRangeChange(timeframe)}
            >
              {timeframe}
            </button>
          ))}
        </div>

        <div className="trend-kpis">
          <span>
            LNG {hovered?.lngCount ?? "-"} ({lngDelta >= 0 ? "+" : ""}
            {lngDelta.toFixed(1)}% {baselineLabel})
          </span>
          <span>
            CRUDE {hovered?.crudeCount ?? "-"} ({crudeDelta >= 0 ? "+" : ""}
            {crudeDelta.toFixed(1)}% {baselineLabel})
          </span>
        </div>
      </div>

      <div className="trend-chart-wrap">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          onMouseMove={(event) => {
            setHoverIndex(
              hoverIndexFromMouseEvent(event, data.length, chartWidth, padding)
            );
          }}
          onMouseLeave={() => setHoverIndex(null)}
          role="img"
          aria-label={
            range === "24H"
              ? "Hourly LNG and crude count for the last 24 hours"
              : "Daily LNG and crude count"
          }
        >
          <rect x="0" y="0" width={chartWidth} height={chartHeight} fill="#090d12" />

          {[0.2, 0.4, 0.6, 0.8].map((tick) => {
            const y = padding + (chartHeight - padding * 2) * tick;
            return (
              <line
                key={tick}
                x1={padding}
                y1={y}
                x2={chartWidth - padding}
                y2={y}
                stroke="#1a222b"
                strokeDasharray="4 4"
              />
            );
          })}

          <path
            d={linePath(
              points.map((point) => ({
                x: point.x + padding,
                y: point.lngY + padding
              }))
            )}
            fill="none"
            stroke="#00d8f5"
            strokeWidth="2.3"
          />

          {points.map((point, index) => (
            <circle
              key={`lng-dot-${index}`}
              className="trend-dot lng"
              cx={point.x + padding}
              cy={point.lngY + padding}
              r="2.6"
            />
          ))}

          <path
            d={linePath(
              points.map((point) => ({
                x: point.x + padding,
                y: point.crudeY + padding
              }))
            )}
            fill="none"
            stroke="#ff9f1a"
            strokeWidth="2.3"
          />

          {points.map((point, index) => (
            <circle
              key={`crude-dot-${index}`}
              className="trend-dot crude"
              cx={point.x + padding}
              cy={point.crudeY + padding}
              r="2.6"
            />
          ))}

          {hoverIndex != null && points[hoverIndex] ? (
            <>
              <line
                x1={points[hoverIndex].x + padding}
                y1={padding}
                x2={points[hoverIndex].x + padding}
                y2={chartHeight - padding}
                stroke="#385267"
                strokeWidth="1"
              />
              <circle
                cx={points[hoverIndex].x + padding}
                cy={points[hoverIndex].lngY + padding}
                r="4"
                fill="#00d8f5"
              />
              <circle
                cx={points[hoverIndex].x + padding}
                cy={points[hoverIndex].crudeY + padding}
                r="4"
                fill="#ff9f1a"
              />
            </>
          ) : null}
        </svg>
      </div>

      <div className="trend-meta">
        <span>{loading ? "Recalculating trend series..." : "Series up to date"}</span>
        <span>{hovered?.day ?? latest?.day ?? "-"} UTC snapshot</span>
        <span>{sourceLabel}</span>
        {awaitingExternalData ? (
          <span className="pending-data">External trend feed pending (mock mode active)</span>
        ) : (
          <span>External feed active</span>
        )}
      </div>
    </div>
  );
}
