import express from 'express';
import { requireBearerToken } from './middleware/auth.js';
import {
  DEMO_PATIENT_ID,
  patient,
  athenaConditions,
  athenaMedications,
  athenaObservations,
  athenaImmunizations,
  athenaAppointments,
  cvsMedications,
  cignaCoverage,
  cignaClaims,
} from './data/patients.js';
import type { FHIRBundle, FHIRResource } from '@healthguard/health-graph';

const app = express();
const PORT = process.env['MOCK_FHIR_PORT'] ?? 4001;

app.use(express.json({ type: ['application/json', 'application/fhir+json'] }));

// Helper: wrap resources in FHIR Bundle
function bundle<T extends FHIRResource>(resources: T[]): FHIRBundle<T> {
  return {
    resourceType: 'Bundle',
    type: 'searchset',
    total: resources.length,
    entry: resources.map(resource => ({ resource })),
  };
}

// Health check (no auth required)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'mock-fhir-server', fhirVersion: 'R4' });
});

// FHIR capability statement
app.get('/fhir/r4/:portal/metadata', (_req, res) => {
  res.json({
    resourceType: 'CapabilityStatement',
    status: 'active',
    kind: 'instance',
    fhirVersion: '4.0.1',
    format: ['json'],
  });
});

// ── PATIENT ──────────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/Patient/:id', requireBearerToken, (req, res) => {
  const { id } = req.params;
  if (id !== DEMO_PATIENT_ID) {
    res.status(404).json({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'not-found' }] });
    return;
  }
  res.json(patient);
});

// ── CONDITIONS ───────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/Condition', requireBearerToken, (req, res) => {
  const { portal } = req.params;
  const { patient: patientParam } = req.query as Record<string, string>;

  if (patientParam && !patientParam.includes(DEMO_PATIENT_ID)) {
    res.json(bundle([]));
    return;
  }

  // Only athenahealth has conditions
  const conditions = portal === 'athenahealth' ? athenaConditions : [];
  res.json(bundle(conditions));
});

// ── MEDICATIONS ──────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/MedicationRequest', requireBearerToken, (req, res) => {
  const { portal } = req.params;
  const { patient: patientParam, status } = req.query as Record<string, string>;

  if (patientParam && !patientParam.includes(DEMO_PATIENT_ID)) {
    res.json(bundle([]));
    return;
  }

  let meds = portal === 'athenahealth' ? athenaMedications
    : portal === 'cvs-pharmacy' ? cvsMedications
    : [];

  if (status) {
    meds = meds.filter(m => m.status === status);
  }

  res.json(bundle(meds));
});

// ── OBSERVATIONS ─────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/Observation', requireBearerToken, (req, res) => {
  const { portal } = req.params;
  const { patient: patientParam, category, code } = req.query as Record<string, string>;

  if (patientParam && !patientParam.includes(DEMO_PATIENT_ID)) {
    res.json(bundle([]));
    return;
  }

  // Only athenahealth has lab/vital observations
  let observations = portal === 'athenahealth' ? athenaObservations : [];

  if (category) {
    observations = observations.filter(o =>
      o.category?.some(cat => cat.coding?.some(c => c.code === category))
    );
  }

  if (code) {
    observations = observations.filter(o =>
      o.code.coding?.some(c => c.code === code || c.system?.includes(code))
    );
  }

  res.json(bundle(observations));
});

// ── IMMUNIZATIONS ────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/Immunization', requireBearerToken, (req, res) => {
  const { portal } = req.params;
  const { patient: patientParam } = req.query as Record<string, string>;

  if (patientParam && !patientParam.includes(DEMO_PATIENT_ID)) {
    res.json(bundle([]));
    return;
  }

  // Only athenahealth has immunization records
  const immunizations = portal === 'athenahealth' ? athenaImmunizations : [];
  res.json(bundle(immunizations));
});

// ── APPOINTMENTS ─────────────────────────────────────────────────────────────

app.get('/fhir/r4/:portal/Appointment', requireBearerToken, (req, res) => {
  const { portal } = req.params;
  const { patient: patientParam, status } = req.query as Record<string, string>;

  if (patientParam && !patientParam.includes(DEMO_PATIENT_ID)) {
    res.json(bundle([]));
    return;
  }

  let appointments = portal === 'athenahealth' ? athenaAppointments : [];

  if (status) {
    appointments = appointments.filter(a => a.status === status);
  }

  res.json(bundle(appointments));
});

// ── CIGNA NON-FHIR ENDPOINTS ─────────────────────────────────────────────────
// Cigna uses a proprietary API for coverage/claims (not pure FHIR)

app.get('/fhir/r4/cigna/coverage', requireBearerToken, (_req, res) => {
  res.json(cignaCoverage);
});

app.get('/fhir/r4/cigna/claims', requireBearerToken, (_req, res) => {
  res.json({ claims: cignaClaims, total: cignaClaims.length });
});

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({
    resourceType: 'OperationOutcome',
    issue: [{ severity: 'error', code: 'not-found', diagnostics: 'Resource type not supported by this mock server' }],
  });
});

app.listen(PORT, () => {
  console.log(`Mock FHIR R4 server running on http://localhost:${PORT}`);
  console.log(`Demo patient: ${DEMO_PATIENT_ID} — Alex Demo`);
  console.log(`Portals: athenahealth, cvs-pharmacy, cigna`);
});

export default app;
