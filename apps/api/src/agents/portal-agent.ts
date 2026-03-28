import type { PortalId, FHIRBundle, FHIRMedicationRequest, FHIRCondition, FHIRObservation, FHIRImmunization, FHIRAppointment, FHIRResource } from '@healthguard/health-graph';
import {
  upsertHealthGraphEntry,
  updateLastSynced,
  getHealthGraph,
  createConflict,
  logAuditEvent,
} from '../db/queries.js';

const MOCK_FHIR_BASE = process.env['MOCK_FHIR_BASE_URL'] ?? 'http://localhost:4001';

const PORTAL_PATIENT_IDS: Record<PortalId, string> = {
  athenahealth: 'demo-patient-001',
  'cvs-pharmacy': 'demo-patient-001',
  cigna: 'demo-patient-001',
  'google-fit': 'demo-patient-001',
};

async function fhirGet<T extends FHIRResource>(
  portal: PortalId,
  path: string,
  accessToken: string,
): Promise<FHIRBundle<T>> {
  const url = `${MOCK_FHIR_BASE}/fhir/r4/${portal}${path}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`FHIR request failed for ${portal}${path}: ${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<FHIRBundle<T>>;
}

function extractResources<T extends FHIRResource>(bundle: FHIRBundle<T>): T[] {
  return (bundle.entry ?? []).map(e => e.resource);
}

export interface PortalAgentInput {
  userId: string;
  portalId: PortalId;
}

export interface PortalAgentResult {
  portalId: PortalId;
  resourcesUpserted: number;
  conflictsDetected: number;
  errors: string[];
}

export async function runPortalAgent(input: PortalAgentInput): Promise<PortalAgentResult> {
  const { userId, portalId } = input;
  const errors: string[] = [];
  let resourcesUpserted = 0;
  let conflictsDetected = 0;

  // Portal connections use mock FHIR server — Token Vault is for third-party APIs (Gmail, Calendar)
  const accessToken = 'mock-token-for-development';

  const patientId = PORTAL_PATIENT_IDS[portalId];

  // Fetch all supported FHIR resource types for this portal
  const resourceFetches: Array<{ type: string; path: string }> = [
    { type: 'Condition', path: `/Condition?patient=${patientId}` },
    { type: 'MedicationRequest', path: `/MedicationRequest?patient=${patientId}&status=active` },
    { type: 'Observation', path: `/Observation?patient=${patientId}` },
    { type: 'Immunization', path: `/Immunization?patient=${patientId}` },
    { type: 'Appointment', path: `/Appointment?patient=${patientId}` },
  ];

  for (const { type, path } of resourceFetches) {
    try {
      const bundle = await fhirGet(portalId, path, accessToken);
      const resources = extractResources(bundle);

      for (const resource of resources) {
        await upsertHealthGraphEntry({
          userId,
          resourceType: type,
          sourcePortal: portalId,
          fhirResourceId: resource.id,
          data: resource as unknown as Record<string, unknown>,
          isCanonical: false,
        });
        resourcesUpserted++;
      }
    } catch (err) {
      errors.push(`${type}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Conflict detection — compare medications across portals
  if (portalId !== 'cigna' && portalId !== 'google-fit') {
    try {
      conflictsDetected = await detectMedicationConflicts(userId, portalId);
    } catch (err) {
      errors.push(`Conflict detection: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  await updateLastSynced(userId, portalId);

  await logAuditEvent({
    userId,
    actor: 'portal-agent',
    action: 'SYNC_PORTAL',
    resource: 'HealthGraphEntry',
    portal: portalId,
    metadata: { resourcesUpserted, conflictsDetected, errors: errors.length > 0 ? errors : undefined },
  });

  return { portalId, resourcesUpserted, conflictsDetected, errors };
}

/**
 * Detects dosage conflicts for the same medication across different portals.
 * Only compares MedicationRequest resources; other resource types are additive.
 */
async function detectMedicationConflicts(userId: string, currentPortal: PortalId): Promise<number> {
  const allMeds = await getHealthGraph(userId, 'MedicationRequest');
  let conflictsFound = 0;

  // Group by medication name (normalize from FHIR coding display)
  const byMedName = new Map<string, typeof allMeds>();

  for (const entry of allMeds) {
    const medRequest = entry.data as unknown as FHIRMedicationRequest;
    const name = normalizeMedName(medRequest);
    if (!name) continue;

    if (!byMedName.has(name)) byMedName.set(name, []);
    byMedName.get(name)!.push(entry);
  }

  for (const [medName, entries] of byMedName) {
    if (entries.length < 2) continue;

    // Check for dose differences across portals
    const dosePairs = entries.map(e => ({
      portal: e.sourcePortal,
      dose: extractDose(e.data as unknown as FHIRMedicationRequest),
    }));

    const uniqueDoses = new Set(dosePairs.map(d => d.dose));
    if (uniqueDoses.size <= 1) continue; // No conflict

    // Conflict found — only create if one of the portals is the current one
    const currentPortalEntry = dosePairs.find(d => d.portal === currentPortal);
    const otherEntries = dosePairs.filter(d => d.portal !== currentPortal);

    if (!currentPortalEntry || otherEntries.length === 0) continue;

    for (const other of otherEntries) {
      if (currentPortalEntry.dose !== other.dose) {
        try {
          await createConflict({
            userId,
            resourceType: 'MedicationRequest',
            field: 'dosage',
            sourceAPortal: currentPortal,
            sourceAValue: { medicationName: medName, dose: currentPortalEntry.dose },
            sourceBPortal: other.portal,
            sourceBValue: { medicationName: medName, dose: other.dose },
          });
          conflictsFound++;
        } catch {
          // Conflict may already exist — ignore unique constraint errors
        }
      }
    }
  }

  return conflictsFound;
}

function normalizeMedName(med: FHIRMedicationRequest): string | null {
  const display = med.medicationCodeableConcept?.text
    ?? med.medicationCodeableConcept?.coding?.[0]?.display;
  if (!display) return null;
  return display.toLowerCase().replace(/\s*[\d.]+\s*mg.*/i, '').replace(/\s*\(.*?\)/, '').trim();
}

function extractDose(med: FHIRMedicationRequest): string {
  const dose = med.dosageInstruction?.[0]?.doseAndRate?.[0]?.doseQuantity;
  if (dose?.value && dose?.unit) return `${dose.value}${dose.unit}`;
  return med.dosageInstruction?.[0]?.text ?? 'unknown';
}
