// FHIR R4 Core Types for HealthGuard AI

export type PortalId = 'athenahealth' | 'cvs-pharmacy' | 'cigna' | 'google-fit';

export type FHIRResourceType =
  | 'Patient'
  | 'Condition'
  | 'MedicationRequest'
  | 'Observation'
  | 'Immunization'
  | 'Appointment';

// FHIR CodeableConcept
export interface CodeableConcept {
  coding?: Array<{
    system?: string;
    code?: string;
    display?: string;
  }>;
  text?: string;
}

// FHIR Reference
export interface Reference {
  reference?: string;
  display?: string;
}

// FHIR Period
export interface Period {
  start?: string;
  end?: string;
}

// FHIR Quantity
export interface Quantity {
  value?: number;
  unit?: string;
  system?: string;
  code?: string;
}

// FHIR HumanName
export interface HumanName {
  use?: string;
  family?: string;
  given?: string[];
  text?: string;
}

// FHIR ContactPoint
export interface ContactPoint {
  system?: string;
  value?: string;
  use?: string;
}

// FHIR Address
export interface Address {
  use?: string;
  line?: string[];
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

// FHIR Patient resource
export interface FHIRPatient {
  resourceType: 'Patient';
  id: string;
  name?: HumanName[];
  birthDate?: string;
  gender?: 'male' | 'female' | 'other' | 'unknown';
  telecom?: ContactPoint[];
  address?: Address[];
}

// FHIR Condition resource
export interface FHIRCondition {
  resourceType: 'Condition';
  id: string;
  clinicalStatus?: CodeableConcept;
  verificationStatus?: CodeableConcept;
  code?: CodeableConcept;
  subject: Reference;
  onsetDateTime?: string;
  recordedDate?: string;
  note?: Array<{ text: string }>;
}

// FHIR MedicationRequest resource
export interface FHIRMedicationRequest {
  resourceType: 'MedicationRequest';
  id: string;
  status: 'active' | 'completed' | 'cancelled' | 'stopped' | 'on-hold';
  intent: string;
  medicationCodeableConcept?: CodeableConcept;
  subject: Reference;
  authoredOn?: string;
  dosageInstruction?: Array<{
    text?: string;
    doseAndRate?: Array<{
      doseQuantity?: Quantity;
    }>;
  }>;
  dispenseRequest?: {
    validityPeriod?: Period;
    numberOfRepeatsAllowed?: number;
  };
}

// FHIR Observation resource
export interface FHIRObservation {
  resourceType: 'Observation';
  id: string;
  status: 'registered' | 'preliminary' | 'final' | 'amended' | 'corrected';
  category?: CodeableConcept[];
  code: CodeableConcept;
  subject: Reference;
  effectiveDateTime?: string;
  valueQuantity?: Quantity;
  valueCodeableConcept?: CodeableConcept;
  valueString?: string;
  interpretation?: CodeableConcept[];
  referenceRange?: Array<{
    low?: Quantity;
    high?: Quantity;
    text?: string;
  }>;
}

// FHIR Immunization resource
export interface FHIRImmunization {
  resourceType: 'Immunization';
  id: string;
  status: 'completed' | 'entered-in-error' | 'not-done';
  vaccineCode: CodeableConcept;
  patient: Reference;
  occurrenceDateTime?: string;
  primarySource?: boolean;
  note?: Array<{ text: string }>;
}

// FHIR Appointment resource
export interface FHIRAppointment {
  resourceType: 'Appointment';
  id: string;
  status: 'booked' | 'arrived' | 'fulfilled' | 'cancelled' | 'noshow';
  serviceType?: CodeableConcept[];
  specialty?: CodeableConcept[];
  start?: string;
  end?: string;
  comment?: string;
  participant?: Array<{
    actor?: Reference;
    status: string;
  }>;
}

export type FHIRResource =
  | FHIRPatient
  | FHIRCondition
  | FHIRMedicationRequest
  | FHIRObservation
  | FHIRImmunization
  | FHIRAppointment;

// FHIR Bundle (for multi-resource responses)
export interface FHIRBundle<T extends FHIRResource = FHIRResource> {
  resourceType: 'Bundle';
  type: string;
  total?: number;
  entry?: Array<{
    resource: T;
  }>;
}

// Health graph entry as stored in DB
export interface HealthGraphEntry {
  id: string;
  userId: string;
  resourceType: FHIRResourceType;
  sourcePortal: PortalId;
  fhirResourceId: string;
  data: FHIRResource;
  isCanonical: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Conflict between two portal sources
export interface HealthConflict {
  id: string;
  userId: string;
  resourceType: FHIRResourceType;
  field: string;
  sourceAPortal: PortalId;
  sourceAValue: unknown;
  sourceBPortal: PortalId;
  sourceBValue: unknown;
  resolvedAt?: Date;
  resolution?: {
    chosenPortal: PortalId;
    chosenValue: unknown;
    resolvedBy: 'user' | 'agent';
  };
}

// Alert types
export type AlertType = 'drug-interaction' | 'overdue-screening' | 'lab-trend' | 'vaccine-gap';
export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface Alert {
  id: string;
  userId: string;
  type: AlertType;
  severity: AlertSeverity;
  payload: {
    title: string;
    description: string;
    affectedMedications?: string[];
    interactionDetail?: string;
    screeningType?: string;
    lastPerformed?: string;
    labName?: string;
    trend?: 'increasing' | 'decreasing';
    vaccineName?: string;
  };
  acknowledgedAt?: Date;
  stepUpRequired: boolean;
}

// Pre-visit brief
export interface PreVisitBrief {
  id: string;
  userId: string;
  appointmentId: string;
  appointmentDate: Date;
  providerName: string;
  specialty: string;
  generatedAt: Date;
  gcsPdfPath: string;
  geminiQuestions: Array<{
    question: string;
    context: string;
  }>;
  healthSummary: string;
}

// Doctor share token
export interface DoctorShare {
  id: string;
  userId: string;
  shareToken: string;
  scopes: Array<'medications' | 'conditions' | 'labs' | 'immunizations' | 'appointments'>;
  expiresAt: Date;
  createdAt: Date;
  revokedAt?: Date;
  lastAccessedAt?: Date;
}

// Audit log entry
export interface AuditLogEntry {
  id: string;
  userId: string;
  actor: string; // agent ID or 'user'
  action: string;
  resource: string;
  portal?: PortalId;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}
