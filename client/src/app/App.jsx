import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Skeleton } from '../shared/components/Feedback.jsx';
import { AppProviders } from './providers/AppProviders.jsx';

const LazyToaster = lazy(() =>
  import('../shared/components/Toaster.jsx').then((m) => ({ default: m.Toaster }))
);
import { RequireAuth, RequireGuest, RequirePermission } from './router/guards.jsx';
import {
  ErrorBoundary,
  ForbiddenPage,
  NotFoundPage,
  ServerErrorPage,
  UnauthorizedPage,
} from './layouts/ErrorPages.jsx';
import PublicLayout from './layouts/PublicLayout.jsx';
import HomePage from '../features/public/pages/HomePage.jsx';

const PortalLayout = lazy(() => import('./layouts/PortalLayout.jsx'));
const ConsoleLayout = lazy(() => import('./layouts/ConsoleLayout.jsx'));

const BranchesPage = lazy(() => import('../features/public/pages/BranchesPage.jsx'));
const PublicBranchDetailPage = lazy(
  () => import('../features/public/pages/PublicBranchDetailPage.jsx')
);
const RoomsPage = lazy(() => import('../features/public/pages/RoomsPage.jsx'));
const RoomDetailPage = lazy(() => import('../features/public/pages/RoomDetailPage.jsx'));
const OffersPage = lazy(() => import('../features/public/pages/OffersPage.jsx'));
const ServicesPage = lazy(() => import('../features/public/pages/ServicesPage.jsx'));
const AboutPage = lazy(() => import('../features/public/pages/AboutPage.jsx'));
const ContactPage = lazy(() => import('../features/public/pages/ContactPage.jsx'));
const FaqPage = lazy(() => import('../features/public/pages/FaqPage.jsx'));
const PrivacyPage = lazy(() => import('../features/public/pages/PrivacyPage.jsx'));
const TermsPage = lazy(() => import('../features/public/pages/TermsPage.jsx'));
const AvailabilityResultsPage = lazy(
  () => import('../features/public/pages/AvailabilityResultsPage.jsx')
);
const BookingWizardLayout = lazy(() => import('../features/public/pages/BookingWizardLayout.jsx'));
const BookingStepRoomPage = lazy(() => import('../features/public/pages/BookingStepRoomPage.jsx'));
const BookingStepExtrasPage = lazy(
  () => import('../features/public/pages/BookingStepExtrasPage.jsx')
);
const BookingStepDetailsPage = lazy(
  () => import('../features/public/pages/BookingStepDetailsPage.jsx')
);
const BookingStepReviewPage = lazy(
  () => import('../features/public/pages/BookingStepReviewPage.jsx')
);
const BookingConfirmationPage = lazy(
  () => import('../features/public/pages/BookingConfirmationPage.jsx')
);

