/**
 * Demo Account Seeder
 *
 * Populates the database with the pre-seeded demo state so judges can
 * experience the full HealthGuard AI demo immediately after login.
 *
 * Run with: pnpm --filter @healthguard/mock-portals seed
 *
 * State created:
 * - Demo user linked to Auth0 sub
 * - 3 portal connections (athenahealth, cvs-pharmacy, cigna)
 * - 1 unresolved medication conflict (Rosuvastatin 40mg vs 20mg)
 * - 1 critical drug interaction alert (Clarithromycin + Rosuvastatin)
 * - 1 vaccine gap alert (Tdap overdue)
 * - 1 lab trend alert (HbA1c rising over 3 readings)
 * - 1 pre-visit brief (cardiology appointment in 2 days)
 * - Audit log entries showing agent activity
 */

import postgres from 'postgres';

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgresql://healthguard:healthguard@localhost:5432/healthguard';

// Demo patient identifiers
const DEMO_USER_AUTH0_SUB = 'auth0|demo-patient-001';
const DEMO_USER_EMAIL = 'alex.demo@healthguard.ai';
const DEMO_USER_ID = '00000000-0000-0000-0000-000000000001';

// Vault connection IDs (simulate what Token Vault would return)
const VAULT_CONNECTIONS = {
  athenahealth: 'tv_conn_athena_demo_001',
  'cvs-pharmacy': 'tv_conn_cvs_demo_001',
  cigna: 'tv_conn_cigna_demo_001',
};

