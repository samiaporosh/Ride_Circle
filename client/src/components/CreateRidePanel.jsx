import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const EMPTY = {
  start_location: '',
  destination: '',
  stops_text: '',
  departure_date: '',
  departure_time: '',
  instructions: '',
  vehicle_id: '',
  total_seats: 1,
  fare_per_seat: '',
  seats_needed: 1,
};

export default function CreateRidePanel({ profile, onCreated }) {
  const [postType, setPostType] = useState(null); // null | 'passenger' | 'driver'
  const [form, setForm] = useState(EMPTY);
  const [isApprovedDriver, setIsApprovedDriver] = useState(false);
  const [approvedVehicles, setApprovedVehicles] = useState([]);
  const [eligibilityError, setEligibilityError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([apiFetch('/drivers/verification/me'), apiFetch('/drivers/vehicles/me')])
      .then(([dv, vh]) => {
        setIsApprovedDriver(Boolean(dv.is_approved_driver));
        setApprovedVehicles((vh.vehicles || []).filter((v) => v.approval_status === 'approved'));
      })
      .catch((err) => setEligibilityError(err.message));
  }, []);

  if (profile.role !== 'admin' && profile.verification_status !== 'approved') {
    return (
      <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-sm rounded-xl p-4">
        Complete student identity verification first before creating ride posts.
      </div>
    );
  }

  function update(e) {
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
  }

  const canPostAsDriver = isApprovedDriver && approvedVehicles.length > 0;
  const selectedVehicle = approvedVehicles.find((v) => String(v.id) === String(form.vehicle_id));
  const stopPills = [
    form.start_location.trim() || 'Start',
    ...form.stops_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    form.destination.trim() || 'Destination',
  ];

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const payload = {
        post_type: postType,
        start_location: form.start_location,
        destination: form.destination,
        stops: form.stops_text,
        departure_date: form.departure_date,
        departure_time: form.departure_time,
        instructions: form.instructions,
      };
      if (postType === 'driver') {
        payload.vehicle_id = Number(form.vehicle_id);
        payload.total_seats = Number(form.total_seats);
        payload.fare_per_seat = Number(form.fare_per_seat);
      } else {
        payload.seats_needed = Number(form.seats_needed);
      }

      await apiFetch('/rides', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSuccess(
        postType === 'driver'
          ? 'Driver ride offer published!'
          : 'Passenger ride request published!'
      );
      setForm(EMPTY);
      if (onCreated) onCreated(postType);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-xl font-bold text-[#16221D] rc-track">
          How would you like to post this ride?
        </h2>
        <p className="text-xs text-[#52615A]">
          Your account works both ways—pick a role for this post only.
        </p>
      </div>

      {/* Role Cards */}
      <div className="grid sm:grid-cols-2 gap-4">
        {[
          {
            key: 'passenger',
            title: 'Post as Passenger',
            desc: 'I need transportation and want fellow students with open seats to pick me up.',
            iconBg: 'bg-[#E5EFEA] text-[#154233]',
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="8" r="4" />
                <path d="M5 20a7 7 0 0 1 14 0" />
              </svg>
            ),
          },
          {
            key: 'driver',
            title: 'Post as Driver',
            desc: 'I have an approved vehicle and want to share open seats and split fuel costs.',
            iconBg: 'bg-[#EFECE4] text-[#16221D]',
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 17h14M6 12l2-5h8l2 5" />
                <rect x="4" y="12" width="16" height="5" rx="2" />
                <circle cx="7.5" cy="17.5" r="1.5" />
                <circle cx="16.5" cy="17.5" r="1.5" />
              </svg>
            ),
          },
        ].map((card) => {
          const selected = postType === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setPostType(card.key);
                setError('');
                setSuccess('');
              }}
              className={`text-left p-5 rounded-2xl border-2 transition cursor-pointer ${
                selected
                  ? 'border-[#154233] bg-[#FAFBF9]'
                  : 'border-[#E2DFD5] bg-white hover:border-[#CEC9BA]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                  {card.icon}
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition ${
                    selected
                      ? 'border-[#154233] bg-[#154233] text-white'
                      : 'border-[#CEC9BA] bg-transparent'
                  }`}
                >
                  {selected && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
              </div>
              <p className="font-bold text-[#16221D] text-base mt-4">{card.title}</p>
              <p className="text-xs text-[#52615A] mt-1 leading-relaxed">{card.desc}</p>
            </button>
          );
        })}
      </div>

      {eligibilityError && (
        <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
          {eligibilityError}
        </div>
      )}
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

      {postType === 'driver' && !canPostAsDriver && (
        <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-xs rounded-2xl p-4 space-y-1">
          <p className="font-semibold text-sm">You can’t publish a Driver Post yet.</p>
          <p>
            Driver status: <strong>{isApprovedDriver ? 'Approved' : 'Not approved'}</strong> ·
            Approved vehicles: <strong>{approvedVehicles.length}</strong>
          </p>
          <p>
            Go to the <strong>Drivers & Vehicles</strong> tab to complete approval first.
          </p>
        </div>
      )}

      {postType && (postType === 'passenger' || canPostAsDriver) && (
        <form onSubmit={handleSubmit} className="space-y-4 border-t border-[#ECE9DF] pt-5 fade-in">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                {postType === 'driver' ? 'Starting location' : 'Pickup location'}
              </label>
              <input
                name="start_location"
                value={form.start_location}
                onChange={update}
                placeholder="e.g. Kandirpar"
                required
                className="rc-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">Destination</label>
              <input
                name="destination"
                value={form.destination}
                onChange={update}
                placeholder="e.g. BAIUST Campus"
                required
                className="rc-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
              Intermediate stops (comma-separated, optional)
            </label>
            <input
              name="stops_text"
              value={form.stops_text}
              onChange={update}
              placeholder="e.g. Tomsom Bridge, Kotbari"
              className="rc-input"
            />
            <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs">
              {stopPills.map((stop, i) => (
                <span key={`${stop}-${i}`} className="inline-flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-md ${
                      i === 0 || i === stopPills.length - 1
                        ? 'bg-[#E5EFEA] text-[#154233] font-semibold'
                        : 'bg-[#EFECE4] text-[#52615A]'
                    }`}
                  >
                    {stop}
                  </span>
                  {i < stopPills.length - 1 && <span className="text-[#9CA7A1]">→</span>}
                </span>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">Departure date</label>
              <input
                type="date"
                name="departure_date"
                value={form.departure_date}
                onChange={update}
                required
                className="rc-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">Departure time</label>
              <input
                type="time"
                name="departure_time"
                value={form.departure_time}
                onChange={update}
                required
                className="rc-input"
              />
            </div>
          </div>

          {postType === 'driver' ? (
            <div className="grid sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Approved vehicle
                </label>
                <select
                  name="vehicle_id"
                  value={form.vehicle_id}
                  onChange={update}
                  required
                  className="rc-input bg-white"
                >
                  <option value="">Select vehicle</option>
                  {approvedVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.model} ({v.seat_capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Available seats
                </label>
                <input
                  type="number"
                  name="total_seats"
                  min="1"
                  max={selectedVehicle?.seat_capacity || 20}
                  value={form.total_seats}
                  onChange={update}
                  required
                  className="rc-input tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Fare per seat (৳)
                </label>
                <input
                  type="number"
                  name="fare_per_seat"
                  min="0"
                  step="0.01"
                  value={form.fare_per_seat}
                  onChange={update}
                  placeholder="60"
                  required
                  className="rc-input tabular"
                />
              </div>
            </div>
          ) : (
            <div className="sm:w-48">
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">Seats needed</label>
              <input
                type="number"
                name="seats_needed"
                min="1"
                max="10"
                value={form.seats_needed}
                onChange={update}
                required
                className="rc-input tabular"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
              Additional instructions (optional)
            </label>
            <textarea
              name="instructions"
              value={form.instructions}
              onChange={update}
              rows={2}
              placeholder="e.g. helmet provided, leaving sharp from Town Hall gate"
              className="rc-input"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={submitting} className="rc-btn-primary px-6">
              {submitting
                ? 'Publishing...'
                : postType === 'driver'
                ? 'Publish Driver Post'
                : 'Publish Passenger Post'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}