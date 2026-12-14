import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './Button.jsx';
import { Switch } from './FormControls.jsx';
import { governanceApi } from '../../features/governance/api/governanceApi.js';

const STORAGE_KEY = 'luxurystay_cookie_consent';

export function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [saving, setSaving] = useState(false);
  const [prefs, setPrefs] = useState({
    analytics: false,
    personalisation: false,
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const persistChoice = async ({ analytics, personalisation }) => {
    setSaving(true);
    let visitorKey = '';
    try {
      const prev = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      visitorKey = prev.visitorKey || '';
    } catch {
      visitorKey = '';
    }

    let returnedKey = visitorKey;
    try {
      const saved = await governanceApi.savePublicCookieConsent({
        essential: true,
        analytics: Boolean(analytics),
        personalisation: Boolean(personalisation),
        visitorKey,
        source: 'CookieBanner',
      });
      returnedKey = saved?.visitorKey || visitorKey;
    } catch {
      // ignore
    }

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          essential: true,
          analytics: Boolean(analytics),
          personalisation: Boolean(personalisation),
          visitorKey: returnedKey,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore
    } finally {
      setSaving(false);
      setVisible(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Cookie preferences"
      data-testid="cookie-banner"
      className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-3xl rounded-[var(--radius-card)] border border-line bg-ivory p-5 shadow-[var(--shadow-card)] sm:inset-x-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="font-serif text-lg font-semibold text-ink">Privacy &amp; Cookies</p>
          <p className="text-xs leading-relaxed text-slate">
            We use essential cookies to safeguard bookings and sign-in sessions, plus optional
            preferences for stay personalisation.{' '}
            <Link
              to="/privacy"
              className="font-medium text-ink underline decoration-gold underline-offset-4 hover:text-gold"
            >
              Read Privacy Notice
            </Link>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowCustomize((v) => !v)}
            data-testid="cookie-customize-btn"
          >
            {showCustomize ? 'Hide Options' : 'Customize'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={saving}
            onClick={() => persistChoice({ analytics: false, personalisation: false })}
            data-testid="cookie-essential-btn"
          >
            Essential Only
          </Button>
          <Button
            size="sm"
            loading={saving}
            onClick={() => persistChoice({ analytics: true, personalisation: true })}
            data-testid="cookie-accept-all-btn"
          >
            Accept All
          </Button>
        </div>
      </div>

      {showCustomize && (
        <div
          className="mt-4 space-y-3 border-t border-line pt-4"
          data-testid="cookie-customize-panel"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-ink">
                Essential Session &amp; Booking Cookies
              </p>
              <p className="text-[11px] text-muted">
                Required for reservation holds, security CSRF protection, and guest sign-in.
              </p>
            </div>
            <Switch checked disabled label="Always active" onChange={() => {}} />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-ink">Analytics &amp; Service Insights</p>
              <p className="text-[11px] text-muted">
                Helps us refine destination pages and booking availability speed.
              </p>
            </div>
            <Switch
              checked={prefs.analytics}
              onChange={(checked) => setPrefs((p) => ({ ...p, analytics: checked }))}
              aria-label="Analytics cookies"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-ink">Stay Personalisation</p>
              <p className="text-[11px] text-muted">
                Remembers preferred property destinations, suites, and currencies.
              </p>
            </div>
            <Switch
              checked={prefs.personalisation}
              onChange={(checked) => setPrefs((p) => ({ ...p, personalisation: checked }))}
              aria-label="Personalisation cookies"
            />
          </div>

          <div className="flex justify-end pt-1">
            <Button
              size="sm"
              loading={saving}
              onClick={() => persistChoice(prefs)}
              data-testid="cookie-save-prefs-btn"
            >
              Save Preferences
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
