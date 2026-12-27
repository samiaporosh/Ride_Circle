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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([apiFetch('/drivers/verification/me'), apiFetch('/drivers/vehicles/me')])
      .then(([dv, vh]) => {
        setIsApprovedDriver(Boolean(dv.is_approved_driver));
        setApprovedVehicles((vh.vehicles || []).filter((v) => v.approval_status === 'approved'));
      })
      .catch(() => {});
  }, []);

  if (profile.role !== 'admin' && profile.verification_status !== 'approved') {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-4">
        Complete student identity verification first before creating ride posts.
      </div>
    );
  }

  function update(e) {
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
  }

  const canPostAsDriver = isApprovedDriver && approvedVehicles.length > 0;
  const selectedVehicle = approvedVehicles.find((v) => String(v.id) === String(form.vehicle_id));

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
    <div className="space-y-5">
      <div className="text-center space-y-1">
        <h2 className="text-base font-bold text-slate-900">How would you like to post this ride?</h2>
        <p className="text-xs text-slate-500">Choose your role for this post only—you can switch any time.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => { setPostType('passenger'); setError(''); setSuccess(''); }}
          className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
            postType === 'passenger'
              ? 'border-emerald-600 bg-emerald-50'
              : 'border-slate-200 hover:border-slate-300 bg-white'
          }`}
        >
          <p className="font-bold text-slate-900 text-sm">Post as Passenger</p>
          <p className="text-xs text-slate-600 mt-1">
            I need a ride and want fellow students to offer available seats.
          </p>
        </button>

        <button
          type="button"
          onClick={() => { setPostType('driver'); setError(''); setSuccess(''); }}
          className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
            postType === 'driver'
              ? 'border-slate-900 bg-slate-50'
              : 'border-slate-200 hover:border-slate-300 bg-white'
          }`}
        >
          <p className="font-bold text-slate-900 text-sm">Post as Driver</p>
          <p className="text-xs text-slate-600 mt-1">
            I have an approved vehicle and want to share open seats.
          </p>
        </button>
      </div>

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

      {postType === 'driver' && !canPostAsDriver && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-xl p-4 space-y-1">
          <p className="font-semibold">You can’t publish a Driver Post yet.</p>
          <p>
            Driver status: <strong>{isApprovedDriver ? 'Approved' : 'Not approved'}</strong> •
            Approved vehicles: <strong>{approvedVehicles.length}</strong>
          </p>
          <p>Go to the <strong>Drivers & Vehicles</strong> tab to complete approval first.</p>
        </div>
      )}

      {postType && (postType === 'passenger' || canPostAsDriver) && (
        <form onSubmit={handleSubmit} className="space-y-3 border-t border-slate-100 pt-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              name="start_location"
              value={form.start_location}
              onChange={update}
              placeholder={postType === 'driver' ? 'Starting location (e.g. Kandirpar)' : 'Pickup location'}
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              name="destination"
              value={form.destination}
              onChange={update}
              placeholder="Destination (e.g. BAIUST Campus)"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <input
            name="stops_text"
            value={form.stops_text}
            onChange={update}
            placeholder="Intermediate stops in order, comma-separated (optional, e.g. Tomsom Bridge, Kotbari)"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="date"
              name="departure_date"
              value={form.departure_date}
              onChange={update}
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              type="time"
              name="departure_time"
              value={form.departure_time}
              onChange={update}
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          {postType === 'driver' ? (
            <div className="grid sm:grid-cols-3 gap-3">
              <select
                name="vehicle_id"
                value={form.vehicle_id}
                onChange={update}
                required
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="">Select vehicle</option>
                {approvedVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.model} ({v.seat_capacity} seats)
                  </option>
                ))}
              </select>
              <input
                type="number"
                name="total_seats"
                min="1"
                max={selectedVehicle?.seat_capacity || 20}
                value={form.total_seats}
                onChange={update}
                placeholder="Available seats"
                required
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <input
                type="number"
                name="fare_per_seat"
                min="0"
                step="0.01"
                value={form.fare_per_seat}
                onChange={update}
                placeholder="Fare per seat (৳)"
                required
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          ) : (
            <input
              type="number"
              name="seats_needed"
              min="1"
              max="10"
              value={form.seats_needed}
              onChange={update}
              placeholder="Seats needed"
              required
              className="w-full sm:w-48 px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          )}

          <textarea
            name="instructions"
            value={form.instructions}
            onChange={update}
            rows={2}
            placeholder="Additional instructions (optional, e.g. helmet provided, call before departure)"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />

          <button
            type="submit"
            disabled={submitting}
            className={`px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50 cursor-pointer ${
              postType === 'driver'
                ? 'bg-slate-900 hover:bg-slate-800'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {submitting
              ? 'Publishing...'
              : postType === 'driver'
              ? 'Publish Driver Post'
              : 'Publish Passenger Post'}
          </button>
        </form>
      )}
    </div>
  );
}