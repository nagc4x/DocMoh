import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Download, FileText, Search, Send, Sparkles, Trash2, Upload } from 'lucide-react';
import { DashboardShell } from '../../components/ui/DashboardShell';
import { StatusText } from '../../components/ui/StatusText';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { MedicalReport, ReportParameter, StructuredAiExplanation } from '../../types';

export const REPORT_CATEGORIES = [
  'Complete Blood Count (CBC)',
  'Blood Sugar',
  'Lipid Profile',
  'Liver Function Test',
  'Kidney Function Test',
  'Thyroid Test',
  'Urine Test',
  'X-ray',
  'MRI',
  'CT Scan',
  'ECG',
  'Ultrasound',
  'Other medical documents',
];

export function MedicalReportsPage() {
  const { pushToast } = useToast();
  const [reports, setReports] = useState<MedicalReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [showUpload, setShowUpload] = useState(false);

  // Upload form
  const [reportTitle, setReportTitle] = useState('');
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0]);
  const [laboratoryName, setLaboratoryName] = useState('');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  function loadReports() {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    apiFetch<{ reports: MedicalReport[] }>(`/reports?${params.toString()}`)
      .then((res) => setReports(res.reports))
      .catch(() => setReports([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadReports();
  }, [q, category]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      pushToast('Please select a PDF, image, or text report file.', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('reportTitle', reportTitle);
      fd.append('reportCategory', reportCategory);
      fd.append('laboratoryName', laboratoryName || 'Personal Upload');
      fd.append('reportDate', reportDate);
      fd.append('file', file);
      await apiFetch('/reports/upload', { method: 'POST', body: fd });
      pushToast('Medical document uploaded to your private vault.', 'success');
      setShowUpload(false);
      setReportTitle('');
      setFile(null);
      loadReports();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <DashboardShell title="Medical Reports" breadcrumb="Patient Portal / Reports">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search report title or lab..."
                aria-label="Search reports"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by report category"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1424] text-sm"
            >
              <option value="">All categories</option>
              {REPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>{showUpload ? 'Close Upload' : 'Upload Document'}</span>
          </button>
        </div>

        {showUpload && (
          <form
            onSubmit={handleUpload}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0D1424]/90 p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Upload Personal Medical Document</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="up-title" className="block text-xs font-medium mb-1">Report Title</label>
                <input id="up-title" required value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} placeholder="e.g. Annual Health Check CBC" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div>
                <label htmlFor="up-cat" className="block text-xs font-medium mb-1">Category</label>
                <select id="up-cat" value={reportCategory} onChange={(e) => setReportCategory(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm">
                  {REPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="up-lab" className="block text-xs font-medium mb-1">Laboratory / Clinic Name</label>
                <input id="up-lab" value={laboratoryName} onChange={(e) => setLaboratoryName(e.target.value)} placeholder="e.g. City Diagnostics" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div>
                <label htmlFor="up-date" className="block text-xs font-medium mb-1">Report Date</label>
                <input id="up-date" type="date" required value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="up-file" className="block text-xs font-medium mb-1">File (PDF, PNG, JPG, WebP, or TXT — Max 10 MB)</label>
                <input
                  id="up-file"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                  required
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="w-full text-sm text-slate-600 dark:text-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploading}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white"
              >
                {uploading ? 'Uploading...' : 'Save to Private Vault'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <SkeletonRows count={4} />
        ) : reports.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-8 h-8" />}
            title="No medical reports found"
            description="Upload a personal document or wait for your hospital laboratory to publish results."
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {reports.map((r) => (
              <Link
                key={r.id}
                to={`/app/patient/reports/${r.id}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-5 hover:border-blue-500/40 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">{r.report_category}</span>
                    <StatusText status={r.verification_status} />
                  </div>
                  <h3 className="mt-2 font-display text-base font-semibold">{r.report_title}</h3>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {r.laboratory_name} {r.hospital_name ? `· ${r.hospital_name}` : ''}
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-500 tabular-nums">{r.report_date}</span>
                  <span className="font-medium text-blue-600 dark:text-cyan-400">Open Viewer & AI →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

export function ReportViewerPage() {
  const { id } = useParams();
  const { pushToast } = useToast();
  const [report, setReport] = useState<MedicalReport | null>(null);
  const [parameters, setParameters] = useState<ReportParameter[]>([]);
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);

  // DocMoh AI state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [explanation, setExplanation] = useState<StructuredAiExplanation | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ sender: string; text: string }>>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [confirmDeleteAi, setConfirmDeleteAi] = useState(false);

  useEffect(() => {
    setLoading(true);
    setExplanation(null);
    setAiError('');
    setChatMessages([]);
    apiFetch<{
      report: MedicalReport;
      parameters: ReportParameter[];
      signedDownloadUrl: string;
    }>(`/reports/${id}`)
      .then((res) => {
        setReport(res.report);
        setParameters(res.parameters);
        setSignedUrl(res.signedDownloadUrl);
      })
      .catch((err) => {
        pushToast(err instanceof Error ? err.message : 'Unable to open report.', 'error');
        setReport(null);
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function handleExplainWithAi() {
    if (!report) return;
    setAiLoading(true);
    setAiError('');
    try {
      const res = await apiFetch<{
        sessionId: number;
        explanation: StructuredAiExplanation;
      }>(`/reports/${report.id}/explain`, { method: 'POST' });
      setSessionId(res.sessionId);
      setExplanation(res.explanation);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'DocMoh AI service unavailable.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleAskQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!report || !question.trim()) return;
    const qText = question.trim();
    setAsking(true);
    setAiError('');
    try {
      const res = await apiFetch<{
        sessionId: number;
        answer: string;
        urgentWarning: boolean;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ reportId: report.id, sessionId, message: qText }),
      });
      setSessionId(res.sessionId);
      setChatMessages((prev) => [
        ...prev,
        { sender: 'user', text: qText },
        { sender: 'assistant', text: res.answer },
      ]);
      setQuestion('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to send question.');
    } finally {
      setAsking(false);
    }
  }

  async function handleDeleteSession() {
    if (!sessionId) return;
    try {
      await apiFetch(`/ai/sessions/${sessionId}`, { method: 'DELETE' });
      setSessionId(null);
      setExplanation(null);
      setChatMessages([]);
      setConfirmDeleteAi(false);
      pushToast('AI conversation deleted.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete session.', 'error');
    }
  }

  return (
    <DashboardShell title={report?.report_title ?? 'Report Viewer'} breadcrumb="Patient Portal / Reports / Viewer">
      {loading ? (
        <SkeletonRows count={4} />
      ) : !report ? (
        <EmptyState title="Report unavailable" description="This medical report could not be loaded or you lack access." />
      ) : (
        <div className="space-y-8">
          {/* Header summary */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>{report.report_category}</span>
                <span aria-hidden="true">·</span>
                <span>{report.laboratory_name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{report.report_date}</span>
                <span aria-hidden="true">·</span>
                <StatusText status={report.verification_status} />
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold">{report.report_title}</h2>
              <div className="mt-1 text-xs text-slate-500">
                Patient: {report.patient_name} · Uploaded by: {report.uploaded_by_name ?? 'Staff'}
                {report.doctor_name ? ` · Associated Doctor: ${report.doctor_name}` : ''}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {signedUrl && (
                <a
                  href={signedUrl}
                  download
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Report</span>
                </a>
              )}
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleExplainWithAi}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>{aiLoading ? 'Analyzing Report...' : 'Explain with AI'}</span>
              </button>
            </div>
          </div>

          {/* Structured Lab Parameters Table */}
          {parameters.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 overflow-x-auto">
              <h3 className="font-display text-base font-semibold mb-4">Extracted Laboratory Parameters</h3>
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Parameter</th>
                    <th className="py-2.5 pr-4 font-medium">Result</th>
                    <th className="py-2.5 pr-4 font-medium">Printed Reference Range</th>
                    <th className="py-2.5 font-medium">Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {parameters.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-medium">{p.parameter_name}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums">
                        {p.parameter_value} {p.unit}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-500 tabular-nums">
                        {p.reference_range || '—'}
                      </td>
                      <td className="py-3">
                        <StatusText status={p.abnormal_flag} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Document Preview */}
          {signedUrl && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold">Clinical Document Preview</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Secured via short-lived signed access link ({report.file_mime_type})
                  </p>
                </div>
                {!report.file_mime_type.startsWith('image/') && (
                  <a
                    href={`${signedUrl}&inline=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Open Original PDF</span>
                  </a>
                )}
              </div>
              {report.file_mime_type.startsWith('image/') ? (
                <img
                  src={`${signedUrl}&inline=1`}
                  alt={report.report_title}
                  className="max-h-[480px] rounded-xl border border-slate-200 dark:border-slate-800 object-contain"
                />
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-5 font-mono text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  {report.clinical_text?.trim()
                    ? report.clinical_text
                    : 'Original PDF stored securely in private vault. Use "Download Report" or "Open Original PDF" above to inspect the full binary file.'}
                </div>
              )}
            </section>
          )}

          {/* DocMoh AI — Understand Your Health */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0D1424]/90 p-6 space-y-6 active-card-glow">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-cyan-500" />
                  <span>DocMoh AI — Understand Your Health</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Educational breakdown grounded strictly in this report. Never diagnoses or prescribes.
                </p>
              </div>
              {sessionId && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAi(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete AI Conversation</span>
                </button>
              )}
            </div>

            {aiError && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
                {aiError}
              </div>
            )}

            {explanation && (
              <div className="space-y-5 text-sm leading-relaxed">
                {explanation.urgentWarningDetected && (
                  <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 p-4 flex items-start gap-3 text-rose-700 dark:text-rose-200">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Seek Immediate Medical Attention</div>
                      <p className="mt-1 text-xs">{explanation.urgentWarningMessage}</p>
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400">A. Simple Explanation</h4>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{explanation.simpleExplanation}</p>
                </div>

                {explanation.importantFindings?.length > 0 && (
                  <div>
                    <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400 mb-2">B. Important Findings</h4>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {explanation.importantFindings.map((f, idx) => (
                        <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">{f.parameter}</span>
                            <span className="font-mono text-xs">{f.observedValue}</span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            Printed Ref: {f.printedReferenceRange} · {f.status}
                          </div>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{f.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-5">
                  <div>
                    <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400">C. Reference Range Comparison</h4>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{explanation.referenceRangeComparison}</p>
                  </div>
                  <div>
                    <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400">D. Understanding Abnormal Values</h4>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{explanation.abnormalValuesGuidance}</p>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-5">
                  <div>
                    <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400">E. What to Discuss With a Doctor</h4>
                    <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                      {explanation.questionsForDoctor?.map((qItem, i) => <li key={i}>{qItem}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h4 className="font-display font-semibold text-blue-600 dark:text-cyan-400">F. Suggested Next Steps</h4>
                    <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                      {explanation.suggestedNextSteps?.map((step, i) => <li key={i}>{step}</li>)}
                    </ul>
                  </div>
                </div>

                {explanation.unreadableOrMissingInfo && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Missing / Unreadable Notes: {explanation.unreadableOrMissingInfo}
                  </div>
                )}

                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                  <strong>G. Important Medical Disclaimer:</strong> {explanation.importantWarning}
                </div>
              </div>
            )}

            {/* Report-Scoped Follow-up Q&A */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Ask a follow-up question about this report (e.g. &ldquo;What does WBC count measure?&rdquo;)
              </div>
              {chatMessages.length > 0 && (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {chatMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl px-4 py-3 text-sm ${
                        m.sender === 'user'
                          ? 'bg-blue-600/10 dark:bg-blue-500/15 ml-8'
                          : 'bg-slate-100 dark:bg-[#070B14] mr-8'
                      }`}
                    >
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                        {m.sender === 'user' ? 'You' : 'DocMoh AI'}
                      </div>
                      <div className="whitespace-pre-wrap">{m.text}</div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAskQuestion} className="flex gap-2.5">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about a value, reference range, or question for your doctor..."
                  aria-label="Ask DocMoh AI about this report"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  <span>{asking ? 'Sending...' : 'Ask'}</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteAi}
        title="Delete AI Conversation?"
        description="This removes your DocMoh AI explanation and chat messages for this session. Your underlying medical report remains untouched."
        confirmLabel="Delete Session"
        destructive
        onConfirm={handleDeleteSession}
        onCancel={() => setConfirmDeleteAi(false)}
      />
    </DashboardShell>
  );
}

export function AiAssistantPage() {
  const [reports, setReports] = useState<MedicalReport[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ reports: MedicalReport[] }>('/patients/me/reports')
      .then((res) => {
        setReports(res.reports);
        if (res.reports.length > 0) setSelectedId(res.reports[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardShell title="DocMoh AI — Understand Your Health" breadcrumb="Patient Portal / DocMoh AI">
      {loading ? (
        <SkeletonRows count={3} />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-8 h-8" />}
          title="Upload or receive a report first"
          description="DocMoh AI analyzes your own uploaded or laboratory-verified medical reports."
          action={
            <Link to="/app/patient/reports" className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white">
              Go to Medical Reports
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0D1424]/85 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[240px]">
              <label htmlFor="ai-report-select" className="block text-xs font-medium text-slate-500 mb-1.5">
                Select Report to Analyze
              </label>
              <select
                id="ai-report-select"
                value={selectedId ?? ''}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070B14] text-sm"
              >
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.report_title} ({r.report_date})
                  </option>
                ))}
              </select>
            </div>
            {selectedId && (
              <Link
                to={`/app/patient/reports/${selectedId}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>Open Report & Explain with AI</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
