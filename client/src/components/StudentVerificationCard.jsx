import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  approved: 'bg-[#E5EFEA] text-[#154233]',
  pending: 'bg-[#FEF3C7] text-[#A16207]',
  rejected: 'bg-[#FEE2E2] text-[#B91C1C]',
};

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
      <div className="bg-[#E5EFEA] border border-[#C3D8CD] text-[#154233] text-sm rounded-xl p-4 font-medium">
        Your BAIUST student identity is verified. You can search, book, and post rides across campus.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-[#16221D] rc-track">Student identity verification</h2>
        <p className="text-xs text-[#52615A] mt-0.5">
          Submit your university email and a link to your BAIUST student ID card to unlock RideCircle.
        </p>
      </div>

      {error && (
        <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-[#E5EFEA] border border-[#C3D8CD] text-[#154233] text-xs font-medium rounded-xl p-3">
          {success}
        </div>
      )}

      {!hasPending ? (
        <form onSubmit={handleSubmit} className="space-y-3 bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4">
          <div>
            <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
              BAIUST university email
            </label>
            <input
              type="email"
              value={universityEmail}
              onChange={(e) => setUniversityEmail(e.target.value)}
              placeholder="student@baiust.ac.bd"
              required
              className="rc-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
              Student ID card photo URL
            </label>
            <input
              type="url"
              value={idCardUrl}
              onChange={(e) => setIdCardUrl(e.target.value)}
              placeholder="https://... (Drive or image URL)"
              required
              className="rc-input"
            />
          </div>
          <button type="submit" disabled={loading} className="rc-btn-primary">
            {loading ? 'Submitting...' : 'Submit for verification'}
          </button>
        </form>
      ) : (
        <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-xs rounded-xl p-3.5">
          You have a pending verification request waiting for admin review.
        </div>
      )}

      {submissions.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#52615A] uppercase tracking-wide">
            Submission history
          </p>
          {submissions.map((s) => (
            <div key={s.id} className="border border-[#E2DFD5] rounded-2xl p-4 text-xs space-y-1.5 bg-white">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#16221D]">{s.university_email}</span>
                <span
                  className={`px-2 py-0.5 rounded-full uppercase font-semibold text-[11px] ${
                    STATUS_BADGE[s.status] || 'bg-[#EFECE4] text-[#52615A]'
                  }`}
                >
                  {s.status}
                </span>
              </div>
              <a
                href={s.id_card_doc_url}
                target="_blank"
                rel="noreferrer"
                className="text-[#154233] font-semibold hover:underline block truncate"
              >
                View submitted ID card ↗
              </a>
              {s.rejection_reason && (
                <p className="text-[#B91C1C]">Reason: {s.rejection_reason}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}