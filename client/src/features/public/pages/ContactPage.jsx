import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Section,
  Select,
  Seo,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { BRAND_COPY } from '../../../shared/constants/media.js';
import { publicApi } from '../api/publicApi.js';

const contactSchema = z.object({
  branchId: z.string().optional(),
  name: z.string().trim().min(2, 'Please enter your full name'),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z.string().trim().optional(),
  subject: z.string().trim().min(3, 'Please enter a subject'),
  message: z.string().trim().min(10, 'Please include at least 10 characters'),
});

export default function ContactPage() {
  const [submittedEnquiry, setSubmittedEnquiry] = useState(null);
  const [serverError, setServerError] = useState('');

  const { data: branchesData } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.listBranches,
  });
  const branches = branchesData?.items || [];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      branchId: '',
      name: '',
      email: '',
      phone: '',
      subject: '',
      message: '',
    },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const res = await publicApi.submitContactEnquiry({
        ...values,
        branchId: values.branchId || null,
      });
      setSubmittedEnquiry(res.enquiry);
      toast.success('Your enquiry has been sent to our front desk.');
      reset();
    } catch (err) {
      setServerError(err?.response?.data?.message || 'Unable to send your enquiry right now.');
    }
  };

  return (
    <>
      <Seo
        title="Contact Concierge Desk"
        description="Reach any LuxuryStay residence front desk for bespoke stay requests, private events, or arrival coordination."
        path="/contact"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Concierge Desk
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Speak With Our Residences
          </h1>
          <p className="mt-4 text-base text-slate">
            Send a note directly to your preferred property front desk or our central hospitality
            team.
          </p>
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Card>
              <CardHeader
                title="Direct Enquiry Form"
                subtitle="Messages are recorded for follow-up and routed to the selected front desk."
              />
              <CardBody>
                {submittedEnquiry ? (
                  <div
                    data-testid="contact-success"
                    className="rounded-[var(--radius-card)] border border-success/35 bg-success/10 p-6"
                  >
                    <div className="flex items-center gap-2.5 text-success">
                      <CheckCircle2 className="h-5 w-5" strokeWidth={1.5} />
                      <h2 className="font-serif text-2xl font-medium text-ink">Enquiry Received</h2>
                    </div>
                    <p className="mt-2 text-sm text-slate">
                      Thank you, {submittedEnquiry.name}. Our concierge desk has received your note
                      under subject <strong>{submittedEnquiry.subject}</strong> and will reply to{' '}
                      <strong>{submittedEnquiry.email}</strong>.
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-5"
                      onClick={() => setSubmittedEnquiry(null)}
                    >
                      Send Another Note
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                    {serverError && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-3.5 text-sm text-danger"
                      >
                        {serverError}
                      </div>
                    )}

                    <Select
                      label="Destination Property (Optional)"
                      placeholder="General Concierge Desk"
                      options={branches.map((b) => ({
                        value: String(b._id),
                        label: b.name,
                      }))}
                      {...register('branchId')}
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label="Full Name"
                        required
                        placeholder="Sara Khan"
                        error={errors.name?.message}
                        data-testid="contact-name"
                        {...register('name')}
                      />
                      <Input
                        label="Email Address"
                        type="email"
                        required
                        placeholder="sara@example.com"
                        error={errors.email?.message}
                        data-testid="contact-email"
                        {...register('email')}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label="Phone (Optional)"
                        type="tel"
                        placeholder="+41 22 000 0000"
                        error={errors.phone?.message}
                        {...register('phone')}
                      />
                      <Input
                        label="Subject"
                        required
                        placeholder="Private transfer & late arrival"
                        error={errors.subject?.message}
                        data-testid="contact-subject"
                        {...register('subject')}
                      />
                    </div>

                    <Textarea
                      label="How may we assist?"
                      required
                      rows={5}
                      placeholder="Share preferred travel dates, celebration details, or suite requirements…"
                      error={errors.message?.message}
                      data-testid="contact-message"
                      {...register('message')}
                    />

                    <Button
                      type="submit"
                      size="lg"
                      loading={isSubmitting}
                      data-testid="contact-submit"
                    >
                      Send Enquiry
                    </Button>
                  </form>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-5 lg:col-span-5">
            <Card className="p-6">
              <h2 className="font-serif text-2xl font-medium text-ink">Central Concierge</h2>
              <div className="mt-4 space-y-3 text-sm text-slate">
                <p className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span>{BRAND_COPY.conciergeEmail}</span>
                </p>
                <p className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span>{BRAND_COPY.conciergePhone}</span>
                </p>
              </div>
            </Card>

            {branches.map((b) => (
              <Card key={b._id} className="p-5">
                <h3 className="font-serif text-xl font-medium text-ink">{b.name}</h3>
                <p className="mt-1 flex items-center gap-2 text-xs text-slate">
                  <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                  {b.address?.line1}, {b.address?.city}, {b.address?.country}
                </p>
                {b.email && <p className="mt-2 text-xs text-ink">{b.email}</p>}
              </Card>
            ))}
          </div>
        </div>
      </Section>
    </>
  );
}
