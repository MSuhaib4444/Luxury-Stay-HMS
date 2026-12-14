import { z } from 'zod';

export const registerSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    phone: z.string().trim().max(30).optional().default(''),
    consents: z
      .object({
        termsAccepted: z.boolean().optional().default(true),
        privacyAccepted: z.boolean().optional().default(true),
        dataProcessing: z.boolean().optional().default(true),
        marketingEmail: z.boolean().optional().default(false),
      })
      .optional(),
  }),
};

export const verifyEmailSchema = {
  body: z.object({
    token: z.string().trim().min(10, 'Verification token is required'),
  }),
};

export const resendVerificationSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
  }),
};

export const loginSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    password: z.string().min(1, 'Password is required'),
  }),
};

export const verifyOtpSchema = {
  body: z.object({
    challengeToken: z.string().trim().min(10, 'Challenge token is required'),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  }),
};

export const forgotPasswordSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email is required').toLowerCase(),
  }),
};

export const resetPasswordSchema = {
  body: z.object({
    token: z.string().trim().min(10, 'Reset token is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
  }),
};

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  }),
};

export const sessionParamsSchema = {
  params: z.object({
    familyId: z.string().trim().min(1, 'Session ID is required'),
  }),
};

export const userIdParamsSchema = {
  params: z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid user ID'),
  }),
};
