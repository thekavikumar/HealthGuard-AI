import { createAlert, getHealthGraph, getAlerts, logAuditEvent } from '../db/queries.js';
import type { FHIRMedicationRequest, FHIRObservation, FHIRImmunization } from '@healthguard/health-graph';

const OPENFDA_BASE = 'https://api.fda.gov/drug';

// ── DRUG INTERACTION CHECK ────────────────────────────────────────────────────

interface OpenFDAInteractionResult {
  results?: Array<{
    drug_interactions?: string[];
    openfda?: {
      brand_name?: string[];
      generic_name?: string[];
    };
  }>;
  error?: { message: string };
}

async function checkDrugInteractions(
  medications: FHIRMedicationRequest[],
): Promise<Array<{ drug1: string; drug2: string; detail: string }>> {
  const activeMeds = medications.filter(m => m.status === 'active');
  if (activeMeds.length < 2) return [];

  const interactions: Array<{ drug1: string; drug2: string; detail: string }> = [];

  for (const med of activeMeds) {
    const drugName = med.medicationCodeableConcept?.coding?.[0]?.display
      ?? med.medicationCodeableConcept?.text;
    if (!drugName) continue;

    // Query OpenFDA for this drug's known interactions
    const searchTerm = encodeURIComponent(drugName.split(' ')[0]!); // Use generic name
    try {
      const url = `${OPENFDA_BASE}/label.json?search=drug_interactions:"${searchTerm}"&limit=1`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HealthGuard-AI/1.0 (hackathon project)' },
      });

      if (!res.ok) continue;

      const data = await res.json() as OpenFDAInteractionResult;
      if (!data.results?.[0]?.drug_interactions) continue;

      const interactionText = data.results[0].drug_interactions.join(' ').toLowerCase();

      // Check if any other active medication appears in the interaction text
      for (const otherMed of activeMeds) {
        if (otherMed.id === med.id) continue;
        const otherName = otherMed.medicationCodeableConcept?.coding?.[0]?.display
          ?? otherMed.medicationCodeableConcept?.text ?? '';
        const otherGeneric = otherName.split(' ')[0]!.toLowerCase();

        if (interactionText.includes(otherGeneric)) {
          // Avoid duplicate pairs (A+B and B+A)
          const alreadyFound = interactions.some(
            i => (i.drug1 === drugName && i.drug2 === otherName) ||
                 (i.drug1 === otherName && i.drug2 === drugName),
          );
          if (!alreadyFound) {
            interactions.push({
              drug1: drugName,
              drug2: otherName,
              detail: `OpenFDA label for ${drugName} lists ${otherGeneric} as an interaction concern.`,
            });
          }
        }
      }
    } catch {
      // OpenFDA is non-critical — continue if unavailable
    }
  }

  return interactions;
}

// ── OVERDUE SCREENINGS ────────────────────────────────────────────────────────

interface ScreeningRule {
  name: string;
  description: (lastDate: string | null) => string;
  lastPerformed: string | null;
  dueCheck: (observations: FHIRObservation[]) => { overdue: boolean; lastDate: string | null };
}

function getScreeningRules(observations: FHIRObservation[]): ScreeningRule[] {
  const now = new Date('2026-03-27');

  // LDL check — should be tested every 6-12 months when on statins
  const ldlObs = observations
    .filter(o => o.code.coding?.some(c => c.code === '2089-1'))
    .sort((a, b) => new Date(b.effectiveDateTime!).getTime() - new Date(a.effectiveDateTime!).getTime());
  const lastLdl = ldlObs[0]?.effectiveDateTime ?? null;
  const ldlMonthsAgo = lastLdl
    ? (now.getTime() - new Date(lastLdl).getTime()) / (1000 * 60 * 60 * 24 * 30)
    : 999;

  return [
    {
      name: 'LDL Cholesterol',
      description: (lastDate) =>
        `Your last LDL test was ${lastDate ? new Date(lastDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'not on record'}. ` +
        `Guidelines recommend LDL monitoring every 6–12 months for patients on statins. ` +
        `Your upcoming cardiology appointment is a good time to request this test.`,
      lastPerformed: lastLdl,
      dueCheck: () => ({ overdue: ldlMonthsAgo > 12, lastDate: lastLdl }),
    },
  ];
}

