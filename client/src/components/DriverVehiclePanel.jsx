import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function DriverVehiclePanel({ profile }) {
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [driverInfo, setDriverInfo] = useState({ is_approved_driver: false, submissions: [] });
  const [vehicles, setVehicles] = useState([]);
  const [licenseForm, setLicenseForm] = useState({
    license_number: '',
    license_expiry: '',
    license_doc_url: '',
  });
  const [vehicleForm, setVehicleForm] = useState({
    vehicle_type_id: '',
    model: '',
    registration_number: '',
    seat_capacity: '',
    document_type: 'registration',
    document_url: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadAll() {
    try {
      const [vt, dv, vh] = await Promise.all([
        apiFetch('/drivers/vehicle-types'),
        apiFetch('/drivers/verification/me'),
        apiFetch('/drivers/vehicles/me'),
      ]);
      setVehicleTypes(vt.vehicle_types || []);
      setDriverInfo(dv);
      setVehicles(vh.vehicles || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  if (profile.role !== 'admin' && profile.verification_status !== 'approved') {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-4">
        Complete student identity verification first before applying as a driver or adding vehicles.
      </div>
    );
  }

  const hasPendingDriver = driverInfo.submissions.some((s) => s.status === 'pending');

  async function submitLicense(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiFetch('/drivers/verification', {
        method: 'POST',
        body: JSON.stringify(licenseForm),
      });
      setSuccess('Driver verification submitted for admin review.');
      setLicenseForm({ license_number: '', license_expiry: '', license_doc_url: '' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitVehicle(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await apiFetch('/drivers/vehicles', {
        method: 'POST',
        body: JSON.stringify(vehicleForm),
      });
      setSuccess('Vehicle added and submitted for admin approval.');
      setVehicleForm({
        vehicle_type_id: '',
        model: '',
        registration_number: '',
        seat_capacity: '',
        document_type: 'registration',
        document_url: '',
      });
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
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

      {/* Driver License Verification */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">1. Driver Verification</h3>
          {driverInfo.is_approved_driver && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              APPROVED DRIVER
            </span>
          )}
        </div>

        {!driverInfo.is_approved_driver && !hasPendingDriver && (
          <form onSubmit={submitLicense} className="space-y-2.5">
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                value={licenseForm.license_number}
                onChange={(e) => setLicenseForm((p) => ({ ...p, license_number: e.target.value }))}
                placeholder="Driving license number"
                required
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <input
                type="date"
                value={licenseForm.license_expiry}
                onChange={(e) => setLicenseForm((p) => ({ ...p, license_expiry: e.target.value }))}
                required
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <input
              type="url"
              value={licenseForm.license_doc_url}
              onChange={(e) => setLicenseForm((p) => ({ ...p, license_doc_url: e.target.value }))}
              placeholder="Driving license photo URL"
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              Submit Driver Verification
            </button>
          </form>
        )}

        {hasPendingDriver && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-lg p-3">
            Your driving license verification is pending admin approval.
          </div>
        )}

        {driverInfo.submissions.length > 0 && (
          <div className="space-y-1.5">
            {driverInfo.submissions.map((s) => (
              <div key={s.id} className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-medium">License: {s.license_number}</span>
                  <span className="uppercase font-semibold text-slate-600">{s.status}</span>
                </div>
                {s.rejection_reason && (
                  <p className="text-red-600 mt-1">Reason: {s.rejection_reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Vehicles */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">2. My Vehicles</h3>

        <form onSubmit={submitVehicle} className="space-y-2.5">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <select
              value={vehicleForm.vehicle_type_id}
              onChange={(e) => setVehicleForm((p) => ({ ...p, vehicle_type_id: e.target.value }))}
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="">Select vehicle type</option>
              {vehicleTypes.map((vt) => (
                <option key={vt.id} value={vt.id}>
                  {vt.name} (max {vt.max_seats} seats)
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              value={vehicleForm.seat_capacity}
              onChange={(e) => setVehicleForm((p) => ({ ...p, seat_capacity: e.target.value }))}
              placeholder="Passenger seat capacity"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              value={vehicleForm.model}
              onChange={(e) => setVehicleForm((p) => ({ ...p, model: e.target.value }))}
              placeholder="Model (e.g. Honda CB Hornet)"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              value={vehicleForm.registration_number}
              onChange={(e) =>
                setVehicleForm((p) => ({ ...p, registration_number: e.target.value }))
              }
              placeholder="Registration number"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-2.5">
            <select
              value={vehicleForm.document_type}
              onChange={(e) => setVehicleForm((p) => ({ ...p, document_type: e.target.value }))}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
            >
              <option value="registration">Registration doc</option>
              <option value="fitness">Fitness doc</option>
              <option value="tax_token">Tax token</option>
              <option value="insurance">Insurance</option>
              <option value="other">Other</option>
            </select>
            <input
              type="url"
              value={vehicleForm.document_url}
              onChange={(e) => setVehicleForm((p) => ({ ...p, document_url: e.target.value }))}
              placeholder="Vehicle document URL"
              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            Add Vehicle
          </button>
        </form>

        {vehicles.length > 0 && (
          <div className="space-y-2">
            {vehicles.map((v) => (
              <div key={v.id} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-900">
                    {v.model} ({v.vehicle_type_name})
                  </span>
                  <span className="uppercase font-semibold text-slate-600">{v.approval_status}</span>
                </div>
                <p className="text-slate-600">
                  Reg: {v.registration_number} • {v.seat_capacity} passenger seat(s)
                </p>
                {v.rejection_reason && (
                  <p className="text-red-600">Reason: {v.rejection_reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}