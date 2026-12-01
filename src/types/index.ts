export type UserRole = 'patient' | 'doctor' | 'hospital_admin' | 'super_admin';

export interface UserSession {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  account_status: string;
  email_verified: number;
  phone_verified: number;
  avatar_url?: string | null;
  created_at: string;
  profile?: Record<string, unknown> | null;
}

export interface HospitalItem {
  id: number;
  name: string;
  description: string;
  address: string;
  city: string;
  state: string;
  contact_number: string;
  email: string;
  operating_hours: string;
  services: string;
  logo_url?: string | null;
  verification_status: 'pending' | 'verified' | 'rejected';
  department_count?: number;
  doctor_count?: number;
}

export interface DoctorItem {
  id: number;
  full_name: string;
  avatar_url?: string | null;
  registration_number: string;
  qualifications: string;
  specialization: string;
  experience: number;
  consultation_fee: number;
  languages_spoken: string;
  bio: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  online_consultation_enabled: number;
  primary_hospital_id?: number;
  hospital_name?: string;
  hospital_city?: string;
  department_id?: number;
  department_name?: string;
}

export interface ReportParameter {
  id: number;
  report_id: number;
  parameter_name: string;
  parameter_value: string;
  unit: string;
  reference_range: string;
  abnormal_flag: 'normal' | 'high' | 'low' | 'critical';
}

export interface MedicalReport {
  id: number;
  patient_id: number;
  hospital_id?: number | null;
  uploaded_by: number;
  associated_doctor_id?: number | null;
  report_title: string;
  report_category: string;
  laboratory_name: string;
  file_storage_key: string;
  file_mime_type: string;
  file_size_bytes: number;
  clinical_text?: string | null;
  report_date: string;
  upload_date: string;
  verification_status: string;
  patient_name?: string;
  hospital_name?: string | null;
  doctor_name?: string | null;
  uploaded_by_name?: string | null;
}

export interface AppointmentItem {
  id: number;
  patient_id: number;
  doctor_id: number;
  hospital_id: number;
  department_id?: number | null;
  appointment_date: string;
  start_time: string;
  end_time: string;
  consultation_type: 'in_person' | 'online';
  consultation_reason: string;
  symptoms_notes?: string;
  doctor_notes?: string;
  appointment_status:
    | 'pending'
    | 'confirmed'
    | 'rejected'
    | 'cancelled'
    | 'rescheduled'
    | 'completed'
    | 'no_show';
  created_at: string;
  patient_name?: string;
  doctor_name?: string;
  specialization?: string;
  consultation_fee?: number;
  hospital_name?: string;
  video_status?: string;
}

export interface PrescriptionItemRow {
  id: number;
  prescription_id: number;
  medicine_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionRecord {
  id: number;
  appointment_id?: number | null;
  patient_id: number;
  doctor_id: number;
  hospital_id?: number | null;
  clinical_assessment: string;
  instructions: string;
  follow_up_date?: string | null;
  doctor_approved: number;
  signature_hash: string;
  created_at: string;
  version: number;
  patient_name?: string;
  doctor_name?: string;
  specialization?: string;
  registration_number?: string;
  hospital_name?: string;
  items: PrescriptionItemRow[];
}

export interface StructuredAiExplanation {
  simpleExplanation: string;
  importantFindings: Array<{
    parameter: string;
    observedValue: string;
    printedReferenceRange: string;
    status: string;
    note: string;
  }>;
  referenceRangeComparison: string;
  abnormalValuesGuidance: string;
  questionsForDoctor: string[];
  suggestedNextSteps: string[];
  importantWarning: string;
  urgentWarningDetected: boolean;
  urgentWarningMessage: string;
  unreadableOrMissingInfo: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: number;
  created_at: string;
}

export interface PatientConsentItem {
  id: number;
  patient_id: number;
  granted_to_user_id: number;
  permission_type: string;
  granted_at: string;
  expires_at?: string | null;
  revoked_at?: string | null;
  doctor_name: string;
  doctor_email: string;
  specialization?: string;
  registration_number?: string;
}
