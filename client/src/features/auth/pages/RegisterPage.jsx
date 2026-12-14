import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2 } from 'lucide-react';
import {
  Button,
  Checkbox,
  Input,
  PasswordInput,
  Stepper,
} from '../../../shared/components/index.js';
import { authApi } from '../../../shared/api/authApi.js';
import { AuthSplitShell } from '../components/AuthSplitShell.jsx';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter.jsx';

const registerSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required'),
    lastName: z.string().trim().min(1, 'Last name is required'),
    email: z.string().trim().email('Please enter a valid email address'),
    phone: z.string().trim().optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[0-9]/, 'Include a number')
      .regex(/[^A-Za-z0-9]/, 'Include a special character'),
    confirmPassword: z.string(),
    termsAccepted: z.literal(true, {
      errorMap: () => ({
        message: 'Please accept the Privacy Policy and Terms of Stay to register',
      }),
    }),
    marketingEmail: z.boolean().optional().default(false),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export default function RegisterPage() {
  const [serverError, setServerError] = useState('');
  const [createdEmail, setCreatedEmail] = useState('');

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
      termsAccepted: false,
      marketingEmail: false,
    },
  });

  const passwordVal = watch('password');

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await authApi.register({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        password: values.password,
        consents: {
          termsAccepted: Boolean(values.termsAccepted),
          privacyAccepted: Boolean(values.termsAccepted),
          dataProcessing: Boolean(values.termsAccepted),
          marketingEmail: Boolean(values.marketingEmail),
        },
      });
      setCreatedEmail(values.email);
    } catch (err) {
      setServerError(
        err.response?.data?.message || 'Registration failed. Please check your details.'
      );
    }
  };

  return (
    <AuthSplitShell
      eyebrow="Guest Registration"
      title="Create Your Profile"
      subtitle="Reserve suites, tailor room preferences, and manage your stays online."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Already registered?</span>
          <Link
            to="/login"
            className="font-medium text-ink underline decoration-gold underline-offset-4 hover:text-gold"
          >
            Sign In
          </Link>
        </div>
      }
    >
      <Stepper
        steps={['Profile', 'Verify Email']}
        currentStep={createdEmail ? 1 : 0}
        className="mb-6"
      />

      {createdEmail ? (
        <div className="rounded-[var(--radius-card)] border border-success/35 bg-success/10 p-5 text-sm text-ink">
          <div className="mb-2 flex items-center gap-2 font-medium text-success">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
            <span>Verification link sent</span>
          </div>
          <p className="text-slate">
            We sent a confirmation link to <strong>{createdEmail}</strong>. Confirm your email
            before signing in.
          </p>
          <Link
            to="/login"
            className="mt-4 inline-block font-medium text-ink underline decoration-gold underline-offset-4"
          >
            Continue to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
            >
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="First Name"
              required
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <Input
              label="Last Name"
              required
              error={errors.lastName?.message}
              {...register('lastName')}
            />
          </div>

          <Input
            label="Email Address"
            type="email"
            required
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Phone (Optional)"
            type="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <PasswordInput
            label="Password"
            required
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordStrengthMeter password={passwordVal} />
          <PasswordInput
            label="Confirm Password"
            required
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <div className="space-y-2.5 rounded-[var(--radius-control)] border border-line bg-sand/30 p-3.5">
            <Checkbox
              label={
                <span>
                  I accept the{' '}
                  <Link
                    to="/privacy"
                    className="font-medium text-ink underline decoration-gold underline-offset-2"
                  >
                    Privacy Policy
                  </Link>
                  ,{' '}
                  <Link
                    to="/terms"
                    className="font-medium text-ink underline decoration-gold underline-offset-2"
                  >
                    Terms of Stay
                  </Link>
                  , and reservation data processing notice.
                </span>
              }
              error={errors.termsAccepted?.message}
              data-testid="register-terms-checkbox"
              {...register('termsAccepted')}
            />
            <Checkbox
              label="Send me seasonal openings, loyalty invitations, and private offers by email."
              data-testid="register-marketing-checkbox"
              {...register('marketingEmail')}
            />
          </div>

          <Button type="submit" loading={isSubmitting} className="w-full">
            Create Guest Account
          </Button>
        </form>
      )}
    </AuthSplitShell>
  );
}
