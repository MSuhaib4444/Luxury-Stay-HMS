import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TOKEN_COLORS } from '../constants/tokens.js';

const CHART_SERIES = [
  TOKEN_COLORS.gold,
  TOKEN_COLORS.navy,
  TOKEN_COLORS.success,
  TOKEN_COLORS.info,
  TOKEN_COLORS.warning,
];

const tooltipStyle = {
  backgroundColor: TOKEN_COLORS.ivory,
  borderColor: TOKEN_COLORS.line,
  borderRadius: '10px',
  color: TOKEN_COLORS.ink,
  fontSize: '13px',
};

function shouldAnimateCharts() {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function LuxuryAreaChartImpl({ data = [], xKey, series = [], height = 260 }) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={TOKEN_COLORS.line} vertical={false} />
          <XAxis dataKey={xKey} stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} />
          <YAxis stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          {series.map((s, idx) => {
            const color = s.color || CHART_SERIES[idx % CHART_SERIES.length];
            return (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label || s.key}
                stroke={color}
                fill={color}
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={animate}
              />
            );
          })}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LuxuryBarChartImpl({ data = [], xKey, series = [], height = 260 }) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={TOKEN_COLORS.line} vertical={false} />
          <XAxis dataKey={xKey} stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} />
          <YAxis stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          {series.map((s, idx) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label || s.key}
              fill={s.color || CHART_SERIES[idx % CHART_SERIES.length]}
              radius={[6, 6, 0, 0]}
              isAnimationActive={animate}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LuxuryLineChartImpl({ data = [], xKey, series = [], height = 260 }) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={TOKEN_COLORS.line} vertical={false} />
          <XAxis dataKey={xKey} stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} />
          <YAxis stroke={TOKEN_COLORS.muted} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          {series.map((s, idx) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label || s.key}
              stroke={s.color || CHART_SERIES[idx % CHART_SERIES.length]}
              strokeWidth={2}
              dot={{ r: 3 }}
              isAnimationActive={animate}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LuxuryPieChartImpl({
  data = [],
  nameKey = 'name',
  valueKey = 'value',
  height = 260,
}) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <PieChart>
          <Tooltip contentStyle={tooltipStyle} />
          <Pie
            data={data}
            dataKey={valueKey}
            nameKey={nameKey}
            innerRadius={56}
            outerRadius={88}
            paddingAngle={2}
            isAnimationActive={animate}
          >
            {data.map((entry, idx) => (
              <Cell
                key={entry[nameKey] || idx}
                fill={entry.color || CHART_SERIES[idx % CHART_SERIES.length]}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LuxuryRadarChartImpl({
  data = [],
  angleKey = 'category',
  valueKey = 'avgScore',
  label = 'Average Score',
  domain = [0, 5],
  height = 280,
}) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <RadarChart
          data={data}
          outerRadius="60%"
          margin={{ top: 16, right: 42, bottom: 16, left: 42 }}
        >
          <PolarGrid stroke={TOKEN_COLORS.line} />
          <PolarAngleAxis dataKey={angleKey} stroke={TOKEN_COLORS.slate} fontSize={11} />
          <PolarRadiusAxis domain={domain} tick={{ fill: TOKEN_COLORS.muted, fontSize: 10 }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Radar
            name={label}
            dataKey={valueKey}
            stroke={TOKEN_COLORS.gold}
            fill={TOKEN_COLORS.gold}
            fillOpacity={0.28}
            strokeWidth={2}
            isAnimationActive={animate}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LuxuryForecastChartImpl({ data = [], height = 340 }) {
  const animate = shouldAnimateCharts();
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 14, right: 20, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={TOKEN_COLORS.line} vertical={false} />
          <XAxis
            dataKey="date"
            stroke={TOKEN_COLORS.muted}
            fontSize={11}
            tickLine={false}
            minTickGap={22}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            stroke={TOKEN_COLORS.muted}
            fontSize={12}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(val, name) => {
              if (name === '_bandBase') return [null, null];
              if (name === '_bandSpan') return [`${val} pp`, 'Confidence Band Width'];
              return [`${val}%`, name];
            }}
          />
          <Area
            type="monotone"
            dataKey="bandBase"
            name="_bandBase"
            stackId="ci"
            stroke="none"
            fill="transparent"
            isAnimationActive={false}
            legendType="none"
          />
          <Area
            type="monotone"
            dataKey="bandSpan"
            name="80% Confidence Band"
            stackId="ci"
            stroke="none"
            fill={TOKEN_COLORS.goldLight}
            fillOpacity={0.28}
            isAnimationActive={animate}
          />
          <Line
            type="monotone"
            dataKey="historicalOccupancy"
            name="Historical Occupancy"
            stroke={TOKEN_COLORS.navy}
            strokeWidth={2.2}
            dot={false}
            connectNulls={false}
            isAnimationActive={animate}
          />
          <Line
            type="monotone"
            dataKey="predictedOccupancy"
            name="Forecasted Occupancy"
            stroke={TOKEN_COLORS.gold}
            strokeWidth={2.4}
            dot={false}
            connectNulls={false}
            isAnimationActive={animate}
          />
          <Line
            type="monotone"
            dataKey="otbOccupancy"
            name="On-The-Books (Locked)"
            stroke={TOKEN_COLORS.info}
            strokeWidth={1.6}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={animate}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
