'use client';

import React, { useEffect, useState } from 'react';
import { formatINR } from '@erp/shared';
import { Download } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';

export default function DealerOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ data: any[] }>('/orders?limit=50')
      .then((r) => setOrders(r.data))
      .finally(() => setLoading(false));
  }, []);

  const openInvoicePdf = async (invoiceId: string) => {
    const res = await apiRequest<{ url: string }>(`/documents/invoices/${invoiceId}/pdf`);
    window.open(res.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold text-slate-900">My Orders</h2>
        <InfoTip text="Track approval, dispatch, delivery status, and related invoices for your orders." />
      </div>
      <Card>
        <CardHeader><CardTitle>Order History ({orders.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-5 py-3">Order No</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Related Invoices</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">Loading...</td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">No orders placed yet.</td></tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono font-semibold">{o.orderNumber}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">{new Date(o.orderDate).toLocaleDateString('en-IN')}</td>
                      <td className="px-5 py-3.5 text-xs">
                        {o.items.map((i: any) => (
                          <div key={i.id}>{i.item.name} × {Number(i.orderedQuantity)} {i.item.uom?.code || ''}</div>
                        ))}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold">{formatINR(o.totalAmount)}</td>
                      <td className="px-5 py-3.5 text-xs">
                        {!o.invoices?.length ? (
                          <span className="text-slate-400">Pending invoice</span>
                        ) : (
                          <div className="space-y-1">
                            {o.invoices.map((inv: any) => (
                              <div key={inv.id} className="flex items-center gap-2">
                                <span className="font-mono font-semibold">{inv.invoiceNumber}</span>
                                <Badge variant={inv.status === 'PAID' ? 'success' : 'warning'}>
                                  {inv.status === 'PARTIALLY_PAID' ? 'PARTIAL' : inv.status}
                                </Badge>
                                <Button size="sm" variant="outline" onClick={() => void openInvoicePdf(inv.id)}>
                                  <Download className="h-3 w-3" /> PDF
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={
                            o.status === 'DISPATCHED' || o.status === 'DELIVERED'
                              ? 'success'
                              : o.status === 'REJECTED' || o.status === 'CANCELLED'
                                ? 'danger'
                                : 'info'
                          }
                        >
                          {o.status.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
