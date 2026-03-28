import type {
  FHIRPatient,
  FHIRCondition,
  FHIRMedicationRequest,
  FHIRObservation,
  FHIRImmunization,
  FHIRAppointment,
} from '@healthguard/health-graph';

// The demo patient used across all portals
export const DEMO_PATIENT_ID = 'demo-patient-001';

export const patient: FHIRPatient = {
  resourceType: 'Patient',
  id: DEMO_PATIENT_ID,
  name: [{ use: 'official', family: 'Demo', given: ['Alex'], text: 'Alex Demo' }],
  birthDate: '1975-03-12',
  gender: 'male',
  telecom: [
    { system: 'email', value: 'alex.demo@healthguard.ai', use: 'home' },
    { system: 'phone', value: '555-000-1234', use: 'mobile' },
  ],
  address: [
    { use: 'home', line: ['123 Health St'], city: 'San Francisco', state: 'CA', postalCode: '94102', country: 'US' },
  ],
};

// ── ATHENAHEALTH DATA ────────────────────────────────────────────────────────
// Primary care records. Shows Rosuvastatin 40mg (INTENTIONAL CONFLICT with CVS)

export const athenaConditions: FHIRCondition[] = [
  {
    resourceType: 'Condition',
    id: 'cond-001-hypertension',
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active', display: 'Active' }] },
    verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'confirmed' }] },
    code: { coding: [{ system: 'http://snomed.info/sct', code: '38341003', display: 'Hypertension' }], text: 'Essential hypertension' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    onsetDateTime: '2018-06-15',
    recordedDate: '2018-06-15',
  },
  {
    resourceType: 'Condition',
    id: 'cond-002-t2dm',
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
    verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'confirmed' }] },
    code: { coding: [{ system: 'http://snomed.info/sct', code: '44054006', display: 'Diabetes mellitus type 2' }], text: 'Type 2 diabetes mellitus' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    onsetDateTime: '2019-11-03',
    recordedDate: '2019-11-03',
  },
  {
    resourceType: 'Condition',
    id: 'cond-003-hyperlipidemia',
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
    verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status', code: 'confirmed' }] },
    code: { coding: [{ system: 'http://snomed.info/sct', code: '55822004', display: 'Hyperlipidemia' }], text: 'Mixed hyperlipidemia' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    onsetDateTime: '2019-11-03',
    recordedDate: '2019-11-03',
  },
];

// ⚠️ CONFLICT: athenahealth records Rosuvastatin as 40mg
export const athenaMedications: FHIRMedicationRequest[] = [
  {
    resourceType: 'MedicationRequest',
    id: 'med-001-rosuvastatin-athenha',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '2001258', display: 'rosuvastatin calcium 40 MG Oral Tablet' }],
      text: 'Rosuvastatin (Crestor) 40mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2022-03-10',
    dosageInstruction: [{ text: 'Take 1 tablet by mouth once daily at bedtime', doseAndRate: [{ doseQuantity: { value: 40, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
  },
  {
    resourceType: 'MedicationRequest',
    id: 'med-002-metformin-athena',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '860975', display: 'metformin hydrochloride 500 MG Oral Tablet' }],
      text: 'Metformin 500mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2019-11-15',
    dosageInstruction: [{ text: 'Take 1 tablet by mouth twice daily with meals', doseAndRate: [{ doseQuantity: { value: 500, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
  },
  {
    resourceType: 'MedicationRequest',
    id: 'med-003-lisinopril-athena',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '314076', display: 'lisinopril 10 MG Oral Tablet' }],
      text: 'Lisinopril 10mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2018-07-01',
    dosageInstruction: [{ text: 'Take 1 tablet by mouth once daily', doseAndRate: [{ doseQuantity: { value: 10, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
  },
];

export const athenaObservations: FHIRObservation[] = [
  // HbA1c — rising trend (for lab trend alert)
  {
    resourceType: 'Observation',
    id: 'obs-001-hba1c-jan',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '4548-4', display: 'Hemoglobin A1c/Hemoglobin.total in Blood' }], text: 'HbA1c' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    effectiveDateTime: '2025-01-15',
    valueQuantity: { value: 7.2, unit: '%', system: 'http://unitsofmeasure.org', code: '%' },
    interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: 'H', display: 'High' }] }],
    referenceRange: [{ high: { value: 6.5, unit: '%' }, text: '<6.5% is target for most diabetics' }],
  },
  {
    resourceType: 'Observation',
    id: 'obs-002-hba1c-sept',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '4548-4', display: 'Hemoglobin A1c/Hemoglobin.total in Blood' }], text: 'HbA1c' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    effectiveDateTime: '2024-09-10',
    valueQuantity: { value: 6.9, unit: '%', system: 'http://unitsofmeasure.org', code: '%' },
    interpretation: [{ coding: [{ code: 'H' }] }],
    referenceRange: [{ high: { value: 6.5, unit: '%' }, text: '<6.5%' }],
  },
  {
    resourceType: 'Observation',
    id: 'obs-003-hba1c-june',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '4548-4', display: 'Hemoglobin A1c/Hemoglobin.total in Blood' }], text: 'HbA1c' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    effectiveDateTime: '2024-06-05',
    valueQuantity: { value: 6.6, unit: '%', system: 'http://unitsofmeasure.org', code: '%' },
    referenceRange: [{ high: { value: 6.5, unit: '%' } }],
  },
  // Blood pressure
  {
    resourceType: 'Observation',
    id: 'obs-004-bp',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '55284-4', display: 'Blood pressure systolic and diastolic' }], text: 'Blood Pressure' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    effectiveDateTime: '2025-01-15',
    valueString: '138/88 mmHg',
    interpretation: [{ coding: [{ code: 'H', display: 'Elevated' }] }],
  },
  // LDL — not tested in 14 months (for pre-visit brief question)
  {
    resourceType: 'Observation',
    id: 'obs-005-ldl',
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '2089-1', display: 'LDL Cholesterol' }], text: 'LDL Cholesterol' },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    effectiveDateTime: '2023-11-20',
    valueQuantity: { value: 118, unit: 'mg/dL', system: 'http://unitsofmeasure.org', code: 'mg/dL' },
    interpretation: [{ coding: [{ code: 'H', display: 'Above target' }] }],
    referenceRange: [{ high: { value: 100, unit: 'mg/dL' }, text: '<100 mg/dL target for high CV risk' }],
  },
];

