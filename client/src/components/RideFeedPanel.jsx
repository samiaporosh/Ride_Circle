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

export default function RideFeedPanel({ profile, refreshKey = 0 }) {
  const [view, setView] = useState('driver'); // 'driver' | 'passenger' | 'mine'
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [rides, setRides] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/drivers/vehicle-types')
      .then((d) => setVehicleTypes(d.vehicle_types || []))
      .catch(() => {});
  }, []);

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
      <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-4">
        Complete student identity verification first to search and view campus rides.
      </div>
    );
  }

  async function updateStatus(id, status) {
    setError('');
    try {
      await apiFetch(`/rides/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancel_reason: cancelReason }),
      });
      setCancelReason('');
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
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium w-fit">
        {[
          { key: 'driver', label: 'Find Rides (Driver Posts)' },
          { key: 'passenger', label: 'Passenger Requests' },
          { key: 'mine', label: 'My Posts' },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => { setView(item.key); setSelectedId(null); }}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              view === item.key ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {view !== 'mine' && (
        <form onSubmit={handleSearch} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
          <div className="grid sm:grid-cols-3 gap-2">
            <input
              value={filters.from}
              onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
              placeholder="From location"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            />
            <input
              value={filters.to}
              onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
              placeholder="Destination"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            />
            <input
              value={filters.stop}
              onChange={(e) => setFilters((p) => ({ ...p, stop: e.target.value }))}
              placeholder="Via stop"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            />
          </div>
          <div className="grid sm:grid-cols-4 gap-2">
            <input
              type="date"
              value={filters.date}
              onChange={(e) => setFilters((p) => ({ ...p, date: e.target.value }))}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            />
            <input
              type="number"
              min="1"
              value={filters.min_seats}
              onChange={(e) => setFilters((p) => ({ ...p, min_seats: e.target.value }))}
              placeholder="Min seats"
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
            />
            {view === 'driver' && (
              <>
                <select
                  value={filters.vehicle_type_id}
                  onChange={(e) => setFilters((p) => ({ ...p, vehicle_type_id: e.target.value }))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  <option value="">Any vehicle</option>
                  {vehicleTypes.map((vt) => (
                    <option key={vt.id} value={vt.id}>{vt.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  value={filters.max_fare}
                  onChange={(e) => setFilters((p) => ({ ...p, max_fare: e.target.value }))}
                  placeholder="Max fare (৳)"
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                />
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => { setFilters(EMPTY_FILTERS); loadRides(view, EMPTY_FILTERS); }}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs hover:bg-white cursor-pointer"
            >
              Reset
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading rides...</p>
      ) : rides.length === 0 ? (
        <p className="text-xs text-slate-500">No rides found.</p>
      ) : (
        <div className="space-y-3">
          {rides.map((r) => {
            const isExpanded = selectedId === r.id;
            const routePath = [r.start_location, ...(r.stops || []), r.destination].join(' → ');
            return (
              <div key={r.id} className="border border-slate-200 rounded-xl p-4 text-xs space-y-2 bg-white">
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                          r.post_type === 'driver'
                            ? 'bg-slate-900 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {r.post_type}
                      </span>
                      <p className="font-bold text-slate-900 text-sm">
                        {r.start_location} → {r.destination}
                      </p>
                    </div>
                    <p className="text-slate-600 mt-1">
                      {String(r.departure_date).slice(0, 10)} at {String(r.departure_time).slice(0, 5)} •{' '}
                      by <strong>{r.author_name}</strong> ({r.author_department_code})
                      {r.avg_rating ? ` • ★ ${r.avg_rating} (${r.rating_count})` : ''}
                    </p>
                  </div>

                  <div className="text-right">
                    {r.post_type === 'driver' ? (
                      <>
                        <p className="font-bold text-emerald-700 text-sm">৳{Number(r.fare_per_seat).toFixed(0)} / seat</p>
                        <p className="text-slate-600">{r.available_seats} / {r.total_seats} seats open</p>
                      </>
                    ) : (
                      <p className="font-semibold text-slate-800">{r.seats_needed} seat(s) needed</p>
                    )}
                    {view === 'mine' && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase font-semibold text-[10px]">
                        {r.status}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 items-center justify-between pt-1">
                  <p className="text-slate-500">
                    {r.post_type === 'driver'
                      ? `${r.vehicle_model} (${r.vehicle_type_name})`
                      : `Stops: ${r.stops?.length ? r.stops.join(', ') : 'Direct'}`}
                  </p>
                  <button
                    onClick={() => setSelectedId(isExpanded ? null : r.id)}
                    className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                  >
                    {isExpanded ? 'Hide details' : 'View details'}
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 pt-3 space-y-2 text-slate-700">
                    <p><span className="font-medium">Full route:</span> {routePath}</p>
                    <p>
                      <span className="font-medium">Student:</span> {r.author_name} ({r.author_student_id}) •{' '}
                      Batch {r.author_batch} • Verified: {r.author_verification_status}
                    </p>
                    {r.post_type === 'driver' && (
                      <p>
                        <span className="font-medium">Vehicle:</span> {r.vehicle_model} ({r.vehicle_type_name}) • Reg: {r.vehicle_reg}
                      </p>
                    )}
                    {r.instructions && (
                      <p><span className="font-medium">Instructions:</span> {r.instructions}</p>
                    )}
                    {r.cancel_reason && (
                      <p className="text-red-600"><span className="font-medium">Cancel reason:</span> {r.cancel_reason}</p>
                    )}

                    {view === 'mine' && !['cancelled', 'completed'].includes(r.status) && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {r.status === 'active' && (
                          <button
                            onClick={() => updateStatus(r.id, 'inactive')}
                            className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 cursor-pointer"
                          >
                            Deactivate
                          </button>
                        )}
                        {r.status === 'inactive' && (
                          <button
                            onClick={() => updateStatus(r.id, 'active')}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Reactivate
                          </button>
                        )}
                        {r.post_type === 'driver' && r.status === 'active' && (
                          <button
                            onClick={() => updateStatus(r.id, 'started')}
                            className="px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Start Ride
                          </button>
                        )}
                        {r.post_type === 'driver' && r.status === 'started' && (
                          <button
                            onClick={() => updateStatus(r.id, 'completed')}
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        )}
                        <input
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason to cancel"
                          className="px-2 py-1 border border-slate-300 rounded text-xs"
                        />
                        <button
                          onClick={() => updateStatus(r.id, 'cancelled')}
                          className="px-2.5 py-1 rounded bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                        >
                          Cancel Post
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}