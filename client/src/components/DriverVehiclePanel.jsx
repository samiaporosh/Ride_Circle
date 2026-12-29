import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  approved: 'bg-[#E5EFEA] text-[#154233]',
  pending: 'bg-[#FEF3C7] text-[#A16207]',
  rejected: 'bg-[#FEE2E2] text-[#B91C1C]',
};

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
      <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-sm rounded-xl p-4">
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
    <div className="space-y-8">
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

      {/* 1. Driving Licence Verification */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECE9DF]">
          <div>
            <h2 className="text-base font-bold text-[#16221D] rc-track">1. Driving licence verification</h2>
            <p className="text-xs text-[#52615A] mt-0.5">
              Required before you can offer rides or accept passenger requests.
            </p>
          </div>
          {driverInfo.is_approved_driver && (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#E5EFEA] text-[#154233]">
              APPROVED DRIVER
            </span>
          )}
        </div>

        {!driverInfo.is_approved_driver && !hasPendingDriver && (
          <form onSubmit={submitLicense} className="space-y-3 bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Driving license number
                </label>
                <input
                  value={licenseForm.license_number}
                  onChange={(e) => setLicenseForm((p) => ({ ...p, license_number: e.target.value }))}
                  placeholder="e.g. CM-2024-88412"
                  required
                  className="rc-input tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                  Expiry date
                </label>
                <input
                  type="date"
                  value={licenseForm.license_expiry}
                  onChange={(e) => setLicenseForm((p) => ({ ...p, license_expiry: e.target.value }))}
                  required
                  className="rc-input"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Driving license document URL
              </label>
              <input
                type="url"
                value={licenseForm.license_doc_url}
                onChange={(e) => setLicenseForm((p) => ({ ...p, license_doc_url: e.target.value }))}
                placeholder="https://..."
                required
                className="rc-input"
              />
            </div>
            <button type="submit" className="rc-btn-primary">
              Submit Driver Verification
            </button>
          </form>
        )}

        {hasPendingDriver && (
          <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#A16207] text-xs rounded-xl p-3.5">
            Your driving license verification is pending admin approval.
          </div>
        )}

        {driverInfo.submissions.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-3">
            {driverInfo.submissions.map((s) => (
              <div key={s.id} className="border border-[#E2DFD5] rounded-2xl p-4 text-xs space-y-1.5 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#16221D] tabular">License: {s.license_number}</span>
                  <span className={`px-2 py-0.5 rounded-full uppercase font-semibold text-[11px] ${STATUS_BADGE[s.status] || 'bg-[#EFECE4] text-[#52615A]'}`}>
                    {s.status}
                  </span>
                </div>
                <p className="text-[#52615A] tabular">
                  Expires: {String(s.license_expiry).slice(0, 10)}
                </p>
                <a
                  href={s.license_doc_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#154233] font-semibold hover:underline inline-block"
                >
                  View license document ↗
                </a>
                {s.rejection_reason && (
                  <p className="text-[#B91C1C]">Reason: {s.rejection_reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Vehicles */}
      <section className="space-y-4">
        <div className="pb-3 border-b border-[#ECE9DF]">
          <h2 className="text-base font-bold text-[#16221D] rc-track">2. My vehicles</h2>
          <p className="text-xs text-[#52615A] mt-0.5">
            Add your vehicle and upload registration/fitness document links for approval.
          </p>
        </div>

        <form onSubmit={submitVehicle} className="space-y-3 bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Vehicle type
              </label>
              <select
                value={vehicleForm.vehicle_type_id}
                onChange={(e) => setVehicleForm((p) => ({ ...p, vehicle_type_id: e.target.value }))}
                required
                className="rc-input bg-white"
              >
                <option value="">Select vehicle type</option>
                {vehicleTypes.map((vt) => (
                  <option key={vt.id} value={vt.id}>
                    {vt.name} (max {vt.max_seats} seats)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Passenger seat capacity
              </label>
              <input
                type="number"
                min="1"
                value={vehicleForm.seat_capacity}
                onChange={(e) => setVehicleForm((p) => ({ ...p, seat_capacity: e.target.value }))}
                placeholder="e.g. 4"
                required
                className="rc-input tabular"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">Model</label>
              <input
                value={vehicleForm.model}
                onChange={(e) => setVehicleForm((p) => ({ ...p, model: e.target.value }))}
                placeholder="e.g. Toyota Premio or Honda CB Hornet"
                required
                className="rc-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Registration number
              </label>
              <input
                value={vehicleForm.registration_number}
                onChange={(e) =>
                  setVehicleForm((p) => ({ ...p, registration_number: e.target.value }))
                }
                placeholder="e.g. Cumilla-GA-11-2233"
                required
                className="rc-input tabular"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Document type
              </label>
              <select
                value={vehicleForm.document_type}
                onChange={(e) => setVehicleForm((p) => ({ ...p, document_type: e.target.value }))}
                className="rc-input bg-white"
              >
                <option value="registration">Registration doc</option>
                <option value="fitness">Fitness doc</option>
                <option value="tax_token">Tax token</option>
                <option value="insurance">Insurance</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                Vehicle document URL (optional)
              </label>
              <input
                type="url"
                value={vehicleForm.document_url}
                onChange={(e) => setVehicleForm((p) => ({ ...p, document_url: e.target.value }))}
                placeholder="https://..."
                className="rc-input"
              />
            </div>
          </div>

          <button type="submit" className="rc-btn-primary">
            Add Vehicle
          </button>
        </form>

        {vehicles.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-3">
            {vehicles.map((v) => (
              <div key={v.id} className="border border-[#E2DFD5] rounded-2xl p-4 text-xs space-y-1.5 bg-white">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#16221D] text-sm">
                      {v.model}
                    </p>
                    <p className="text-[#52615A] mt-0.5">{v.vehicle_type_name}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full uppercase font-semibold text-[11px] ${STATUS_BADGE[v.approval_status] || 'bg-[#EFECE4] text-[#52615A]'}`}>
                    {v.approval_status}
                  </span>
                </div>
                <p className="text-[#52615A] tabular">
                  Reg: {v.registration_number} · {v.seat_capacity} passenger seat{v.seat_capacity > 1 ? 's' : ''}
                </p>
                {v.documents?.map((d) => (
                  <a
                    key={d.id}
                    href={d.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#154233] font-semibold hover:underline block"
                  >
                    View {d.document_type} doc ↗
                  </a>
                ))}
                {v.rejection_reason && (
                  <p className="text-[#B91C1C]">Reason: {v.rejection_reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}