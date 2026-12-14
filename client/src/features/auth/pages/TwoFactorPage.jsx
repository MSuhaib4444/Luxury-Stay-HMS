import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Input, Stepper, toast } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { getRoleHome } from '../../../app/router/roleConfig.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';

const otpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit security code'),
});

export default function TwoFactorPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const challengeToken = location.state?.challengeToken || '';
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(otpSchema) });

  const onSubmit = async (values) => {
    setServerError('');
    if (!challengeToken) {
      setServerError('Sign-in session expired. Please sign in again.');
      return;
    }

    try {
      const data = await authApi.verifyOtp({ challengeToken, otp: values.otp });
      setSession({
        user: data.user,
        accessToken: data.accessToken,
        mustChangePassword: data.mustChangePassword,
      });

      if (data.mustChangePassword) {
        navigate('/change-password', { replace: true });
        return;
      }

      const target = location.state?.from?.pathname || getRoleHome(data.user?.role?.name);
      toast.success('Two-factor verification complete.');
      navigate(target, { replace: true });
    } catch (err) {
      setServerError(err.response?.data?.message || 'Invalid verification code.');
    }
  };

  return (
    <AuthSplitShell
      eyebrow="Two-Factor Verification"
      title="Enter Security Code"
      subtitle="A 6-digit verification code was sent to your registered email address."
      footer={
        <Link
          to="/login"
          className="font-medium text-ink underline decoration-gold underline-offset-4"
        >
          Start over
        </Link>
      }
    >
      <Stepper
        steps={['Credentials', 'Security Code', 'Access']}
        currentStep={1}
        className="mb-6"
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {serverError && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {serverError}
          </div>
        )}
        <Input
          label="6-Digit Code"
          inputMode="numeric"
          maxLength={6}
          placeholder="000000"
          className="tabular-nums"
          required
          error={errors.otp?.message}
          {...register('otp')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full">
          Verify & Continue
        </Button>
      </form>
    </AuthSplitShell>
  );
}