// ── VACCINE GAP CHECK ─────────────────────────────────────────────────────────

interface VaccineRule {
  name: string;
  cvxCodes: string[];
  intervalYears: number;
  description: string;
}

const VACCINE_RULES: VaccineRule[] = [
  {
    name: 'Tdap (Tetanus, Diphtheria, Pertussis)',
    cvxCodes: ['115', '138'],
    intervalYears: 10,
    description: 'CDC recommends Tdap boosters every 10 years for adults.',
  },
  {
    name: 'Influenza (Flu Shot)',
    cvxCodes: ['141', '150', '158', '161'],
    intervalYears: 1,
    description: 'Annual flu vaccination is recommended for all adults.',
  },
];

function checkVaccineGaps(
  immunizations: FHIRImmunization[],
  now = new Date('2026-03-27'),
): Array<{ vaccineName: string; lastPerformed: string | null; description: string }> {
  const gaps: Array<{ vaccineName: string; lastPerformed: string | null; description: string }> = [];

  for (const rule of VACCINE_RULES) {
    const matching = immunizations
      .filter(imm =>
        imm.status === 'completed' &&
        imm.vaccineCode.coding?.some(c => rule.cvxCodes.includes(c.code ?? ''))
      )
      .sort((a, b) =>
        new Date(b.occurrenceDateTime!).getTime() - new Date(a.occurrenceDateTime!).getTime()
      );

    const lastImm = matching[0];
    const lastDate = lastImm?.occurrenceDateTime ?? null;

    if (!lastDate) {
      gaps.push({ vaccineName: rule.name, lastPerformed: null, description: `No ${rule.name} on record. ${rule.description}` });
      continue;
    }

    const yearsSince = (now.getTime() - new Date(lastDate).getTime()) / (1000 * 60 * 60 * 24 * 365);
    if (yearsSince >= rule.intervalYears) {
      gaps.push({
        vaccineName: rule.name,
        lastPerformed: lastDate,
        description: `Last ${rule.name} was ${Math.floor(yearsSince)} years ago. ${rule.description}`,
      });
    }
  }

  return gaps;
}

// ── LAB TREND ANALYSIS ────────────────────────────────────────────────────────

function checkLabTrends(
  observations: FHIRObservation[],
): Array<{ labName: string; trend: 'increasing' | 'decreasing'; description: string }> {
  const trends: Array<{ labName: string; trend: 'increasing' | 'decreasing'; description: string }> = [];

  // HbA1c trend — flag if rising more than 0.3 over 3+ readings
  const hba1c = observations
    .filter(o => o.code.coding?.some(c => c.code === '4548-4'))
    .filter(o => o.valueQuantity?.value !== undefined)
    .sort((a, b) => new Date(a.effectiveDateTime!).getTime() - new Date(b.effectiveDateTime!).getTime());

  if (hba1c.length >= 3) {
    const values = hba1c.map(o => o.valueQuantity!.value!);
    const first = values[0]!;
    const last = values[values.length - 1]!;
    const delta = last - first;

    if (delta > 0.3) {
      const dates = hba1c.map(o => new Date(o.effectiveDateTime!).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));
      trends.push({
        labName: 'HbA1c (Hemoglobin A1c)',
        trend: 'increasing',
        description:
          `Your HbA1c has risen from ${first}% (${dates[0]}) to ${last}% (${dates[dates.length - 1]}) ` +
          `over ${hba1c.length} readings — a ${delta.toFixed(1)}% increase. ` +
          `This rising trend suggests your diabetes management may need adjustment. ` +
          `Discuss with your doctor at your next visit.`,
      });
    }
  }

  return trends;
}

// ── MAIN ALERT AGENT ──────────────────────────────────────────────────────────

export interface AlertAgentResult {
  alertsCreated: number;
  drugInteractions: number;
  screeningGaps: number;
  vaccineGaps: number;
  labTrends: number;
}

