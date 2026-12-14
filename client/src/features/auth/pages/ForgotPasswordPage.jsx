import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2 } from 'lucide-react';
import { Button, Input } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';

const forgotSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export default function ForgotPasswordPage() {
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotSchema) });

  const onSubmit = async (values) => {
    await authApi.forgotPassword(values.email);
    setSubmitted(true);
  };

  return (
    <AuthSplitShell
      eyebrow="Account Recovery"
      title="Forgot Password"
      subtitle="We will send a secure reset link if your email matches an active account."
      footer={
        <Link
          to="/login"
          className="font-medium text-ink underline decoration-gold underline-offset-4"
        >
          Back to Sign In
        </Link>
      }
    >
      {submitted ? (
        <div className="rounded-[var(--radius-card)] border border-success/35 bg-success/10 p-5 text-sm">
          <div className="mb-2 flex items-center gap-2 font-medium text-success">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
            <span>Check your inbox</span>
          </div>
          <p className="text-slate">
            If an account matches that email address, a password reset link is on its way. The link
            remains valid for 30 minutes.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <Input
            label="Email Address"
            type="email"
            placeholder="you@example.com"
            required
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" loading={isSubmitting} className="w-full">
            Send Reset Link
          </Button>
        </form>
      )}
    </AuthSplitShell>
  );
}
