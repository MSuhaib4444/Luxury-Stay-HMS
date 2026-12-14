import { Component } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../shared/components/Button.jsx';
import { Seo } from '../../shared/components/Seo.jsx';
import { BRAND_COPY } from '../../shared/constants/media.js';

function ErrorView({
  code,
  title,
  message,
  actionTo = '/',
  actionLabel = 'Return Home',
  secondaryTo = '/availability',
  secondaryLabel = 'Check Availability',
}) {
  return (
    <>
      <Seo title={title} description={message} />
      <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-16 text-center">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink">
          {BRAND_COPY.name}
        </p>
        <p className="tabular-nums font-serif text-6xl font-medium text-gold">{code}</p>
        <h1 className="mt-3 font-serif text-3xl font-medium text-ink sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-slate">{message}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to={actionTo}>
            <Button>{actionLabel}</Button>
          </Link>
          <Link to={secondaryTo}>
            <Button variant="secondary">{secondaryLabel}</Button>
          </Link>
        </div>
      </main>
    </>
  );
}

export function UnauthorizedPage() {
  return (
    <ErrorView
      code="401"
      title="Session Required"
      message="Please sign in to access this area of LuxuryStay Hospitality."
      actionTo="/login"
      actionLabel="Sign In"
      secondaryTo="/"
      secondaryLabel="Return Home"
    />
  );
}

export function ForbiddenPage() {
  return (
    <ErrorView
      code="403"
      title="Access Restricted"
      message="Your current role does not have permission to view this page or branch record."
      secondaryTo="/login"
      secondaryLabel="Switch Account"
    />
  );
}

export function NotFoundPage() {
  return (
    <ErrorView
      code="404"
      title="Page Not Found"
      message="The page you requested could not be found. Check the URL or head back to the home page."
    />
  );
}

export function ServerErrorPage({ onRetry }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-16 text-center">
      <p className="eyebrow mb-3">{BRAND_COPY.name}</p>
      <p className="tabular-nums font-serif text-6xl font-medium text-danger">500</p>
      <h1 className="mt-3 font-serif text-3xl font-medium text-ink">Unexpected Interruption</h1>
      <p className="mt-3 max-w-md text-sm text-slate">
        Something unexpected occurred on our end. Please refresh or return home.
      </p>
      <div className="mt-8 flex gap-3">
        {onRetry && <Button onClick={onRetry}>Try Again</Button>}
        <Link to="/">
          <Button variant="secondary">Return Home</Button>
        </Link>
      </div>
    </main>
  );
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] uncaught render error:', error, info?.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return <ServerErrorPage onRetry={() => this.setState({ hasError: false })} />;
    }
    return this.props.children;
  }
}
