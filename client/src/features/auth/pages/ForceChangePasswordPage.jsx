import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, PasswordInput, toast } from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { getRoleHome } from '../../../app/router/roleConfig.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter.jsx';

const changeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[0-9]/, 'Include a number')
      .regex(/[^A-Za-z0-9]/, 'Include a special character'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export default function ForceChangePasswordPage() {
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.role);
  const clearMustChangePassword = useAuthStore((s) => s.clearMustChangePassword);
  const [serverError, setServerError] = useState('');

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(changeSchema) });

  const newPasswordVal = watch('newPassword');

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      clearMustChangePassword();
      toast.success('Password updated. Welcome to LuxuryStay.');
      navigate(getRoleHome(role), { replace: true });
    } catch (err) {
      setServerError(err.response?.data?.message || 'Unable to update password.');
    }
  };

  return (
    <AuthSplitShell
      eyebrow="First Sign-In Security"
      title="Update Your Password"
      subtitle="For your security, please replace your temporary staff password before continuing."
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
          label="Temporary Password"
          required
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <PasswordInput
          label="New Password"
          required
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordStrengthMeter password={newPasswordVal} />
        <PasswordInput
          label="Confirm New Password"
          required
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full">
          Save Password & Continue
        </Button>
      </form>
    </AuthSplitShell>
  );
}