export const athenaImmunizations: FHIRImmunization[] = [
  {
    resourceType: 'Immunization',
    id: 'imm-001-flu-2024',
    status: 'completed',
    vaccineCode: { coding: [{ system: 'http://hl7.org/fhir/sid/cvx', code: '141', display: 'Influenza, seasonal, injectable' }], text: 'Flu Shot 2024-25' },
    patient: { reference: `Patient/${DEMO_PATIENT_ID}` },
    occurrenceDateTime: '2024-10-08',
    primarySource: true,
  },
  {
    resourceType: 'Immunization',
    id: 'imm-002-covid-booster',
    status: 'completed',
    vaccineCode: { coding: [{ system: 'http://hl7.org/fhir/sid/cvx', code: '228', display: 'COVID-19 mRNA vaccine' }], text: 'COVID-19 Updated Booster' },
    patient: { reference: `Patient/${DEMO_PATIENT_ID}` },
    occurrenceDateTime: '2024-09-15',
    primarySource: true,
  },
  // NOTE: No Tdap on record (intentional gap — last was 2014)
  {
    resourceType: 'Immunization',
    id: 'imm-003-tdap-old',
    status: 'completed',
    vaccineCode: { coding: [{ system: 'http://hl7.org/fhir/sid/cvx', code: '115', display: 'Tdap' }], text: 'Tdap (Tetanus, Diphtheria, Pertussis)' },
    patient: { reference: `Patient/${DEMO_PATIENT_ID}` },
    occurrenceDateTime: '2014-04-22',
    primarySource: true,
    note: [{ text: 'Due for booster — Tdap recommended every 10 years for adults' }],
  },
];

// Upcoming cardiology appointment (2 days from now in demo)
export const athenaAppointments: FHIRAppointment[] = [
  {
    resourceType: 'Appointment',
    id: 'appt-001-cardiology',
    status: 'booked',
    serviceType: [{ coding: [{ code: 'cardiology', display: 'Cardiology' }] }],
    specialty: [{ coding: [{ system: 'http://snomed.info/sct', code: '17561000', display: 'Cardiologist' }] }],
    start: getAppointmentDate(2), // 2 days from now
    end: getAppointmentDate(2, 30),
    comment: 'Annual cardiovascular risk assessment. Patient on Rosuvastatin 40mg and Lisinopril 10mg.',
    participant: [
      { actor: { display: 'Dr. Sarah Chen, MD — Cardiology' }, status: 'accepted' },
      { actor: { reference: `Patient/${DEMO_PATIENT_ID}`, display: 'Alex Demo' }, status: 'accepted' },
    ],
  },
];