const LoginPage = lazy(() => import('../features/auth/pages/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../features/auth/pages/RegisterPage.jsx'));
const VerifyEmailPage = lazy(() => import('../features/auth/pages/VerifyEmailPage.jsx'));
const ForgotPasswordPage = lazy(() => import('../features/auth/pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('../features/auth/pages/ResetPasswordPage.jsx'));
const TwoFactorPage = lazy(() => import('../features/auth/pages/TwoFactorPage.jsx'));
const ForceChangePasswordPage = lazy(
  () => import('../features/auth/pages/ForceChangePasswordPage.jsx')
);

const StaffListPage = lazy(() => import('../features/users/pages/StaffListPage.jsx'));
const StaffDetailPage = lazy(() => import('../features/users/pages/StaffDetailPage.jsx'));
const RolesMatrixPage = lazy(() => import('../features/users/pages/RolesMatrixPage.jsx'));
const GuestsListPage = lazy(() => import('../features/users/pages/GuestsListPage.jsx'));
const GuestDetailPage = lazy(() => import('../features/users/pages/GuestDetailPage.jsx'));
const BranchesListPage = lazy(() => import('../features/branches/pages/BranchesListPage.jsx'));
const BranchDetailPage = lazy(() => import('../features/branches/pages/BranchDetailPage.jsx'));
const SettingsPage = lazy(() => import('../features/settings/pages/SettingsPage.jsx'));
const RoomsWorkspacePage = lazy(() => import('../features/rooms/pages/RoomsWorkspacePage.jsx'));
const RoomTypeEditorPage = lazy(() => import('../features/rooms/pages/RoomTypeEditorPage.jsx'));
const RatesWorkspacePage = lazy(() => import('../features/rates/pages/RatesWorkspacePage.jsx'));
const ReservationsWorkspacePage = lazy(
  () => import('../features/reservations/pages/ReservationsWorkspacePage.jsx')
);
const FrontDeskDashboardPage = lazy(
  () => import('../features/front-desk/pages/FrontDeskDashboardPage.jsx')
);
const FinanceWorkspacePage = lazy(
  () => import('../features/billing/pages/FinanceWorkspacePage.jsx')
);
const HousekeepingWorkspacePage = lazy(
  () => import('../features/housekeeping/pages/HousekeepingWorkspacePage.jsx')
);
const MaintenanceWorkspacePage = lazy(
  () => import('../features/maintenance/pages/MaintenanceWorkspacePage.jsx')
);
const ServicesWorkspacePage = lazy(
  () => import('../features/services/pages/ServicesWorkspacePage.jsx')
);
const FeedbackWorkspacePage = lazy(
  () => import('../features/feedback/pages/FeedbackWorkspacePage.jsx')
);
const NotificationsWorkspacePage = lazy(
  () => import('../features/notifications/pages/NotificationsWorkspacePage.jsx')
);
const PortalDashboardPage = lazy(() =>
  import('../features/portal/pages/PortalDashboardPage.jsx').then((m) => ({
    default: m.PortalDashboardPage,
  }))
);
const PortalStaysPage = lazy(() =>
  import('../features/portal/pages/PortalStaysPage.jsx').then((m) => ({
    default: m.PortalStaysPage,
  }))
);
const PortalServicesPage = lazy(() =>
  import('../features/portal/pages/PortalServicesPage.jsx').then((m) => ({
    default: m.PortalServicesPage,
  }))
);
const PortalIssuesPage = lazy(() =>
  import('../features/portal/pages/PortalIssuesPage.jsx').then((m) => ({
    default: m.PortalIssuesPage,
  }))
);
const PortalBillingPage = lazy(() =>
  import('../features/portal/pages/PortalBillingPage.jsx').then((m) => ({
    default: m.PortalBillingPage,
  }))
);
const PortalFeedbackPage = lazy(() =>
  import('../features/portal/pages/PortalFeedbackPage.jsx').then((m) => ({
    default: m.PortalFeedbackPage,
  }))
);
const PortalLoyaltyPage = lazy(() =>
  import('../features/portal/pages/PortalLoyaltyPage.jsx').then((m) => ({
    default: m.PortalLoyaltyPage,
  }))
);
const PortalProfilePage = lazy(() =>
  import('../features/portal/pages/PortalProfilePage.jsx').then((m) => ({
    default: m.PortalProfilePage,
  }))
);
const PortalPrivacyPage = lazy(() =>
  import('../features/portal/pages/PortalPrivacyPage.jsx').then((m) => ({
    default: m.PortalPrivacyPage,
  }))
);
const AuditAndPrivacyWorkspacePage = lazy(
  () => import('../features/governance/pages/AuditAndPrivacyWorkspacePage.jsx')
);
const ExecutiveDashboardPage = lazy(
  () => import('../features/reports/pages/ExecutiveDashboardPage.jsx')
);
const ReportsWorkspacePage = lazy(
  () => import('../features/reports/pages/ReportsWorkspacePage.jsx')
);
const PublicTokenFeedbackPage = lazy(
  () => import('../features/feedback/pages/PublicTokenFeedbackPage.jsx')
);

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory p-6">
      <div className="w-72 space-y-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-full" />
      </div>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/branches" element={<BranchesPage />} />
          <Route path="/branches/:idOrSlug" element={<PublicBranchDetailPage />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/rooms/:idOrSlug" element={<RoomDetailPage />} />
          <Route path="/offers" element={<OffersPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/availability" element={<AvailabilityResultsPage />} />
          <Route path="/feedback/:token" element={<PublicTokenFeedbackPage />} />

          <Route path="/book" element={<BookingWizardLayout />}>
            <Route index element={<Navigate to="/book/room" replace />} />
            <Route path="room" element={<BookingStepRoomPage />} />
            <Route path="extras" element={<BookingStepExtrasPage />} />
            <Route path="details" element={<BookingStepDetailsPage />} />
            <Route path="review" element={<BookingStepReviewPage />} />
            <Route path="confirmation/:id" element={<BookingConfirmationPage />} />
          </Route>
        </Route>

        <Route element={<RequireGuest />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-2fa" element={<TwoFactorPage />} />

        <Route element={<RequireAuth allowMustChange />}>
          <Route path="/change-password" element={<ForceChangePasswordPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<RequirePermission permission="guest.self" />}>
            <Route element={<PortalLayout />}>
              <Route path="/portal" element={<PortalDashboardPage />} />
              <Route path="/portal/stays" element={<PortalStaysPage />} />
              <Route path="/portal/services" element={<PortalServicesPage />} />
              <Route path="/portal/issues" element={<PortalIssuesPage />} />
              <Route path="/portal/billing" element={<PortalBillingPage />} />
              <Route path="/portal/feedback" element={<PortalFeedbackPage />} />
              <Route path="/portal/loyalty" element={<PortalLoyaltyPage />} />
              <Route path="/portal/profile" element={<PortalProfilePage />} />
              <Route path="/portal/privacy" element={<PortalPrivacyPage />} />
              <Route path="/portal/notifications" element={<NotificationsWorkspacePage />} />
            </Route>
          </Route>
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<ConsoleLayout />}>
            <Route
              element={
                <RequirePermission anyOf={['reports.view', 'branches.read', 'users.read']} />
              }
            >
              <Route path="/console/dashboard" element={<ExecutiveDashboardPage />} />
            </Route>
            <Route element={<RequirePermission permission="checkin.execute" />}>
              <Route path="/console/front-desk" element={<FrontDeskDashboardPage />} />
            </Route>
            <Route element={<RequirePermission permission="bookings.read" />}>
              <Route path="/console/reservations" element={<ReservationsWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="rooms.read" />}>
              <Route path="/console/rooms" element={<RoomsWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="rooms.write" />}>
              <Route path="/console/rooms/types/new" element={<RoomTypeEditorPage />} />
              <Route path="/console/rooms/types/:id/edit" element={<RoomTypeEditorPage />} />
            </Route>
            <Route element={<RequirePermission permission="rates.read" />}>
              <Route path="/console/rates" element={<RatesWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="housekeeping.read" />}>
              <Route path="/console/housekeeping" element={<HousekeepingWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="maintenance.read" />}>
              <Route path="/console/maintenance" element={<MaintenanceWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="services.read" />}>
              <Route path="/console/services" element={<ServicesWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="feedback.read" />}>
              <Route path="/console/feedback" element={<FeedbackWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="notifications.read" />}>
              <Route path="/console/notifications" element={<NotificationsWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="billing.read" />}>
              <Route path="/console/finance" element={<FinanceWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="reports.view" />}>
              <Route path="/console/reports" element={<ReportsWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="users.read" />}>
              <Route path="/console/users" element={<StaffListPage />} />
              <Route path="/console/users/:id" element={<StaffDetailPage />} />
            </Route>
            <Route element={<RequirePermission permission="roles.read" />}>
              <Route path="/console/roles" element={<RolesMatrixPage />} />
            </Route>
            <Route element={<RequirePermission permission="guests.read" />}>
              <Route path="/console/guests" element={<GuestsListPage />} />
              <Route path="/console/guests/:id" element={<GuestDetailPage />} />
            </Route>
            <Route element={<RequirePermission permission="branches.read" />}>
              <Route path="/console/branches" element={<BranchesListPage />} />
              <Route path="/console/branches/:id" element={<BranchDetailPage />} />
            </Route>
            <Route element={<RequirePermission permission="audit.view" />}>
              <Route path="/console/audit" element={<AuditAndPrivacyWorkspacePage />} />
            </Route>
            <Route element={<RequirePermission permission="settings.manage" />}>
              <Route path="/console/settings" element={<SettingsPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="/401" element={<UnauthorizedPage />} />
        <Route path="/403" element={<ForbiddenPage />} />
        <Route path="/500" element={<ServerErrorPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <AppRoutes />
        <Suspense fallback={null}>
          <LazyToaster />
        </Suspense>
      </AppProviders>
    </ErrorBoundary>
  );
}
