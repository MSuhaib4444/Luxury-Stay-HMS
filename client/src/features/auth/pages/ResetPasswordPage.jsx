import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, PasswordInput, toast } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter.jsx';

const resetSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[0-9]/, 'Include a number')
      .regex(/[^A-Za-z0-9]/, 'Include a special character'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const isInvite = searchParams.get('invite') === '1';
  const [serverError, setServerError] = useState('');

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(resetSchema) });

  const passwordVal = watch('password');

  const onSubmit = async (values) => {
    setServerError('');
    if (!token) {
      setServerError('Reset token is missing from the link.');
      return;
    }

    try {
      await authApi.resetPassword({ token, password: values.password });
      toast.success('Your password has been updated.');
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(err.response?.data?.message || 'Unable to reset password.');
    }
  };

  return (
    <AuthSplitShell
      eyebrow={isInvite ? 'Guest Portal Invitation' : 'Account Recovery'}
      title={isInvite ? 'Activate Guest Portal' : 'Set New Password'}
      subtitle={
        isInvite
          ? 'Create a password to manage your upcoming LuxuryStay reservations online.'
          : 'Choose a strong password that you have not used previously.'
      }
      footer={
        <Link
          to="/login"
          className="font-medium text-ink underline decoration-gold underline-offset-4"
        >
          Back to Sign In
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {serverError}
          </div>
        )}
        <PasswordInput
          label="New Password"
          required
          error={errors.password?.message}
          {...register('password')}
        />
        <PasswordStrengthMeter password={passwordVal} />
        <PasswordInput
          label="Confirm New Password"
          required
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full">
          Update Password
        </Button>
      </form>
    </AuthSplitShell>
  );
}
