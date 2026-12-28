import { ValidationError } from '../../shared/errors.js';

export function answerQualityQuestion(projectId: string, question: string,
  requirements: Array<{ id: string; title: string; approvalStatus: string }>,
  plans: Array<{ requirementId: string; status: string }>,
  runs: Array<{ id: string; status: string; createdAt: number }>) {
  if (typeof question !== 'string' || !question.trim() || question.length > 1000) throw new ValidationError('A question is required.');
  const base = '/api/projects/' + encodeURIComponent(projectId);
  if (/coverage|uncovered|without|missing/i.test(question)) {
    const covered = new Set(plans.filter(p => p.status === 'Ready').map(p => p.requirementId));
    const gaps = requirements.filter(r => r.approvalStatus === 'Approved' && !covered.has(r.id));
    return { intent:'coverage', answer: gaps.length + ' approved requirements have no ready execution plan.',
      evidence: gaps.map(r => ({ id:r.id, title:r.title, link:base + '/requirements/' + encodeURIComponent(r.id) })) };
  }
  if (/fail|release|summary|quality|execution|run/i.test(question)) {
    const recent = [...runs].sort((a,b) => b.createdAt-a.createdAt).slice(0,10);
    const failed = recent.filter(r => r.status === 'Failed').length;
    return { intent:'execution', answer: failed + ' of the latest ' + recent.length + ' runs failed.',
      evidence: recent.map(r => ({ id:r.id, status:r.status, link:base + '/executions/' + encodeURIComponent(r.id) })) };
  }
  return { intent:'unsupported', answer:'Ask about requirement coverage or recent execution results.', evidence:[] };
}
