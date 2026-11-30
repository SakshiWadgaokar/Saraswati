'use client';

import React, { useEffect, useState } from 'react';
import { formatINR } from '@erp/shared';
import { Download, QrCode } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';

export default function DealerInvoicesPage() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrModal, setQrModal] = useState<any | null>(null);

  useEffect(() => {
    apiRequest<{ data: any[] }>('/finance/invoices?limit=50')
      .then((r) => setInvoices(r.data))
      .finally(() => setLoading(false));
  }, []);

  const downloadPdf = async (invoiceId: string) => {
    const res = await apiRequest<{ url: string }>(`/documents/invoices/${invoiceId}/pdf`);
    window.open(res.url, '_blank', 'noopener,noreferrer');
  };

  const openQr = async (invoiceId: string) => {
    const res = await apiRequest<any>(`/finance/invoices/${invoiceId}/qr`);
    setQrModal(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold text-slate-900">My Invoices</h2>
        <InfoTip text="View and download your verified sales invoices with company bank details and dynamic UPI payment QR codes." />
      </div>
      <Card>
        <CardHeader><CardTitle>Invoices ({invoices.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-5 py-3">Invoice No</th>
                  <th className="px-5 py-3">Date / Due</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Paid</th>
                  <th className="px-5 py-3 text-right">Outstanding</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-500">Loading...</td></tr>
                ) : invoices.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-500">No invoices issued yet.</td></tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono font-semibold">{inv.invoiceNumber}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {new Date(inv.invoiceDate).toLocaleDateString('en-IN')} / Due {new Date(inv.dueDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-5 py-3.5 text-right font-medium">{formatINR(inv.totalAmount)}</td>
                      <td className="px-5 py-3.5 text-right text-emerald-700">{formatINR(inv.paidAmount)}</td>
                      <td className="px-5 py-3.5 text-right font-semibold text-amber-700">{formatINR(inv.outstandingAmount)}</td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={
                            inv.status === 'PAID'
                              ? 'success'
                              : inv.status === 'VOID'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {inv.status === 'PARTIALLY_PAID' ? 'PARTIALLY PAID' : inv.status === 'VOID' ? 'CANCELLED' : inv.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          {inv.status !== 'VOID' && Number(inv.outstandingAmount) > 0 && (
                            <Button size="sm" variant="outline" onClick={() => void openQr(inv.id)}>
                              <QrCode className="h-3.5 w-3.5" /> Pay QR
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={() => void downloadPdf(inv.id)}>
                            <Download className="h-3.5 w-3.5" /> PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-sm">
            <CardHeader><CardTitle>UPI Payment — {qrModal.invoiceNumber}</CardTitle></CardHeader>
            <CardContent className="flex flex-col items-center space-y-3 text-center">
              {qrModal.enabled && qrModal.qrDataUrl ? (
                <>
                  <img src={qrModal.qrDataUrl} alt="UPI QR" className="h-48 w-48 rounded-lg border border-slate-200 p-2" />
                  <p className="text-base font-bold text-slate-900">Payable: {formatINR(qrModal.payableAmount)}</p>
                  <p className="text-xs text-slate-500">UPI ID: {qrModal.upiId}</p>
                </>
              ) : (
                <p className="text-sm text-slate-600">{qrModal.disabledReason}</p>
              )}
              <Button variant="outline" onClick={() => setQrModal(null)}>Close</Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
