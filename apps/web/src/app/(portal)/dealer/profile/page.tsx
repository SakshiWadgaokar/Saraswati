'use client';

import React, { useEffect, useState } from 'react';
import { formatINR } from '@erp/shared';
import { apiRequest, ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

export default function DealerProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [form, setForm] = useState({
    dealerName: '',
    businessName: '',
    contactPerson: '',
    mobile: '',
    gstin: '',
    addressLine1: '',
    city: '',
    state: 'Maharashtra',
    postalCode: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    apiRequest<any>('/dealers/me').then((d) => {
      setProfile(d);
      const addr = d.addresses?.find((a: any) => a.isDefault) || d.addresses?.[0];
      setForm({
        dealerName: d.dealerName || '',
        businessName: d.businessName || '',
        contactPerson: d.contactPerson || '',
        mobile: d.mobile || '',
        gstin: d.gstin || '',
        addressLine1: addr?.addressLine1 || '',
        city: addr?.city || '',
        state: addr?.state || 'Maharashtra',
        postalCode: addr?.postalCode || '',
        notes: d.notes || '',
      });
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setIsError(false);
    try {
      const updated = await apiRequest<any>('/dealers/me', {
        method: 'PATCH',
        body: JSON.stringify({
          dealerName: form.dealerName,
          businessName: form.businessName,
          contactPerson: form.contactPerson,
          mobile: form.mobile,
          gstin: form.gstin || null,
          notes: form.notes || null,
          address: {
            addressLine1: form.addressLine1,
            city: form.city,
            state: form.state,
            postalCode: form.postalCode,
          },
        }),
      });
      setProfile(updated);
      setMessage('Profile updated and synced with the Admin portal.');
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof ApiError ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  if (!profile) return <p className="text-sm text-slate-500">Loading profile...</p>;

  const totalLimit = Number(profile.creditLimit || 0);
  const outstanding = Number(profile.outstandingBalance || 0);
  const usedCredit = Math.max(0, outstanding);
  const leftCredit = Math.max(0, totalLimit - usedCredit);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold text-slate-900">My Dealer Profile</h2>
        <InfoTip text="Update your business, contact, and address details here. Updates automatically sync with the Admin portal. Financial limits and balances are managed by administration." />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Credit Limit</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatINR(totalLimit)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Used Credit</p>
            <p className="mt-1 text-lg font-bold text-slate-700">{formatINR(usedCredit)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Left Credit</p>
            <p className="mt-1 text-lg font-bold text-emerald-700">{formatINR(leftCredit)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Outstanding Balance</p>
            <p className="mt-1 text-lg font-bold text-amber-700">{formatINR(outstanding)}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>{profile.businessName} ({profile.dealerCode})</CardTitle>
          <CardDescription>Payment Terms: {profile.paymentTermsLabel} • Status: {profile.status}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
            {message && (
              <div
                className={`rounded-lg px-4 py-2.5 text-sm sm:col-span-2 ${
                  isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {message}
              </div>
            )}
            <Input
              label="Dealer Name"
              required
              value={form.dealerName}
              onChange={(e) => setForm({ ...form, dealerName: e.target.value })}
            />
            <Input
              label="Business Name"
              required
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            />
            <Input
              label="Contact Person"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
            />
            <Input
              label="Contact Number (Optional)"
              placeholder="Optional mobile number"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
            />
            <Input
              label="Email (Portal Login)"
              value={profile.email || ''}
              disabled
            />
            <Input
              label="GSTIN (Optional)"
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
            />
            <Input
              label="Address Line 1"
              required
              value={form.addressLine1}
              onChange={(e) => setForm({ ...form, addressLine1: e.target.value })}
            />
            <Input
              label="City"
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                State<span className="ml-0.5 text-red-500">*</span>
              </label>
              <select
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                <option value="">Select State</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
            <Input
              label="Postal Code"
              required
              value={form.postalCode}
              onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Notes / Delivery Preferences"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" loading={saving}>Save Profile</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
