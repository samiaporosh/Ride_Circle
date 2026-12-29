import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const EMPTY_FILTERS = {
  from: '',
  to: '',
  stop: '',
  date: '',
  min_seats: '',
  vehicle_type_id: '',
  max_fare: '',
};

const STATUS_BADGE = {
  active: 'bg-[#E5EFEA] text-[#154233]',
  inactive: 'bg-[#EFECE4] text-[#52615A]',
  started: 'bg-[#E0F2FE] text-[#0369A1]',
  completed: 'bg-[#E0F2FE] text-[#0369A1]',
  cancelled: 'bg-[#FEE2E2] text-[#B91C1C]',
};

function BookingModal({ ride, profile, onClose, onBooked }) {
  const [seats, setSeats] = useState(1);
  const [passengers, setPassengers] = useState([
    { passenger_name: profile.full_name || '', pickup_stop: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function setSeatCount(nextCount) {
    const count = Math.max(1, Math.min(nextCount, ride.available_seats));
    setSeats(count);
    setPassengers((prev) => {
      const next = [...prev];
      while (next.length < count) next.push({ passenger_name: '', pickup_stop: '' });
      return next.slice(0, count);
    });
  }

  function updatePassenger(index, field, value) {
    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          ride_offer_id: ride.id,
          seats_booked: seats,
          passengers,
        }),
      });
      onBooked('Booking request sent! Track it in the Bookings tab.');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16221D]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="rc-card max-w-md w-full p-6 space-y-4 fade-in"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#154233]">
              Book ride offer
            </p>
            <h3 className="text-lg font-bold text-[#16221D] rc-track mt-0.5">
              {ride.start_location} → {ride.destination}
            </h3>
            <p className="text-xs text-[#52615A] mt-0.5 tabular">
              {String(ride.departure_date).slice(0, 10)} · {String(ride.departure_time).slice(0, 5)} ·{' '}
              {ride.author_name} ({ride.vehicle_model})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#78847D] hover:text-[#16221D] text-xl leading-none px-1.5 cursor-pointer"
            aria-label="Close modal"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between bg-[#F6F5F0] rounded-xl p-3.5">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#52615A]">Seats</span>
            <button
              type="button"
              onClick={() => setSeatCount(seats - 1)}
              className="w-8 h-8 rounded-lg bg-white border border-[#CEC9BA] font-bold text-[#16221D] hover:bg-[#EFECE4] cursor-pointer"
            >
              −
            </button>
            <span className="font-bold tabular w-5 text-center text-[#16221D]">{seats}</span>
            <button
              type="button"
              onClick={() => setSeatCount(seats + 1)}
              className="w-8 h-8 rounded-lg bg-white border border-[#CEC9BA] font-bold text-[#16221D] hover:bg-[#EFECE4] cursor-pointer"
            >
              +
            </button>
            <span className="text-xs text-[#78847D]">/ {ride.available_seats}</span>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-[#78847D]">Total fare</p>
            <p className="text-lg font-bold text-[#154233] tabular leading-tight">
              ৳{(seats * Number(ride.fare_per_seat)).toFixed(0)}
            </p>
          </div>
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
          <p className="text-xs font-semibold text-[#3C4B44]">Group passengers</p>
          {passengers.map((p, idx) => (
            <div key={idx} className="grid sm:grid-cols-2 gap-2">
              <input
                value={p.passenger_name}
                onChange={(e) => updatePassenger(idx, 'passenger_name', e.target.value)}
                placeholder={`Passenger ${idx + 1} name`}
                required
                className="rc-input py-1.5 text-xs"
              />
              <input
                value={p.pickup_stop}
                onChange={(e) => updatePassenger(idx, 'pickup_stop', e.target.value)}
                placeholder="Pickup stop (optional)"
                className="rc-input py-1.5 text-xs"
              />
            </div>
          ))}
        </div>

        <div className="flex gap-2 justify-end pt-3 border-t border-[#ECE9DF]">
          <button type="button" onClick={onClose} className="rc-btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="rc-btn-primary">
            {submitting ? 'Sending...' : 'Send Booking Request'}
          </button>
        </div>
      </form>
    </div>
  );
}