// ── CVS PHARMACY DATA ────────────────────────────────────────────────────────
// ⚠️ CONFLICT: CVS records Rosuvastatin as 20mg (athenahealth says 40mg)
// ⚠️ DRUG INTERACTION: Clarithromycin + Rosuvastatin (new prescription not yet seen by PCP)

export const cvsMedications: FHIRMedicationRequest[] = [
  {
    resourceType: 'MedicationRequest',
    id: 'med-004-rosuvastatin-cvs',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      // ⚠️ CONFLICT: CVS shows 20mg, athenahealth shows 40mg
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '859751', display: 'rosuvastatin calcium 20 MG Oral Tablet' }],
      text: 'Rosuvastatin (Crestor) 20mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2024-08-14', // Last filled date
    dosageInstruction: [{ text: 'Take 1 tablet by mouth once daily', doseAndRate: [{ doseQuantity: { value: 20, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
    dispenseRequest: { numberOfRepeatsAllowed: 3 },
  },
  {
    resourceType: 'MedicationRequest',
    id: 'med-005-metformin-cvs',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '860975', display: 'metformin hydrochloride 500 MG Oral Tablet' }],
      text: 'Metformin 500mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2025-01-10',
    dosageInstruction: [{ text: 'Take 1 tablet by mouth twice daily with meals', doseAndRate: [{ doseQuantity: { value: 500, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
    dispenseRequest: { numberOfRepeatsAllowed: 6 },
  },
  {
    // ⚠️ DRUG INTERACTION: Clarithromycin inhibits CYP3A4, increasing statin levels → rhabdomyolysis risk
    resourceType: 'MedicationRequest',
    id: 'med-006-clarithromycin-cvs',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '308460', display: 'clarithromycin 500 MG Oral Tablet' }],
      text: 'Clarithromycin (Biaxin) 500mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2026-03-25', // 2 days ago — newly filled
    dosageInstruction: [{ text: 'Take 1 tablet by mouth twice daily for 7 days', doseAndRate: [{ doseQuantity: { value: 500, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } }] }],
    note: [{ text: 'Prescribed by urgent care for respiratory infection' }],
  },
  {
    resourceType: 'MedicationRequest',
    id: 'med-007-lisinopril-cvs',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: {
      coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '314076', display: 'lisinopril 10 MG Oral Tablet' }],
      text: 'Lisinopril 10mg',
    },
    subject: { reference: `Patient/${DEMO_PATIENT_ID}` },
    authoredOn: '2025-02-05',
    dosageInstruction: [{ text: 'Take 1 tablet by mouth once daily' }],
    dispenseRequest: { numberOfRepeatsAllowed: 6 },
  },
];

// ── CIGNA DATA ───────────────────────────────────────────────────────────────

export const cignaCoverage = {
  planName: 'Cigna OAP Select Plus',
  memberId: 'CIG-123456789',
  groupNumber: 'GRP-987654',
  effectiveDate: '2024-01-01',
  expirationDate: '2024-12-31',
  deductible: { individual: 1500, familty: 3000, met: 875 },
  outOfPocketMax: { individual: 4500, family: 9000, met: 875 },
  copays: { primaryCare: 20, specialist: 50, urgentCare: 75, emergency: 300 },
  pharmacy: { tier1: 10, tier2: 35, tier3: 70 },
};

export const cignaClaims = [
  {
    id: 'claim-001',
    serviceDate: '2025-01-15',
    provider: 'Dr. Michael Torres, MD',
    serviceType: 'Office Visit — Primary Care',
    billed: 285,
    paid: 265,
    memberResponsibility: 20,
    status: 'paid',
  },
  {
    id: 'claim-002',
    serviceDate: '2024-11-08',
    provider: 'Quest Diagnostics',
    serviceType: 'Laboratory Services',
    billed: 420,
    paid: 380,
    memberResponsibility: 40,
    status: 'paid',
  },
];

// Helper: returns ISO date string N days from 2026-03-27 (demo date)
function getAppointmentDate(daysFromNow: number, addMinutes = 0): string {
  const base = new Date('2026-03-27T10:00:00');
  base.setDate(base.getDate() + daysFromNow);
  base.setMinutes(base.getMinutes() + addMinutes);
  return base.toISOString();
}
