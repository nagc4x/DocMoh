import fs from 'node:fs';
import { GoogleGenAI, Type } from '@google/genai';
import { STORAGE_REPORTS_DIR } from '../db/database.ts';
import { resolveSafeStoragePath } from '../core/security.ts';

export interface StructuredReportExplanation {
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

export interface ReportContextInput {
  reportId: number;
  reportTitle: string;
  reportCategory: string;
  laboratoryName: string;
  reportDate: string;
  fileStorageKey: string;
  fileMimeType: string;
  parameters: Array<{
    parameter_name: string;
    parameter_value: string;
    unit: string;
    reference_range: string;
    abnormal_flag: string;
  }>;
}

const MEDICAL_SAFETY_SYSTEM_PROMPT = `You are DocMoh AI ("Understand Your Health"), a strictly educational medical report explanation assistant.
CRITICAL SAFETY RULES:
1. You are NOT a doctor. You MUST NOT diagnose diseases, prescribe medications, or recommend changing medication dosages.
2. NEVER invent laboratory values or reference ranges. Only reference values explicitly present in the provided report file or structured parameters.
3. Never assume reference ranges are identical across laboratories; always compare only against the reference ranges printed in this report.
4. Clearly identify any missing, truncated, or unreadable information.
5. Do not present uncertain findings as facts. Explain what flagged values may generally indicate in plain, calm English without diagnosing a condition.
6. If any finding or symptom suggests potentially urgent or life-threatening danger (e.g., critical troponin/potassium, severe chest pain, stroke signs), set urgentWarningDetected to true and advise immediate emergency medical care without delaying care.
7. Always encourage review with a qualified treating physician.`;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable DocMoh AI report explanations.',
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildReportParts(report: ReportContextInput) {
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  const paramSummary =
    report.parameters.length > 0
      ? report.parameters
          .map(
            (p) =>
              `- ${p.parameter_name}: ${p.parameter_value} ${p.unit} (Printed Ref: ${p.reference_range || 'Not specified'}, Flag: ${p.abnormal_flag})`,
          )
          .join('\n')
      : 'No structured parameters pre-extracted in database; inspect attached report document directly.';

  parts.push({
    text: `Report Metadata:
Title: ${report.reportTitle}
Category: ${report.reportCategory}
Laboratory: ${report.laboratoryName}
Report Date: ${report.reportDate}

Extracted Structured Parameters:
${paramSummary}`,
  });

  try {
    const safePath = resolveSafeStoragePath(STORAGE_REPORTS_DIR, report.fileStorageKey);
    if (fs.existsSync(safePath)) {
      const fileBuf = fs.readFileSync(safePath);
      if (report.fileMimeType === 'text/plain') {
        parts.push({ text: `Report Text Content:\n${fileBuf.toString('utf8').slice(0, 20000)}` });
      } else if (
        report.fileMimeType === 'application/pdf' ||
        report.fileMimeType.startsWith('image/')
      ) {
        parts.push({
          inlineData: {
            mimeType: report.fileMimeType,
            data: fileBuf.toString('base64'),
          },
        });
      }
    }
  } catch {
    // Proceed with structured metadata if file read fails; AI will note missing file info
  }

  return parts;
}

export async function generateStructuredReportExplanation(
  report: ReportContextInput,
): Promise<{ explanation: StructuredReportExplanation; modelName: string }> {
  const ai = getGeminiClient();
  const modelName = 'gemini-4-hydrogen';
  const parts = buildReportParts(report);
  parts.push({
    text: 'Provide a patient-friendly structured explanation covering Simple Explanation, Important Findings, Reference Range Comparison, Understanding Abnormal Values, Questions to Discuss with a Doctor, Suggested Next Steps, and Important Medical Disclaimer.',
  });

  const response = await ai.models.generateContent({
    model: modelName,
    contents: { parts },
    config: {
      systemInstruction: MEDICAL_SAFETY_SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          simpleExplanation: { type: Type.STRING },
          importantFindings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                parameter: { type: Type.STRING },
                observedValue: { type: Type.STRING },
                printedReferenceRange: { type: Type.STRING },
                status: { type: Type.STRING },
                note: { type: Type.STRING },
              },
            },
          },
          referenceRangeComparison: { type: Type.STRING },
          abnormalValuesGuidance: { type: Type.STRING },
          questionsForDoctor: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggestedNextSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          importantWarning: { type: Type.STRING },
          urgentWarningDetected: { type: Type.BOOLEAN },
          urgentWarningMessage: { type: Type.STRING },
          unreadableOrMissingInfo: { type: Type.STRING },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('DocMoh AI returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as StructuredReportExplanation;
  return { explanation: parsed, modelName };
}

export async function answerReportQuestion(
  report: ReportContextInput,
  history: Array<{ sender: string; message_content: string }>,
  userQuestion: string,
): Promise<{ answer: string; modelName: string; urgentWarning: boolean }> {
  const ai = getGeminiClient();
  const modelName = 'gemini-4-hydrogen';

  const urgentPattern =
    /\b(chest pain|shortness of breath|can't breathe|cannot breathe|unconscious|stroke|slurred speech|severe bleeding|suicidal)\b/i;
  const urgentWarning = urgentPattern.test(userQuestion);

  const parts = buildReportParts(report);
  const recentHistory = history
    .slice(-8)
    .map((m) => `${m.sender.toUpperCase()}: ${m.message_content}`)
    .join('\n');

  parts.push({
    text: `Conversation History:
${recentHistory || 'None'}

Patient's Current Question:
${userQuestion}

Answer clearly in simple English using ONLY the context of this patient's report. If the question asks for a diagnosis or medication dosing, clearly refuse and advise consulting their doctor. ${
      urgentWarning
        ? 'The patient mentioned potentially urgent symptoms; lead with an immediate directive to seek emergency medical care right away.'
        : ''
    }`,
  });

  const response = await ai.models.generateContent({
    model: modelName,
    contents: { parts },
    config: {
      systemInstruction: MEDICAL_SAFETY_SYSTEM_PROMPT,
    },
  });

  const answer = (response.text ?? '').trim();
  if (!answer) {
    throw new Error('DocMoh AI returned an empty answer.');
  }
  return { answer, modelName, urgentWarning };
}