function OfferRideModal({ ride, isApprovedDriver, approvedVehicles, onClose, onOffered }) {
  const eligibleVehicles = approvedVehicles.filter((v) => v.seat_capacity >= ride.seats_needed);
  const [vehicleId, setVehicleId] = useState(eligibleVehicles[0]?.id ? String(eligibleVehicles[0].id) : '');
  const [totalSeats, setTotalSeats] = useState(ride.seats_needed);
  const [farePerSeat, setFarePerSeat] = useState('');
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedVehicle = eligibleVehicles.find((v) => String(v.id) === String(vehicleId));
  const canOffer = isApprovedDriver && eligibleVehicles.length > 0;
  const totalFarePreview =
    farePerSeat !== '' ? (ride.seats_needed * Number(farePerSeat || 0)).toFixed(0) : '0';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch(`/rides/requests/${ride.id}/offer`, {
        method: 'POST',
        body: JSON.stringify({
          vehicle_id: Number(vehicleId),
          total_seats: Number(totalSeats),
          fare_per_seat: Number(farePerSeat),
          instructions,
        }),
      });
      onOffered(res.message || 'Passenger request accepted! Check Bookings → Incoming (Driver).');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16221D]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="rc-card max-w-md w-full p-6 space-y-4 fade-in"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#154233]">
              Offer ride to passenger
            </p>
            <h3 className="text-lg font-bold text-[#16221D] rc-track mt-0.5">
              {ride.start_location} → {ride.destination}
            </h3>
            <p className="text-xs text-[#52615A] mt-0.5 tabular">
              {String(ride.departure_date).slice(0, 10)} · {String(ride.departure_time).slice(0, 5)} ·{' '}
              {ride.author_name} needs <strong>{ride.seats_needed} seat{ride.seats_needed > 1 ? 's' : ''}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#78847D] hover:text-[#16221D] text-xl leading-none px-1.5 cursor-pointer"
            aria-label="Close modal"
          >
            ×
          </button>
        </div>

        {!canOffer ? (
          <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-xs rounded-xl p-4 space-y-1">
            <p className="font-semibold text-sm">You can’t accept this request yet.</p>
            <p>
              Driver status: <strong>{isApprovedDriver ? 'Approved' : 'Not approved'}</strong> ·
              Approved vehicles with {ride.seats_needed}+ seat(s):{' '}
              <strong>{eligibleVehicles.length}</strong>
            </p>
            <p>Go to <strong>Drivers & Vehicles</strong> to complete approval first.</p>
          </div>
        ) : (
          <>
            {error && (
              <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Approved vehicle
              </label>
              <select
                value={vehicleId}
                onChange={(e) => {
                  const id = e.target.value;
                  setVehicleId(id);
                  const vh = eligibleVehicles.find((v) => String(v.id) === String(id));
                  if (vh && totalSeats > vh.seat_capacity) setTotalSeats(vh.seat_capacity);
                }}
                required
                className="rc-input bg-white"
              >
                {eligibleVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.model} ({v.vehicle_type_name} · {v.seat_capacity} seats)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Fare per seat (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={farePerSeat}
                  onChange={(e) => setFarePerSeat(e.target.value)}
                  placeholder="e.g. 60"
                  required
                  className="rc-input tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Total seats offered
                </label>
                <input
                  type="number"
                  min={ride.seats_needed}
                  max={selectedVehicle?.seat_capacity || ride.seats_needed}
                  value={totalSeats}
                  onChange={(e) => setTotalSeats(Number(e.target.value))}
                  required
                  className="rc-input tabular"
                />
              </div>
            </div>

            <p className="text-xs text-[#52615A] bg-[#F6F5F0] rounded-xl px-3 py-2 tabular">
              Passenger booking total: <strong className="text-[#154233]">৳{totalFarePreview}</strong>{' '}
              ({ride.seats_needed} seat{ride.seats_needed > 1 ? 's' : ''})
              {selectedVehicle && totalSeats > ride.seats_needed
                ? ` · ${totalSeats - ride.seats_needed} extra seat(s) will stay open in Driver Offers.`
                : ''}
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Pickup note (optional)
              </label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. I will meet you near the main gate at 7:55 AM."
                className="rc-input"
              />
            </div>

            <div className="flex gap-2 justify-end pt-3 border-t border-[#ECE9DF]">
              <button type="button" onClick={onClose} className="rc-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="rc-btn-primary">
                {submitting ? 'Confirming...' : 'Accept & Book Passenger'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

export default function RideFeedPanel({ profile, refreshKey = 0, onBooked }) {
  const [view, setView] = useState('driver'); // 'driver' | 'passenger' | 'mine'
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [isApprovedDriver, setIsApprovedDriver] = useState(false);
  const [approvedVehicles, setApprovedVehicles] = useState([]);
  const [rides, setRides] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [modalRide, setModalRide] = useState(null);
  const [offerRide, setOfferRide] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    apiFetch('/drivers/vehicle-types')
      .then((d) => setVehicleTypes(d.vehicle_types || []))
      .catch(() => {});

    if (profile.role === 'admin' || profile.verification_status === 'approved') {
      Promise.all([apiFetch('/drivers/verification/me'), apiFetch('/drivers/vehicles/me')])
        .then(([dv, vh]) => {
          setIsApprovedDriver(Boolean(dv.is_approved_driver));
          setApprovedVehicles((vh.vehicles || []).filter((v) => v.approval_status === 'approved'));
        })
        .catch(() => {});
    }
  }, [refreshKey]);

  async function loadRides(activeView = view, activeFilters = filters) {
    setLoading(true);
    setError('');
    try {
      if (activeView === 'mine') {
        const data = await apiFetch('/rides/me');
        setRides(data.rides || []);
      } else {
        const params = new URLSearchParams({ type: activeView });
        Object.entries(activeFilters).forEach(([k, v]) => {
          if (v !== '' && v !== null) params.set(k, v);
        });
        const data = await apiFetch(`/rides?${params.toString()}`);
        setRides(data.rides || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (profile.role === 'admin' || profile.verification_status === 'approved') {
      loadRides(view, filters);
    }
  }, [view, refreshKey]);

  if (profile.role !== 'admin' && profile.verification_status !== 'approved') {
    return (
      <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-sm rounded-xl p-4">
        Complete student identity verification first to search and view campus rides.
      </div>
    );
  }

  async function updateStatus(id, status) {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/rides/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancel_reason: cancelReason }),
      });
      setCancelReason('');
      setNotice(`Ride post updated to ${status}.`);
      await loadRides(view, filters);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleSearch(e) {
    e.preventDefault();
    loadRides(view, filters);
  }

  return (
    <div className="space-y-5">
      {/* Segmented Feed Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE9DF]">
        <div className="flex flex-wrap gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold">
          {[
            { key: 'driver', label: 'Driver Offers' },
            { key: 'passenger', label: 'Passenger Requests' },
            { key: 'mine', label: 'My Posts' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setView(item.key);
                setExpandedId(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                view === item.key
                  ? 'bg-white text-[#16221D] shadow-sm'
                  : 'text-[#52615A] hover:text-[#16221D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-medium text-[#52615A] tabular">
          {rides.length} {rides.length === 1 ? 'ride' : 'rides'}
        </span>
      </div>

      {/* Filter Bar */}
      {view !== 'mine' && (
        <form onSubmit={handleSearch} className="space-y-2.5 bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-3.5">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <input
              value={filters.from}
              onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
              placeholder="From (e.g. Kandirpar)"
              className="rc-input"
            />
            <input
              value={filters.to}
              onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
              placeholder="Destination (e.g. BAIUST)"
              className="rc-input"
            />
            <input
              value={filters.stop}
              onChange={(e) => setFilters((p) => ({ ...p, stop: e.target.value }))}
              placeholder="Via stop (e.g. Kotbari)"
              className="rc-input"
            />
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input
              type="date"
              value={filters.date}
              onChange={(e) => setFilters((p) => ({ ...p, date: e.target.value }))}
              className="rc-input"
            />
            <input
              type="number"
              min="1"
              value={filters.min_seats}
              onChange={(e) => setFilters((p) => ({ ...p, min_seats: e.target.value }))}
              placeholder="Min seats"
              className="rc-input tabular"
            />
            {view === 'driver' && (
              <>
                <select
                  value={filters.vehicle_type_id}
                  onChange={(e) => setFilters((p) => ({ ...p, vehicle_type_id: e.target.value }))}
                  className="rc-input bg-white"
                >
                  <option value="">Any vehicle</option>
                  {vehicleTypes.map((vt) => (
                    <option key={vt.id} value={vt.id}>
                      {vt.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  value={filters.max_fare}
                  onChange={(e) => setFilters((p) => ({ ...p, max_fare: e.target.value }))}
                  placeholder="Max fare (৳)"
                  className="rc-input tabular"
                />
              </>
            )}
            <div className="flex gap-2">
              <button type="submit" className="rc-btn-primary flex-1 py-2">
                Search
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilters(EMPTY_FILTERS);
                  loadRides(view, EMPTY_FILTERS);
                }}
                className="rc-btn-secondary py-2 px-3"
              >
                Reset
              </button>
            </div>
          </div>
        </form>
      )}

      {error && (
        <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-[#E5EFEA] border border-[#C3D8CD] text-[#154233] text-xs font-medium rounded-xl p-3">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#52615A] py-8 text-center">Loading rides...</p>
      ) : rides.length === 0 ? (
        <div className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-10 text-center space-y-1">
          <p className="font-semibold text-[#16221D] text-sm">No rides found</p>
          <p className="text-xs text-[#52615A]">Try adjusting your filters or post a new ride.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {rides.map((r) => {
            const isDriver = r.post_type === 'driver';
            const isExpanded = expandedId === r.id;
            const canBook =
              isDriver &&
              r.status === 'active' &&
              r.available_seats > 0 &&
              r.author_user_id !== profile.id;
            const canOffer =
              !isDriver &&
              r.status === 'active' &&
              r.author_user_id !== profile.id;

            return (
              <article
                key={r.id}
                className="border border-[#E2DFD5] rounded-2xl p-5 flex flex-col justify-between gap-4 bg-white hover:border-[#C3D8CD] transition"
              >
                <div className="space-y-3">
                  {/* Top Meta Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-semibold uppercase tracking-wide text-[11px] ${
                          isDriver
                            ? 'bg-[#154233] text-white'
                            : 'bg-[#E5EFEA] text-[#154233]'
                        }`}
                      >
                        {r.post_type}
                      </span>
                      <span className="text-xs font-medium text-[#52615A] tabular">
                        {String(r.departure_date).slice(0, 10)} · {String(r.departure_time).slice(0, 5)}
                      </span>
                    </div>

                    {isDriver ? (
                      <p className="text-lg font-bold text-[#154233] tabular leading-none shrink-0">
                        ৳{Number(r.fare_per_seat).toFixed(0)}
                        <span className="text-xs font-normal text-[#78847D]">/seat</span>
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-[#16221D] shrink-0">
                        {r.seats_needed} seat{r.seats_needed > 1 ? 's' : ''} needed
                      </p>
                    )}
                  </div>

                  {/* Route Line */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-base font-bold text-[#16221D] rc-track">
                      <span className="truncate">{r.start_location}</span>
                      <span className="flex-1 min-w-[20px] border-b-2 border-dotted border-[#C3D8CD]" />
                      <span className="truncate">{r.destination}</span>
                    </div>
                    <p className="text-xs text-[#78847D]">
                      {r.stops?.length ? `Via: ${r.stops.join(' → ')}` : 'Direct route'}
                    </p>
                  </div>

                  {r.instructions && (
                    <p className="text-xs text-[#52615A] bg-[#F6F5F0] rounded-xl px-3 py-2">
                      {r.instructions}
                    </p>
                  )}

                  {isExpanded && (
                    <div className="border-t border-[#ECE9DF] pt-3 space-y-1.5 text-xs text-[#52615A]">
                      <p>
                        <strong className="text-[#16221D]">Student:</strong> {r.author_name} (
                        {r.author_student_id}) · Batch {r.author_batch} · Verified
                      </p>
                      {isDriver && (
                        <p>
                          <strong className="text-[#16221D]">Vehicle:</strong> {r.vehicle_model} (
                          {r.vehicle_type_name}) · Reg: {r.vehicle_reg}
                        </p>
                      )}
                      {r.cancel_reason && (
                        <p className="text-[#B91C1C]">
                          <strong>Cancel reason:</strong> {r.cancel_reason}
                        </p>
                      )}

                      {view === 'mine' && !['cancelled', 'completed'].includes(r.status) && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {r.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(r.id, 'inactive')}
                              className="rc-btn-secondary py-1.5 px-2.5 text-xs"
                            >
                              Deactivate
                            </button>
                          )}
                          {r.status === 'inactive' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(r.id, 'active')}
                              className="rc-btn-primary py-1.5 px-2.5 text-xs"
                            >
                              Reactivate
                            </button>
                          )}
                          {isDriver && r.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(r.id, 'started')}
                              className="px-2.5 py-1.5 rounded-lg bg-[#16221D] text-white text-xs font-semibold cursor-pointer"
                            >
                              Start Ride
                            </button>
                          )}
                          {isDriver && r.status === 'started' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(r.id, 'completed')}
                              className="rc-btn-primary py-1.5 px-2.5 text-xs"
                            >
                              Complete
                            </button>
                          )}
                          <input
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Cancel reason"
                            className="rc-input py-1 px-2 text-xs w-36"
                          />
                          <button
                            type="button"
                            onClick={() => updateStatus(r.id, 'cancelled')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom Author & Action Row */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#ECE9DF]">
                  <div className="text-xs min-w-0">
                    <p className="font-semibold text-[#16221D] truncate">
                      {r.author_name}{' '}
                      <span className="text-[#78847D] font-normal">
                        · {r.author_department_code}
                        {r.avg_rating ? ` · ★ ${r.avg_rating}` : ''}
                      </span>
                    </p>
                    <p className="text-[#52615A] mt-0.5 truncate">
                      {isDriver
                        ? `${r.vehicle_model} · ${r.available_seats}/${r.total_seats} open`
                        : 'Looking for a shared ride'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : r.id)}
                      className="text-xs font-semibold text-[#154233] hover:underline cursor-pointer"
                    >
                      {isExpanded ? 'Less' : 'Details'}
                    </button>
                    {view === 'mine' ? (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase ${
                          STATUS_BADGE[r.status] || 'bg-[#EFECE4] text-[#52615A]'
                        }`}
                      >
                        {r.status}
                      </span>
                    ) : canBook ? (
                      <button
                        type="button"
                        onClick={() => setModalRide(r)}
                        className="rc-btn-primary py-2 px-3.5 text-xs"
                      >
                        Book seats
                      </button>
                    ) : (
                      canOffer && (
                        <button
                          type="button"
                          onClick={() => setOfferRide(r)}
                          className="rc-btn-primary py-2 px-3.5 text-xs"
                        >
                          Offer ride
                        </button>
                      )
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalRide && (
        <BookingModal
          ride={modalRide}
          profile={profile}
          onClose={() => setModalRide(null)}
          onBooked={(msg) => {
            setNotice(msg);
            loadRides(view, filters);
            if (onBooked) onBooked();
          }}
        />
      )}

      {offerRide && (
        <OfferRideModal
          ride={offerRide}
          isApprovedDriver={isApprovedDriver}
          approvedVehicles={approvedVehicles}
          onClose={() => setOfferRide(null)}
          onOffered={(msg) => {
            setNotice(msg);
            loadRides(view, filters);
            if (onBooked) onBooked();
          }}
        />
      )}
    </div>
  );
}