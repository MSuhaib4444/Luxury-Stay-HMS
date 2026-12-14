import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Input, PasswordInput, toast } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { getRoleHome } from '../../../app/router/roleConfig.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const data = await authApi.login(values);

      if (data.requiresTwoFactor) {
        navigate('/verify-2fa', {
          state: { challengeToken: data.challengeToken, from: location.state?.from },
        });
        return;
      }

      setSession({
        user: data.user,
        accessToken: data.accessToken,
        mustChangePassword: data.mustChangePassword,
      });

      if (data.mustChangePassword) {
        navigate('/change-password', { replace: true });
        return;
      }

      const roleName = data.user?.role?.name;
      const target = location.state?.from?.pathname || getRoleHome(roleName);
      toast.success(`Welcome back, ${data.user?.firstName || 'Guest'}`);
      navigate(target, { replace: true });
    } catch (err) {
      setServerError(err.response?.data?.message || 'Unable to sign in. Please try again.');
    }
  };

  return (
    <AuthSplitShell
      eyebrow="Guest & Staff Sign In"
      title="Welcome Back"
      subtitle="Enter your credentials to access your stay portal or hotel console."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>New to LuxuryStay?</span>
          <Link
            to="/register"
            className="font-medium text-ink underline decoration-gold underline-offset-4 hover:text-gold"
          >
            Create Guest Account
          </Link>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {serverError && (
          <div
            role="alert"
            data-testid="login-error"
            className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {serverError}
          </div>
        )}

        <Input
          label="Email Address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          error={errors.email?.message}
          data-testid="login-email"
          {...register('email')}
        />

        <PasswordInput
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
          error={errors.password?.message}
          data-testid="login-password"
          {...register('password')}
        />

        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-muted hover:text-ink hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" loading={isSubmitting} className="w-full" data-testid="login-submit">
          Sign In
        </Button>
      </form>
    </AuthSplitShell>
  );
}