export async function runAlertAgent(userId: string): Promise<AlertAgentResult> {
  const result: AlertAgentResult = {
    alertsCreated: 0,
    drugInteractions: 0,
    screeningGaps: 0,
    vaccineGaps: 0,
    labTrends: 0,
  };

  // Load health graph
  const [medEntries, obsEntries, immEntries] = await Promise.all([
    getHealthGraph(userId, 'MedicationRequest'),
    getHealthGraph(userId, 'Observation'),
    getHealthGraph(userId, 'Immunization'),
  ]);

  const medications = medEntries.map(e => e.data as unknown as FHIRMedicationRequest);
  const observations = obsEntries.map(e => e.data as unknown as FHIRObservation);
  const immunizations = immEntries.map(e => e.data as unknown as FHIRImmunization);

  // Get existing active alerts to avoid duplicates
  const existing = await getAlerts(userId, false);
  const existingTypes = new Set(existing.map(a => `${a.type}:${JSON.stringify((a.payload as Record<string, unknown>)['title'])}`));

  // ── Drug interactions ───────────────────────────────────────────────────────
  const interactions = await checkDrugInteractions(medications);

  for (const interaction of interactions) {
    const title = `Drug Interaction: ${interaction.drug1.split(' ')[0]} + ${interaction.drug2.split(' ')[0]}`;
    if (existingTypes.has(`drug-interaction:"${title}"`)) continue;

    await createAlert({
      userId,
      type: 'drug-interaction',
      severity: 'critical',
      payload: {
        title,
        description: interaction.detail,
        affectedMedications: [interaction.drug1, interaction.drug2],
        interactionDetail: interaction.detail,
      },
      stepUpRequired: true,
    });
    result.alertsCreated++;
    result.drugInteractions++;
  }

  // ── Overdue screenings ──────────────────────────────────────────────────────
  const screeningRules = getScreeningRules(observations);
  for (const rule of screeningRules) {
    const { overdue, lastDate } = rule.dueCheck(observations);
    if (!overdue) continue;

    const title = `${rule.name} Not Tested in 12+ Months`;
    if (existingTypes.has(`overdue-screening:"${title}"`)) continue;

    await createAlert({
      userId,
      type: 'overdue-screening',
      severity: 'warning',
      payload: {
        title,
        description: rule.description(lastDate),
        screeningType: rule.name,
        lastPerformed: lastDate ?? undefined,
      },
      stepUpRequired: false,
    });
    result.alertsCreated++;
    result.screeningGaps++;
  }

  // ── Vaccine gaps ────────────────────────────────────────────────────────────
  const vaccineGaps = checkVaccineGaps(immunizations);
  for (const gap of vaccineGaps) {
    const title = `${gap.vaccineName} Booster Overdue`;
    if (existingTypes.has(`vaccine-gap:"${title}"`)) continue;

    await createAlert({
      userId,
      type: 'vaccine-gap',
      severity: 'info',
      payload: {
        title,
        description: gap.description,
        vaccineName: gap.vaccineName,
        lastPerformed: gap.lastPerformed ?? undefined,
      },
      stepUpRequired: false,
    });
    result.alertsCreated++;
    result.vaccineGaps++;
  }

  // ── Lab trends ──────────────────────────────────────────────────────────────
  const labTrends = checkLabTrends(observations);
  for (const trend of labTrends) {
    const title = `${trend.labName} Rising Over 3 Consecutive Readings`;
    if (existingTypes.has(`lab-trend:"${title}"`)) continue;

    await createAlert({
      userId,
      type: 'lab-trend',
      severity: 'warning',
      payload: {
        title,
        description: trend.description,
        labName: trend.labName,
        trend: trend.trend,
      },
      stepUpRequired: false,
    });
    result.alertsCreated++;
    result.labTrends++;
  }

  await logAuditEvent({
    userId,
    actor: 'alert-agent',
    action: 'RUN_ALERT_CHECK',
    resource: 'Alert',
    metadata: result as unknown as Record<string, unknown>,
  });

  return result;
}
