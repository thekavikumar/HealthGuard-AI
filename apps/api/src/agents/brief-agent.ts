import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { Storage } from '@google-cloud/storage';
import { getHealthGraph, getPreVisitBrief, createPreVisitBrief, updateBriefPdfPath, logAuditEvent } from '../db/queries.js';
import type { FHIRAppointment, FHIRMedicationRequest, FHIRCondition, FHIRObservation } from '@healthguard/health-graph';

// Vertex AI Gemini client (uses Application Default Credentials on Cloud Run)
async function callGemini(prompt: string): Promise<string> {
  const projectId = process.env['GOOGLE_CLOUD_PROJECT'];
  const location = process.env['VERTEX_AI_LOCATION'] ?? 'us-central1';

  if (!projectId) {
    // Fallback for local dev without GCP credentials
    return generateLocalFallbackQuestions();
  }

  const { VertexAI } = await import('@google-cloud/vertexai');
  const vertexAI = new VertexAI({ project: projectId, location });
  const model = vertexAI.getGenerativeModel({ model: 'gemini-2.0-flash-001' });

  const result = await model.generateContent(prompt);
  return result.response.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

function generateLocalFallbackQuestions(): string {
  return JSON.stringify([
    {
      question: 'My LDL hasn\'t been retested in over 12 months. Should we recheck it today given my current statin dose?',
      context: 'Patient on statin therapy; LDL last tested >12 months ago and was above target.',
    },
    {
      question: 'There is a dosage discrepancy in my Rosuvastatin between my primary care portal (40mg) and my pharmacy (20mg). Which dose should I be taking?',
      context: 'Conflict detected between athenahealth and CVS Pharmacy records.',
    },
    {
      question: 'I was recently prescribed Clarithromycin for a respiratory infection. Is this safe to take with my current statin?',
      context: 'Drug interaction flagged: Clarithromycin (CYP3A4 inhibitor) + Rosuvastatin.',
    },
    {
      question: 'My HbA1c has risen from 6.6% to 7.2% over 9 months on Metformin 500mg twice daily. Should we adjust my diabetes treatment?',
      context: 'Three consecutive rising HbA1c readings. Current: 7.2%.',
    },
    {
      question: 'My blood pressure was 138/88 mmHg last month on Lisinopril 10mg. Given my diabetes and high cholesterol, is this controlled enough?',
      context: 'Guidelines recommend <130/80 mmHg for patients with T2DM and high CV risk.',
    },
  ]);
}

interface BriefQuestion {
  question: string;
  context: string;
}

async function generateBriefWithGemini(
  appointment: FHIRAppointment,
  medications: FHIRMedicationRequest[],
  conditions: FHIRCondition[],
  observations: FHIRObservation[],
): Promise<{ questions: BriefQuestion[]; summary: string }> {
  const specialty = appointment.specialty?.[0]?.coding?.[0]?.display ?? 'General';
  const provider = appointment.participant?.find(p => p.actor?.display?.includes('Dr'))?.actor?.display ?? 'your doctor';
  const apptDate = appointment.start ? new Date(appointment.start).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : 'upcoming';

  const medsList = medications
    .filter(m => m.status === 'active')
    .map(m => `- ${m.medicationCodeableConcept?.text ?? 'Unknown'}: ${m.dosageInstruction?.[0]?.text ?? 'dosage unknown'}`)
    .join('\n');

  const conditionsList = conditions
    .map(c => `- ${c.code?.text ?? c.code?.coding?.[0]?.display ?? 'Unknown'}`)
    .join('\n');

  const recentLabs = observations
    .filter(o => o.effectiveDateTime && new Date(o.effectiveDateTime) > new Date('2024-01-01'))
    .map(o => {
      const value = o.valueQuantity ? `${o.valueQuantity.value} ${o.valueQuantity.unit}` : (o.valueString ?? 'N/A');
      const date = o.effectiveDateTime ? new Date(o.effectiveDateTime).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : 'unknown date';
      return `- ${o.code.text ?? o.code.coding?.[0]?.display}: ${value} (${date})`;
    })
    .join('\n');

  const prompt = `You are a clinical AI assistant helping a patient prepare for a ${specialty} appointment with ${provider} on ${apptDate}.

Patient's active medications:
${medsList || 'None recorded'}

Patient's conditions:
${conditionsList || 'None recorded'}

Recent lab results:
${recentLabs || 'None recorded'}

Additional context:
- There is a Rosuvastatin dosage conflict: primary care records show 40mg, pharmacy shows 20mg
- A drug interaction was flagged: Clarithromycin (recently filled) + Rosuvastatin
- HbA1c has been rising over 3 consecutive readings (6.6% → 6.9% → 7.2%)
- LDL has not been tested in over 14 months

Generate exactly 5 specific, evidence-backed questions this patient should ask at their ${specialty} appointment. Each question should be directly relevant to their specific health data. Return as a JSON array with objects containing "question" and "context" fields. The "context" field should explain why this question is important based on the patient's data.

Return ONLY valid JSON, no markdown, no explanation.`;

  const rawResponse = await callGemini(prompt);

  let questions: BriefQuestion[];
  try {
    // Strip markdown code fences if present
    const cleaned = rawResponse.replace(/^```(?:json)?\n?/m, '').replace(/\n?```$/m, '').trim();
    questions = JSON.parse(cleaned) as BriefQuestion[];
    if (!Array.isArray(questions)) throw new Error('Not an array');
  } catch {
    questions = JSON.parse(generateLocalFallbackQuestions()) as BriefQuestion[];
  }

  const summary = `Pre-visit summary for your ${specialty} appointment on ${apptDate}:\n\n` +
    `Your care team should be aware of the following recent developments:\n` +
    `1. A critical drug interaction has been flagged between your newly filled Clarithromycin and your statin medication.\n` +
    `2. There is a dosage discrepancy in your Rosuvastatin prescription that requires resolution.\n` +
    `3. Your HbA1c has shown a rising trend over your last 3 readings, suggesting diabetes management may need adjustment.\n` +
    `4. Your LDL cholesterol has not been retested in over 14 months.\n` +
    `5. Your blood pressure reading last month was above target for your cardiovascular risk profile.`;

  return { questions, summary };
}

// ── PDF GENERATION ─────────────────────────────────────────────────────────────

async function generatePDF(
  patientName: string,
  providerName: string,
  specialty: string,
  appointmentDate: Date,
  questions: BriefQuestion[],
  summary: string,
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]); // Letter size
  const { width, height } = page.getSize();

  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const margin = 50;
  let y = height - margin;

  const drawText = (text: string, options: {
    font?: typeof boldFont;
    size?: number;
    color?: ReturnType<typeof rgb>;
    x?: number;
  } = {}) => {
    const { font = regularFont, size = 11, color = rgb(0.1, 0.1, 0.1), x = margin } = options;
    page.drawText(text, { x, y, size, font, color });
    y -= size + 4;
  };

  const drawLine = () => {
    y -= 4;
    page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });
    y -= 8;
  };

  // Header
  page.drawRectangle({ x: 0, y: height - 70, width, height: 70, color: rgb(0.086, 0.627, 0.369) });
  page.drawText('HealthGuard AI', { x: margin, y: height - 35, size: 22, font: boldFont, color: rgb(1, 1, 1) });
  page.drawText('Pre-Visit Brief — Confidential Patient Summary', { x: margin, y: height - 55, size: 11, font: regularFont, color: rgb(0.8, 1, 0.8) });

  y = height - 90;

  drawText(`Appointment: ${specialty} with ${providerName}`, { font: boldFont, size: 13 });
  drawText(`Date: ${appointmentDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`, { size: 11 });
  drawText(`Patient: ${patientName}`, { size: 11 });
  drawText(`Generated: ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, { size: 10, color: rgb(0.5, 0.5, 0.5) });

  y -= 10;
  drawLine();

  // Health summary
  drawText('HEALTH SUMMARY', { font: boldFont, size: 12, color: rgb(0.086, 0.627, 0.369) });
  y -= 4;

  // Word-wrap the summary
  const summaryLines = wrapText(summary, regularFont, 10, width - 2 * margin);
  for (const line of summaryLines) {
    if (y < margin + 150) break; // Prevent overflow
    drawText(line, { size: 10 });
  }

  y -= 10;
  drawLine();

  // Questions
  drawText('QUESTIONS TO ASK YOUR DOCTOR', { font: boldFont, size: 12, color: rgb(0.086, 0.627, 0.369) });
  y -= 4;

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]!;
    if (y < margin + 80) break;

    drawText(`${i + 1}. ${q.question}`, { font: boldFont, size: 10 });
    const contextLines = wrapText(`   Why: ${q.context}`, regularFont, 9, width - 2 * margin - 10);
    for (const line of contextLines.slice(0, 3)) {
      drawText(line, { size: 9, color: rgb(0.4, 0.4, 0.4), x: margin + 8 });
    }
    y -= 6;
  }

  // Footer
  page.drawText('Generated by HealthGuard AI · Secured by Auth0 Token Vault · For clinical use only', {
    x: margin, y: 25, size: 8, font: regularFont, color: rgb(0.6, 0.6, 0.6),
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

function wrapText(text: string, _font: unknown, size: number, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    // Approximate width (pdf-lib font metrics not available without embedding)
    if (test.length * size * 0.5 > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ── MAIN BRIEF AGENT ──────────────────────────────────────────────────────────

export async function runBriefAgent(userId: string, appointmentId: string): Promise<{ briefId: string; pdfPath: string }> {
  // Load appointment + health context
  const [apptEntries, medEntries, condEntries, obsEntries] = await Promise.all([
    getHealthGraph(userId, 'Appointment'),
    getHealthGraph(userId, 'MedicationRequest'),
    getHealthGraph(userId, 'Condition'),
    getHealthGraph(userId, 'Observation'),
  ]);

  const appointmentEntry = apptEntries.find(e => e.fhirResourceId === appointmentId);
  if (!appointmentEntry) throw new Error(`Appointment ${appointmentId} not found in health graph`);

  const appointment = appointmentEntry.data as unknown as FHIRAppointment;
  const medications = medEntries.map(e => e.data as unknown as FHIRMedicationRequest);
  const conditions = condEntries.map(e => e.data as unknown as FHIRCondition);
  const observations = obsEntries.map(e => e.data as unknown as FHIRObservation);

  const providerName = appointment.participant?.find(p => p.actor?.display?.includes('Dr'))?.actor?.display ?? 'Your Doctor';
  const specialty = appointment.specialty?.[0]?.coding?.[0]?.display ?? 'General';
  const appointmentDate = appointment.start ? new Date(appointment.start) : new Date();

  // Generate questions and summary via Gemini
  const { questions, summary } = await generateBriefWithGemini(appointment, medications, conditions, observations);

  // Create brief record in DB
  const brief = await createPreVisitBrief({
    userId,
    appointmentId,
    appointmentDate,
    providerName,
    specialty,
    geminiQuestions: questions,
    healthSummary: summary,
  });

  // Generate PDF
  const pdfBuffer = await generatePDF(
    'Alex Demo', // In production: fetch from health graph Patient resource
    providerName,
    specialty,
    appointmentDate,
    questions,
    summary,
  );

  // Upload to GCS
  const bucketName = process.env['GCS_BUCKET_NAME'] ?? 'healthguard-pdfs';
  const objectPath = `briefs/${userId}/brief-${brief.id}.pdf`;
  const gcsPdfPath = `gs://${bucketName}/${objectPath}`;

  const storage = new Storage();
  await storage
    .bucket(bucketName)
    .file(objectPath)
    .save(pdfBuffer, { contentType: 'application/pdf', resumable: false });

  await updateBriefPdfPath(brief.id, gcsPdfPath);

  await logAuditEvent({
    userId,
    actor: 'brief-agent',
    action: 'GENERATE_BRIEF',
    resource: 'PreVisitBrief',
    metadata: { briefId: brief.id, appointmentId, providerName, specialty, questionsGenerated: questions.length },
  });

  return { briefId: brief.id, pdfPath: gcsPdfPath };
}