async function seed() {
  const sql = postgres(DATABASE_URL);

  try {
    console.log('🌱 Seeding demo account...');

    // ── USER ────────────────────────────────────────────────────────────────
    await sql`
      INSERT INTO users (id, auth0_sub, email, created_at)
      VALUES (
        ${DEMO_USER_ID},
        ${DEMO_USER_AUTH0_SUB},
        ${DEMO_USER_EMAIL},
        NOW() - INTERVAL '6 months'
      )
      ON CONFLICT (auth0_sub) DO UPDATE SET email = ${DEMO_USER_EMAIL}
    `;
    console.log('✓ Demo user created');

    // ── PORTAL CONNECTIONS ──────────────────────────────────────────────────
    const connections = [
      {
        id: '00000000-0000-0000-0001-000000000001',
        portalId: 'athenahealth',
        vaultConnectionId: VAULT_CONNECTIONS['athenahealth'],
        scopes: ['patient/Patient.read', 'patient/Condition.read', 'patient/MedicationRequest.read', 'patient/Observation.read', 'patient/Immunization.read', 'patient/Appointment.read'],
        lastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
      },
      {
        id: '00000000-0000-0000-0001-000000000002',
        portalId: 'cvs-pharmacy',
        vaultConnectionId: VAULT_CONNECTIONS['cvs-pharmacy'],
        scopes: ['rx-history:read', 'refill:read'],
        lastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
      {
        id: '00000000-0000-0000-0001-000000000003',
        portalId: 'cigna',
        vaultConnectionId: VAULT_CONNECTIONS['cigna'],
        scopes: ['coverage:read', 'claims:read', 'benefits:read'],
        lastSyncedAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
      },
    ];

    for (const conn of connections) {
      await sql`
        INSERT INTO portal_connections (id, user_id, portal_id, vault_connection_id, scopes, last_synced_at, status)
        VALUES (
          ${conn.id}, ${DEMO_USER_ID}, ${conn.portalId},
          ${conn.vaultConnectionId}, ${JSON.stringify(conn.scopes)},
          ${conn.lastSyncedAt.toISOString()}, 'active'
        )
        ON CONFLICT (id) DO UPDATE SET last_synced_at = ${conn.lastSyncedAt.toISOString()}
      `;
    }
    console.log('✓ Portal connections created (athenahealth, cvs-pharmacy, cigna)');

    // ── MEDICATION CONFLICT ─────────────────────────────────────────────────
    await sql`
      INSERT INTO conflicts (
        id, user_id, resource_type, field,
        source_a_portal, source_a_value,
        source_b_portal, source_b_value,
        resolved_at, resolution
      ) VALUES (
        '00000000-0000-0000-0002-000000000001',
        ${DEMO_USER_ID},
        'MedicationRequest',
        'dosage',
        'athenahealth',
        ${JSON.stringify({ medicationName: 'Rosuvastatin (Crestor)', dose: '40mg', resourceId: 'med-001-rosuvastatin-athenha' })},
        'cvs-pharmacy',
        ${JSON.stringify({ medicationName: 'Rosuvastatin (Crestor)', dose: '20mg', resourceId: 'med-004-rosuvastatin-cvs' })},
        NULL,
        NULL
      )
      ON CONFLICT (id) DO NOTHING
    `;
    console.log('✓ Rosuvastatin dosage conflict created (unresolved)');

    // ── ALERTS ───────────────────────────────────────────────────────────────
    const alerts = [
      {
        id: '00000000-0000-0000-0003-000000000001',
        type: 'drug-interaction',
        severity: 'critical',
        payload: {
          title: 'Critical Drug Interaction: Clarithromycin + Rosuvastatin',
          description: 'Clarithromycin (filled 2 days ago at CVS) inhibits CYP3A4, which can significantly increase Rosuvastatin blood levels. This raises the risk of myopathy and rhabdomyolysis (serious muscle breakdown). Contact your prescribing physician before taking both medications.',
          affectedMedications: ['Clarithromycin (Biaxin) 500mg', 'Rosuvastatin (Crestor)'],
          interactionDetail: 'CYP3A4 inhibition → increased statin plasma concentration → myopathy/rhabdomyolysis risk. FDA severity: Major. OpenFDA interaction data confirmed.',
        },
        stepUpRequired: true,
      },
      {
        id: '00000000-0000-0000-0003-000000000002',
        type: 'lab-trend',
        severity: 'warning',
        payload: {
          title: 'HbA1c Rising Over 3 Consecutive Readings',
          description: 'Your HbA1c has increased from 6.6% (June 2024) → 6.9% (September 2024) → 7.2% (January 2025). This rising trend suggests your current diabetes management may need adjustment. Discuss with your doctor at your next visit.',
          labName: 'HbA1c (Hemoglobin A1c)',
          trend: 'increasing',
        },
        stepUpRequired: false,
      },
      {
        id: '00000000-0000-0000-0003-000000000003',
        type: 'vaccine-gap',
        severity: 'info',
        payload: {
          title: 'Tdap Booster Overdue',
          description: 'Your last Tdap vaccine was in April 2014 — nearly 12 years ago. CDC guidelines recommend Tdap boosters every 10 years for adults. Ask about this at your next appointment.',
          vaccineName: 'Tdap (Tetanus, Diphtheria, Pertussis)',
          lastPerformed: '2014-04-22',
        },
        stepUpRequired: false,
      },
      {
        id: '00000000-0000-0000-0003-000000000004',
        type: 'overdue-screening',
        severity: 'warning',
        payload: {
          title: 'LDL Cholesterol Not Tested in 14+ Months',
          description: 'Your last LDL test was November 2023 (118 mg/dL — above 100 mg/dL target). You are on Rosuvastatin 40mg. Current guidelines recommend LDL monitoring every 6-12 months for patients on statins. Your upcoming cardiology appointment is a good opportunity to request this.',
          screeningType: 'LDL Cholesterol',
          lastPerformed: '2023-11-20',
        },
        stepUpRequired: false,
      },
    ];

    for (const alert of alerts) {
      await sql`
        INSERT INTO alerts (id, user_id, type, severity, payload, acknowledged_at, step_up_required)
        VALUES (
          ${alert.id}, ${DEMO_USER_ID}, ${alert.type}, ${alert.severity},
          ${JSON.stringify(alert.payload)}, NULL, ${alert.stepUpRequired}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
    console.log('✓ 4 alerts created (1 critical drug interaction, 1 lab trend, 1 vaccine gap, 1 screening)');

    // ── PRE-VISIT BRIEF ───────────────────────────────────────────────────────
    const appointmentDate = new Date('2026-03-29T10:00:00');
    const geminiQuestions = [
      {
        question: 'My LDL hasn\'t been retested in 14 months and I\'m on Rosuvastatin. Should we retest today, and is my current dose still appropriate given the weight change?',
        context: 'Last LDL: 118 mg/dL (Nov 2023) — above 100 mg/dL target. Currently on Rosuvastatin (dose unclear — conflict between 20mg at CVS and 40mg at athenahealth).',
      },
      {
        question: 'There\'s a discrepancy in my records — athenahealth shows Rosuvastatin 40mg but my CVS prescription was filled as 20mg. Which dose is correct?',
        context: 'Active conflict detected between portal records for Rosuvastatin dosage.',
      },
      {
        question: 'I was just prescribed Clarithromycin 500mg by urgent care for a respiratory infection. I\'ve been flagged for a drug interaction with my statin — what should I do?',
        context: 'Critical interaction: Clarithromycin (CYP3A4 inhibitor) + Rosuvastatin. Filled 2 days ago at CVS.',
      },
      {
        question: 'My HbA1c has risen from 6.6% to 7.2% over the past 9 months despite being on Metformin 500mg twice daily. Should we consider adjusting my diabetes treatment?',
        context: 'Three consecutive rising HbA1c readings: 6.6% → 6.9% → 7.2%. Current BP: 138/88 mmHg.',
      },
      {
        question: 'My blood pressure reading last month was 138/88 mmHg on Lisinopril 10mg. Is my current antihypertensive dosage adequate for my cardiovascular risk profile?',
        context: 'Stage 1 hypertension with T2DM and hyperlipidemia — higher CV risk category requiring more aggressive BP targets (<130/80).',
      },
    ];

    await sql`
      INSERT INTO pre_visit_briefs (
        id, user_id, appointment_id, appointment_date,
        provider_name, specialty, generated_at,
        gcs_pdf_path, gemini_questions, health_summary
      ) VALUES (
        '00000000-0000-0000-0004-000000000001',
        ${DEMO_USER_ID},
        'appt-001-cardiology',
        ${appointmentDate.toISOString()},
        'Dr. Sarah Chen, MD',
        'Cardiology',
        NOW(),
        'gs://healthguard-pdfs/briefs/demo-patient-001/brief-appt-001-cardiology.pdf',
        ${JSON.stringify(geminiQuestions)},
        'Since your last cardiology visit, three significant developments require discussion: (1) A critical drug interaction between your newly filled Clarithromycin and Rosuvastatin requires immediate attention. (2) Your HbA1c has risen over 3 consecutive readings, suggesting diabetes control may need adjustment. (3) A dosage discrepancy in your Rosuvastatin prescription between your primary care portal and pharmacy records needs resolution. Your blood pressure remains above target at 138/88 mmHg on current therapy.'
      )
      ON CONFLICT (id) DO NOTHING
    `;
    console.log('✓ Pre-visit brief created for cardiology appointment (2026-03-29)');

    // ── AUDIT LOG ─────────────────────────────────────────────────────────────
    const auditEntries = [
      { actor: 'portal-agent', action: 'SYNC_PORTAL', resource: 'MedicationRequest', portal: 'athenahealth', metadata: { recordsProcessed: 3, conflictsDetected: 1 } },
      { actor: 'portal-agent', action: 'SYNC_PORTAL', resource: 'Observation', portal: 'athenahealth', metadata: { recordsProcessed: 5 } },
      { actor: 'portal-agent', action: 'SYNC_PORTAL', resource: 'MedicationRequest', portal: 'cvs-pharmacy', metadata: { recordsProcessed: 4, conflictsDetected: 1, newDrugsDetected: ['clarithromycin'] } },
      { actor: 'alert-agent', action: 'DRUG_INTERACTION_CHECK', resource: 'Alert', portal: 'cvs-pharmacy', metadata: { drugsChecked: 4, interactionsFound: 1, severity: 'critical' } },
      { actor: 'brief-agent', action: 'GENERATE_BRIEF', resource: 'PreVisitBrief', portal: 'athenahealth', metadata: { appointmentId: 'appt-001-cardiology', questionsGenerated: 5 } },
      { actor: 'portal-agent', action: 'SYNC_PORTAL', resource: 'Coverage', portal: 'cigna', metadata: { recordsProcessed: 1 } },
    ];

    for (let i = 0; i < auditEntries.length; i++) {
      const entry = auditEntries[i]!;
      const hoursAgo = (auditEntries.length - i) * 0.4; // Stagger timestamps
      await sql`
        INSERT INTO audit_log (id, user_id, actor, action, resource, portal, metadata, created_at)
        VALUES (
          ${`00000000-0000-0000-0005-00000000000${i + 1}`},
          ${DEMO_USER_ID},
          ${entry.actor},
          ${entry.action},
          ${entry.resource},
          ${entry.portal},
          ${JSON.stringify(entry.metadata)},
          NOW() - (${hoursAgo} || ' hours')::INTERVAL
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
    console.log('✓ Audit log populated (6 agent action entries)');

    console.log('\n✅ Demo account seeded successfully!');
    console.log(`   User: ${DEMO_USER_EMAIL}`);
    console.log(`   Auth0 sub: ${DEMO_USER_AUTH0_SUB}`);
    console.log(`   Portals connected: athenahealth, cvs-pharmacy, cigna`);
    console.log(`   Unresolved conflicts: 1 (Rosuvastatin dosage)`);
    console.log(`   Active alerts: 4 (1 critical, 2 warning, 1 info)`);
    console.log(`   Pre-visit briefs: 1 (cardiology, 2026-03-29)`);

  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

seed();
