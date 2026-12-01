/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { getDashboardPathForRole } from './components/ui/PublicHeader';

import { LandingPage } from './pages/public/LandingPage';
import { AboutPage, PrivacyPolicyPage, TermsPage } from './pages/public/StaticPages';
import { LoginPage, RegisterPage } from './pages/public/AuthPages';
import {
  DoctorDirectoryPage,
  DoctorProfilePage,
  HospitalDirectoryPage,
  HospitalProfilePage,
} from './pages/public/DirectoriesPages';

import { PatientDashboard } from './pages/patient/PatientDashboard';
import {
  AiAssistantPage,
  MedicalReportsPage,
  ReportViewerPage,
} from './pages/patient/PatientReportsPages';
import {
  AppointmentsPage,
  BookAppointmentPage,
  PrescriptionsPage,
} from './pages/patient/PatientBookingPages';
import {
  MedicalHistoryPage,
  PatientProfilePage,
  PrivacyConsentPage,
} from './pages/patient/PatientProfilePages';

import {
  DoctorAppointmentsPage,
  DoctorAvailabilityPage,
  DoctorDashboard,
  DoctorPatientDetailPage,
  DoctorPatientsPage,
  DoctorPrescriptionsPage,
  DoctorProfileSettingsPage,
} from './pages/doctor/DoctorPortalPages';

import {
  HospitalAppointmentsPage,
  HospitalDashboard,
  HospitalDepartmentsPage,
  HospitalDoctorsPage,
  HospitalReportUploadPage,
} from './pages/hospital/HospitalPortalPages';

import {
  AdminAuditLogsPage,
  AdminDashboard,
  AdminSettingsPage,
  AdminUsersPage,
  AdminVerificationsPage,
} from './pages/admin/AdminPortalPages';

import {
  NotificationsPage,
  SettingsPage,
  VideoConsultationPage,
} from './pages/shared/SharedPages';

import type { UserRole } from './types';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] dark:bg-[#070B14] text-slate-600 dark:text-slate-300 text-sm">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/hospitals" element={<HospitalDirectoryPage />} />
      <Route path="/hospitals/:id" element={<HospitalProfilePage />} />
      <Route path="/doctors" element={<DoctorDirectoryPage />} />
      <Route path="/doctors/:id" element={<DoctorProfilePage />} />

      {/* Patient Portal */}
      <Route
        path="/app/patient"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <PatientDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/reports"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <MedicalReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/reports/:id"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <ReportViewerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/ai"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <AiAssistantPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/book"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <BookAppointmentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/appointments"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <AppointmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/prescriptions"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <PrescriptionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/history"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <MedicalHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/profile"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <PatientProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/patient/privacy"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <PrivacyConsentPage />
          </ProtectedRoute>
        }
      />

      {/* Doctor Portal */}
      <Route
        path="/app/doctor"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/appointments"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorAppointmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/patients"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorPatientsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/patients/:patientId"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorPatientDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/prescriptions"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorPrescriptionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/availability"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorAvailabilityPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/doctor/profile"
        element={
          <ProtectedRoute allowedRoles={['doctor']}>
            <DoctorProfileSettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Hospital Portal */}
      <Route
        path="/app/hospital"
        element={
          <ProtectedRoute allowedRoles={['hospital_admin']}>
            <HospitalDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/hospital/upload-report"
        element={
          <ProtectedRoute allowedRoles={['hospital_admin']}>
            <HospitalReportUploadPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/hospital/departments"
        element={
          <ProtectedRoute allowedRoles={['hospital_admin']}>
            <HospitalDepartmentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/hospital/doctors"
        element={
          <ProtectedRoute allowedRoles={['hospital_admin']}>
            <HospitalDoctorsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/hospital/appointments"
        element={
          <ProtectedRoute allowedRoles={['hospital_admin']}>
            <HospitalAppointmentsPage />
          </ProtectedRoute>
        }
      />

      {/* Super Admin Portal */}
      <Route
        path="/app/admin"
        element={
          <ProtectedRoute allowedRoles={['super_admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/admin/verifications"
        element={
          <ProtectedRoute allowedRoles={['super_admin']}>
            <AdminVerificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/admin/users"
        element={
          <ProtectedRoute allowedRoles={['super_admin']}>
            <AdminUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/admin/audit-logs"
        element={
          <ProtectedRoute allowedRoles={['super_admin']}>
            <AdminAuditLogsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/admin/settings"
        element={
          <ProtectedRoute allowedRoles={['super_admin']}>
            <AdminSettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Shared Authenticated Routes */}
      <Route
        path="/app/video/:appointmentId"
        element={
          <ProtectedRoute>
            <VideoConsultationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/notifications"
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
