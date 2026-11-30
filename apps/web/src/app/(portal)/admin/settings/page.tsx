'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PERMISSIONS } from '@erp/shared';
import { ImagePlus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';

function resizeImageToPngDataUrl(file: File, maxDim = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function SettingsAdminPage() {
  const { can } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    apiRequest<Record<string, any>>('/settings')
      .then(setSettings)
      .finally(() => setLoading(false));
  }, []);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessage(null);
    setIsError(false);
    if (!file.type.startsWith('image/')) {
      setIsError(true);
      setMessage('Please choose a valid PNG, JPG, or WebP logo image.');
      return;
    }
    try {
      const pngDataUrl = await resizeImageToPngDataUrl(file, 320);
      setSettings((prev) => ({ ...prev, businessLogo: pngDataUrl }));
      setMessage('Logo ready — click "Save Settings" to apply it across all portals and invoices.');
    } catch (err: any) {
      setIsError(true);
      setMessage(err?.message || 'Unable to process image.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setIsError(false);
    try {
      const updated = await apiRequest<Record<string, any>>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          businessName: settings.businessName,
          businessLogo: settings.businessLogo || null,
          businessAddress: settings.businessAddress,
          businessPhone: settings.businessPhone,
          businessEmail: settings.businessEmail,
          gstEnabled: Boolean(settings.gstEnabled),
          gstin: settings.gstin || null,
          costingMethod: settings.costingMethod,
          creditLimitMode: settings.creditLimitMode,
          allowBackorders: Boolean(settings.allowBackorders),
          defaultPaymentTermsDays: Number(settings.defaultPaymentTermsDays ?? 30),
          bankAccountHolderName: settings.bankAccountHolderName || null,
          bankName: settings.bankName || null,
          bankAccountNumber: settings.bankAccountNumber || null,
          bankIfscCode: settings.bankIfscCode ? String(settings.bankIfscCode).trim().toUpperCase() : null,
          bankBranch: settings.bankBranch || null,
          upiId: settings.upiId ? String(settings.upiId).trim() : null,
          upiPayeeName: settings.upiPayeeName || null,
        }),
      });
      setSettings(updated);
      window.dispatchEvent(
        new CustomEvent('branding-updated', {
          detail: {
            businessName: updated.businessName || 'Saraswati Agro Industries',
            businessLogo: updated.businessLogo || null,
          },
        }),
      );
      setMessage('Business settings & logo saved. Updated automatically across all portals and PDF invoices/receipts.');
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof ApiError ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-sm text-slate-500">Loading business settings...</div>;

  const editable = can(PERMISSIONS.SETTINGS_MANAGE);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold text-slate-900">Business &amp; ERP Configuration</h2>
        <InfoTip text="Configure company logo, business name, contact details, GSTIN, costing policy, and credit rules. Changes sync automatically across all portals and generated PDF bills." />
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {message && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${
              isError
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800'
            }`}
          >
            {message}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Company Profile &amp; Branding (Portals, Invoices &amp; Receipts)</CardTitle>
            <CardDescription>
              All fields below are dynamic variables printed on generated PDF Tax Invoices, Payment Receipts, and reflected across all portals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Company Logo Upload Section */}
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white p-1.5">
                {settings.businessLogo ? (
                  <img
                    src={settings.businessLogo}
                    alt="Company Logo"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-center text-[10px] leading-tight text-slate-400">
                    No Logo
                    <br />
                    (Blank on Bill)
                  </span>
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Company Logo</p>
                <p className="text-xs text-slate-500">
                  Upload PNG, JPG, or WebP. When set, this logo appears in the reserved invoice/receipt header space and updates automatically across Admin, Dealer, Accountant, and Inventory portals. If removed, the logo area on bills remains cleanly blank.
                </p>
                {editable && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoFileChange}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {settings.businessLogo ? 'Change Logo' : 'Upload Logo'}
                    </Button>
                    {settings.businessLogo && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettings((prev) => ({ ...prev, businessLogo: null }));
                          setMessage('Logo cleared — click "Save Settings" to apply.');
                          setIsError(false);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        Remove Logo
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Business Name"
                disabled={!editable}
                value={settings.businessName || ''}
                onChange={(e) => setSettings({ ...settings, businessName: e.target.value })}
              />
              <Input
                label="GSTIN (Optional)"
                disabled={!editable}
                value={settings.gstin || ''}
                onChange={(e) => setSettings({ ...settings, gstin: e.target.value })}
              />
              <Input
                label="Contact Number"
                disabled={!editable}
                value={settings.businessPhone || ''}
                onChange={(e) => setSettings({ ...settings, businessPhone: e.target.value })}
              />
              <Input
                label="Business Email"
                type="email"
                disabled={!editable}
                value={settings.businessEmail || ''}
                onChange={(e) => setSettings({ ...settings, businessEmail: e.target.value })}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Business Address"
                  disabled={!editable}
                  value={settings.businessAddress || ''}
                  onChange={(e) => setSettings({ ...settings, businessAddress: e.target.value })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Bank Account &amp; UPI Payment Details (Invoices &amp; Dynamic QR Code)</CardTitle>
            <CardDescription>
              These company bank details and UPI ID are printed on every generated Sales Invoice PDF and used to generate dynamic payable-amount UPI QR codes.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Bank Account Holder Name"
              disabled={!editable}
              placeholder="e.g. Saraswati Agro Industries"
              value={settings.bankAccountHolderName || ''}
              onChange={(e) => setSettings({ ...settings, bankAccountHolderName: e.target.value })}
            />
            <Input
              label="Bank Name"
              disabled={!editable}
              placeholder="e.g. State Bank of India"
              value={settings.bankName || ''}
              onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
            />
            <Input
              label="Account Number"
              disabled={!editable}
              placeholder="e.g. 123456789012"
              value={settings.bankAccountNumber || ''}
              onChange={(e) => setSettings({ ...settings, bankAccountNumber: e.target.value })}
            />
            <Input
              label="IFSC Code"
              disabled={!editable}
              placeholder="e.g. SBIN0001234"
              value={settings.bankIfscCode || ''}
              onChange={(e) => setSettings({ ...settings, bankIfscCode: e.target.value.toUpperCase() })}
            />
            <Input
              label="Branch Details"
              disabled={!editable}
              placeholder="e.g. MIDC Pune Branch, Maharashtra"
              value={settings.bankBranch || ''}
              onChange={(e) => setSettings({ ...settings, bankBranch: e.target.value })}
            />
            <Input
              label="Company UPI Payment ID (VPA)"
              disabled={!editable}
              placeholder="e.g. saraswatiagro@sbi"
              hint="Used to auto-generate dynamic UPI payment QR codes on invoices"
              value={settings.upiId || ''}
              onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="UPI Payee Display Name (Optional)"
                disabled={!editable}
                placeholder="Defaults to Business Name if left blank"
                value={settings.upiPayeeName || ''}
                onChange={(e) => setSettings({ ...settings, upiPayeeName: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Accounting, Inventory &amp; Order Policies</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Inventory Costing Method</label>
              <select
                disabled={!editable}
                value={settings.costingMethod || 'WEIGHTED_AVERAGE'}
                onChange={(e) => setSettings({ ...settings, costingMethod: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="WEIGHTED_AVERAGE">Weighted Average Cost (WAC)</option>
                <option value="FIFO">First-In First-Out (FIFO)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Credit Limit Enforcement</label>
              <select
                disabled={!editable}
                value={settings.creditLimitMode || 'SOFT_BLOCK'}
                onChange={(e) => setSettings({ ...settings, creditLimitMode: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="SOFT_BLOCK">Soft Block (Flag for Admin Override)</option>
                <option value="HARD_BLOCK">Hard Block (Reject Over-Limit Orders)</option>
              </select>
            </div>

            <Input
              label="Default Payment Terms (Days)"
              type="number"
              min={0}
              max={365}
              disabled={!editable}
              value={settings.defaultPaymentTermsDays ?? 30}
              onChange={(e) =>
                setSettings({ ...settings, defaultPaymentTermsDays: Number(e.target.value) })
              }
            />

            <div className="flex flex-col justify-center gap-3 pt-4">
              <label className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!editable}
                  checked={Boolean(settings.gstEnabled)}
                  onChange={(e) => setSettings({ ...settings, gstEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Enable GST tax calculation on invoices
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!editable}
                  checked={Boolean(settings.allowBackorders)}
                  onChange={(e) => setSettings({ ...settings, allowBackorders: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                Allow dealer backorders when stock is insufficient
              </label>
            </div>
          </CardContent>
        </Card>

        {editable && (
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Save Settings
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
