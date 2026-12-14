import { Toaster as SonnerToaster } from 'sonner';
import { TOKEN_COLORS } from '../constants/tokens.js';

export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      toastOptions={{
        style: {
          background: TOKEN_COLORS.ivory,
          color: TOKEN_COLORS.ink,
          border: `1px solid ${TOKEN_COLORS.line}`,
          borderRadius: '10px',
          fontFamily: 'var(--font-sans)',
        },
      }}
    />
  );
}
