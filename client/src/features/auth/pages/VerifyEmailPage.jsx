import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { Button, Input, toast } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';

const resendSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState(token ? 'verifying' : 'idle');
  const [errorMsg, setErrorMsg] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(resendSchema) });

  useEffect(() => {
    if (!token) return;
    let active = true;

    authApi
      .verifyEmail(token)
      .then(() => {
        if (active) setStatus('verified');
      })
      .catch((err) => {
        if (active) {
          setStatus('error');
          setErrorMsg(err.response?.data?.message || 'Verification link is invalid or expired.');
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const onResend = async (values) => {
    await authApi.resendVerification(values.email);
    toast.success('If an unverified account exists, a new confirmation email has been sent.');
  };

  return (
    <AuthSplitShell
      eyebrow="Email Confirmation"
      title="Verify Your Email"
      subtitle="Confirming your email secures your reservations and receipts."
      footer={
        <Link
          to="/login"
          className="font-medium text-ink underline decoration-gold underline-offset-4"
        >
          Return to Sign In
        </Link>
      }
    >
      {status === 'verifying' && (
        <div className="rounded-[var(--radius-card)] border border-line bg-white p-6 text-sm text-slate">
          Verifying your email link...
        </div>
      )}

      {status === 'verified' && (
        <div className="rounded-[var(--radius-card)] border border-success/35 bg-success/10 p-5 text-sm">
          <div className="mb-2 flex items-center gap-2 font-medium text-success">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
            <span>Email confirmed</span>
          </div>
          <p className="text-slate">Your account is ready. You may now sign in to your portal.</p>
          <Link
            to="/login"
            className="mt-4 inline-block font-medium text-ink underline decoration-gold underline-offset-4"
          >
            Sign In
          </Link>
        </div>
      )}

      {(status === 'idle' || status === 'error') && (
        <div className="space-y-5">
          {status === 'error' && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
            >
              {errorMsg}
            </div>
          )}
          <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm text-slate">
            <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
            <p>Need a fresh confirmation link? Enter your email address below.</p>
          </div>
          <form onSubmit={handleSubmit(onResend)} noValidate className="space-y-4">
            <Input
              label="Email Address"
              type="email"
              required
              error={errors.email?.message}
              {...register('email')}
            />
            <Button type="submit" variant="secondary" loading={isSubmitting} className="w-full">
              Resend Verification Email
            </Button>
          </form>
        </div>
      )}
    </AuthSplitShell>
  );
}
