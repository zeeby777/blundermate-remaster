import { useId } from "react";
import type { DailyLeaderboardData } from "../types/puzzle";

interface DistributionCurveProps {
  data: DailyLeaderboardData;
  direction: "time" | "score";
  height?: number;
}

export function DistributionCurve({
  data,
  direction,
  height = 96,
}: DistributionCurveProps) {
  const clipId = useId();
  if (data.curve.length < 2) return null;

  const width = 360;
  const padX = 8;
  const padTop = 16;
  const padBottom = 18;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const toSvgX = (val: number) => {
    const ratio = (val - data.minX) / Math.max(1e-6, data.maxX - data.minX);
    return padX + Math.max(0, Math.min(1, ratio)) * plotW;
  };

  const toSvgY = (density: number) =>
    baselineY - Math.max(0, Math.min(1, density)) * plotH;

  const pts = data.curve.map((b) => ({
    x: toSvgX(b.x),
    y: toSvgY(b.density),
  }));

  let linePath = "";
  linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i].x + pts[i + 1].x) / 2).toFixed(1);
    const my = ((pts[i].y + pts[i + 1].y) / 2).toFixed(1);
    linePath += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}, ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  linePath += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  const areaPath = `${linePath} L ${(padX + plotW).toFixed(1)} ${baselineY.toFixed(
    1
  )} L ${padX.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  const playerSvgX = data.playerX !== null ? toSvgX(data.playerX) : null;

  let playerSvgY = baselineY;
  if (data.playerX !== null) {
    const ratio =
      (data.playerX - data.minX) / Math.max(1e-6, data.maxX - data.minX);
    const idxFloat = Math.max(
      0,
      Math.min(data.curve.length - 1, ratio * (data.curve.length - 1))
    );
    const lo = Math.floor(idxFloat);
    const hi = Math.min(data.curve.length - 1, lo + 1);
    const t = idxFloat - lo;
    const interp =
      data.curve[lo].density * (1 - t) + data.curve[hi].density * t;
    playerSvgY = toSvgY(interp);
  }

  const beatenClipRect =
    playerSvgX !== null
      ? direction === "time"
        ? { x: playerSvgX, w: padX + plotW - playerSvgX }
        : { x: padX, w: playerSvgX - padX }
      : null;

  const pctVerb = direction === "time" ? "Faster than" : "Better than";

  return (
    <div className="space-y-1.5">
      {data.betterThanPct !== null && (
        <div className="flex items-baseline justify-between text-xs">
          {!data.isEstimated && data.rank !== null ? (
            <span className="tabular-nums text-[#ECE8DF] font-semibold">
              #{data.rank.toLocaleString()}{" "}
              <span className="text-[#787268] font-normal">
                / {data.totalPlayers.toLocaleString()}
              </span>
            </span>
          ) : (
            <span className="text-[11px] text-[#787268]">Estimated field</span>
          )}
          <span className="tabular-nums text-[#82B88C] font-semibold">
            {pctVerb} {data.isEstimated ? `~${data.betterThanPct}%` : `${data.betterThanPct}%`}
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Player distribution curve"
      >
        {beatenClipRect && (
          <defs>
            <clipPath id={clipId}>
              <rect
                x={beatenClipRect.x}
                y={0}
                width={Math.max(0, beatenClipRect.w)}
                height={height}
              />
            </clipPath>
          </defs>
        )}

        <path d={areaPath} fill="#2A2723" />

        {beatenClipRect && (
          <path
            d={areaPath}
            fill="rgba(109, 145, 78, 0.45)"
            clipPath={`url(#${clipId})`}
          />
        )}

        <path d={linePath} fill="none" stroke="#787268" strokeWidth="1.5" />
        {beatenClipRect && (
          <path
            d={linePath}
            fill="none"
            stroke="#82B88C"
            strokeWidth="1.75"
            clipPath={`url(#${clipId})`}
          />
        )}

        <line
          x1={padX}
          y1={padTop}
          x2={padX}
          y2={baselineY}
          stroke="#302D28"
          strokeWidth="1"
        />
        <text
          x={padX + 4}
          y={padTop - 4}
          textAnchor="start"
          fill="#787268"
          fontSize="9"
          fontFamily="inherit"
        >
          Players
        </text>
        <line
          x1={padX}
          y1={baselineY}
          x2={padX + plotW}
          y2={baselineY}
          stroke="#302D28"
          strokeWidth="1"
        />

        {playerSvgX !== null && (
          <g>
            <line
              x1={playerSvgX}
              y1={padTop - 4}
              x2={playerSvgX}
              y2={baselineY}
              stroke="#ECE8DF"
              strokeWidth="1.5"
              strokeDasharray="2 2"
            />
            <circle
              cx={playerSvgX}
              cy={playerSvgY}
              r="4"
              fill="#6D914E"
              stroke="#ECE8DF"
              strokeWidth="1.5"
            />
          </g>
        )}

        {data.axisLabels.map((tick) => {
          const x = toSvgX(tick.x);
          const anchor =
            tick.x === data.minX
              ? "start"
              : tick.x >= data.maxX - 3
              ? "end"
              : "middle";
          return (
            <text
              key={tick.label}
              x={x}
              y={height - 3}
              textAnchor={anchor}
              fill="#787268"
              fontSize="9.5"
              fontFamily="inherit"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tick.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
