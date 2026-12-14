import { Suspense, lazy } from 'react';
import { Skeleton } from './Feedback.jsx';

const LazyAreaChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryAreaChartImpl }))
);
const LazyBarChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryBarChartImpl }))
);
const LazyLineChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryLineChartImpl }))
);
const LazyPieChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryPieChartImpl }))
);
const LazyRadarChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryRadarChartImpl }))
);
const LazyForecastChart = lazy(() =>
  import('./ChartsImpl.jsx').then((m) => ({ default: m.LuxuryForecastChartImpl }))
);

function ChartFallback({ height = 260 }) {
  return <Skeleton className="w-full" style={{ height }} />;
}

export function LuxuryAreaChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height} />}>
      <LazyAreaChart {...props} />
    </Suspense>
  );
}

export function LuxuryBarChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height} />}>
      <LazyBarChart {...props} />
    </Suspense>
  );
}

export function LuxuryLineChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height} />}>
      <LazyLineChart {...props} />
    </Suspense>
  );
}

export function LuxuryPieChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height} />}>
      <LazyPieChart {...props} />
    </Suspense>
  );
}

export function LuxuryRadarChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height} />}>
      <LazyRadarChart {...props} />
    </Suspense>
  );
}

export function LuxuryForecastChart(props) {
  return (
    <Suspense fallback={<ChartFallback height={props.height || 340} />}>
      <LazyForecastChart {...props} />
    </Suspense>
  );
}
