import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function StudentVerificationCard({ profile }) {
  const [submissions, setSubmissions] = useState([]);
  const [universityEmail, setUniversityEmail] = useState(profile.email || '');
  const [idCardUrl, setIdCardUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadSubmissions() {
    try {
      const data = await apiFetch('/verifications/student/me');
      setSubmissions(data.submissions || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadSubmissions();
  }, []);

  const hasPending = submissions.some((s) => s.status === 'pending');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await apiFetch('/verifications/student', {
        method: 'POST',
        body: JSON.stringify({
          university_email: universityEmail,
          id_card_doc_url: idCardUrl,
        }),
      });
      setSuccess('Submitted! An admin will review your BAIUST ID soon.');
      setIdCardUrl('');
      await loadSubmissions();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (profile.verification_status === 'approved') {
    return (
      <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm rounded-xl p-4">
        Your BAIUST student identity is verified. You are ready to use RideCircle!
      </div>
    );
  }

  return (
    <div className="border-t border-slate-100 pt-4 space-y-4">
      <h2 className="text-sm font-semibold text-slate-900">Student Identity Verification</h2>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg p-3">
          {success}
        </div>
      )}

      {!hasPending ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="email"
            value={universityEmail}
            onChange={(e) => setUniversityEmail(e.target.value)}
            placeholder="BAIUST university email"
            required
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <input
            type="url"
            value={idCardUrl}
            onChange={(e) => setIdCardUrl(e.target.value)}
            placeholder="Link to student ID card photo (e.g. Drive / image URL)"
            required
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Submitting...' : 'Submit for verification'}
          </button>
        </form>
      ) : (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-lg p-3">
          You have a pending verification request waiting for admin review.
        </div>
      )}

      {submissions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 uppercase">Submission history</p>
          {submissions.map((s) => (
            <div key={s.id} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="font-medium text-slate-800">{s.university_email}</span>
                <span className="uppercase font-semibold text-slate-600">{s.status}</span>
              </div>
              <a
                href={s.id_card_doc_url}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-700 hover:underline block truncate"
              >
                {s.id_card_doc_url}
              </a>
              {s.rejection_reason && (
                <p className="text-red-600">Reason: {s.rejection_reason}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}