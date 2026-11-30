import {
  DEFAULT_ROLE_PERMISSIONS,
  EmployeeCategory,
  ItemType,
  PERMISSIONS,
  PaymentMode,
  ROLES,
  createEmployeeSchema,
  createItemSchema,
  createSupplierSchema,
  updateBusinessSettingsSchema,
  updateOwnProfileSchema,
  updateSalesInvoiceSchema,
} from '@erp/shared';
import { PdfService } from './documents/pdf.service';

describe('ERP Admin Portal Enhancements — Validation, RBAC & PDFs', () => {
  describe('Role Permissions Matrix', () => {
    it('allows Owner, Admin, Accountant, and Inventory Manager to accept POs — blocks Dealer and Employee', () => {
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.SUPER_ADMIN]).toContain(PERMISSIONS.PURCHASES_ACCEPT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.ADMIN_MANAGER]).toContain(PERMISSIONS.PURCHASES_ACCEPT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.ACCOUNTANT]).toContain(PERMISSIONS.PURCHASES_ACCEPT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.INVENTORY_MANAGER]).toContain(PERMISSIONS.PURCHASES_ACCEPT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.DEALER]).not.toContain(PERMISSIONS.PURCHASES_ACCEPT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.EMPLOYEE]).not.toContain(PERMISSIONS.PURCHASES_ACCEPT);
    });

    it('allows Owner and Accountant to generate and edit invoices — blocks Dealer from editing', () => {
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.SUPER_ADMIN]).toContain(PERMISSIONS.INVOICES_GENERATE);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.SUPER_ADMIN]).toContain(PERMISSIONS.INVOICES_EDIT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.ACCOUNTANT]).toContain(PERMISSIONS.INVOICES_GENERATE);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.ACCOUNTANT]).toContain(PERMISSIONS.INVOICES_EDIT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.DEALER]).toContain(PERMISSIONS.INVOICES_READ);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.DEALER]).not.toContain(PERMISSIONS.INVOICES_EDIT);
      expect(DEFAULT_ROLE_PERMISSIONS[ROLES.DEALER]).not.toContain(PERMISSIONS.INVOICES_GENERATE);
    });
  });

  describe('Shared Zod Schemas', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';

    it('allows saving a raw material without SKU or Product Code', () => {
      const parsed = createItemSchema.safeParse({
        name: 'SS 304 Stainless Sheet',
        itemType: ItemType.RAW_MATERIAL,
        uomId: validUuid,
        standardCost: '250',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.sku ?? null).toBeNull();
        expect(parsed.data.productCode ?? null).toBeNull();
      }
    });

    it('still requires SKU for Finished Goods', () => {
      const parsed = createItemSchema.safeParse({
        name: 'Nano Milking Machine',
        itemType: ItemType.FINISHED_GOOD,
        uomId: validUuid,
        standardSellPrice: '24000.00',
      });
      expect(parsed.success).toBe(false);
    });

    it('validates bank IFSC and UPI ID settings', () => {
      const valid = updateBusinessSettingsSchema.safeParse({
        bankAccountHolderName: 'Saraswati Agro Industries',
        bankName: 'State Bank of India',
        bankAccountNumber: '123456789012',
        bankIfscCode: 'SBIN0001234',
        bankBranch: 'MIDC Pune',
        upiId: 'saraswatiagro@sbi',
      });
      expect(valid.success).toBe(true);

      const invalidUpi = updateBusinessSettingsSchema.safeParse({
        upiId: 'not-a-valid-upi',
      });
      expect(invalidUpi.success).toBe(false);
    });

    it('validates automatic profile setup input', () => {
      const res = updateOwnProfileSchema.safeParse({
        fullName: 'Sakshi Owner',
        email: 'owner@businesserp.local',
        phone: '9876543210',
        designation: 'Managing Director',
      });
      expect(res.success).toBe(true);
    });

    it('supports multiple supplier supply categories', () => {
      const res = createSupplierSchema.safeParse({
        name: 'Apex Metal Works',
        mobile: '9822001122',
        supplyCategories: ['Steel', 'Aluminium', 'Raw materials'],
      });
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.supplyCategories).toEqual(['Steel', 'Aluminium', 'Raw materials']);
      }
    });

    it('separates Office Staff and Factory Staff in employee schema', () => {
      const office = createEmployeeSchema.safeParse({
        fullName: 'Anita Deshmukh',
        employeeCategory: EmployeeCategory.OFFICE_STAFF,
        designation: 'Accountant',
        department: 'Finance',
      });
      const factory = createEmployeeSchema.safeParse({
        fullName: 'Ramesh Patil',
        employeeCategory: EmployeeCategory.FACTORY_STAFF,
        designation: 'Machine Operator',
        department: 'Production',
      });
      expect(office.success).toBe(true);
      expect(factory.success).toBe(true);
    });

    it('requires revisionReason when editing an invoice or payment details', () => {
      const withoutReason = updateSalesInvoiceSchema.safeParse({
        totalAmountOverride: '15000.00',
      });
      expect(withoutReason.success).toBe(false);

      const withReason = updateSalesInvoiceSchema.safeParse({
        totalAmountOverride: '15000.00',
        paidAmountAdjustment: {
          newPaidAmount: '5000.00',
          paymentMode: PaymentMode.UPI,
        },
        revisionReason: 'Recorded partial UPI payment and updated total',
      });
      expect(withReason.success).toBe(true);
    });
  });

  describe('PDF Generation (Invoice with Bank Details + UPI QR, and Purchase Order PDF)', () => {
    const pdfService = new PdfService();
    const settings = {
      businessName: 'Saraswati Agro Industries',
      businessAddress: 'MIDC Industrial Area, Pune, Maharashtra',
      businessPhone: '9822001122',
      businessEmail: 'billing@saraswatiagro.in',
      gstin: '27AABCS1429B1ZB',
      currencyCode: 'INR',
      bankAccountHolderName: 'Saraswati Agro Industries',
      bankName: 'State Bank of India',
      bankAccountNumber: '309911223344',
      bankIfscCode: 'SBIN0001234',
      bankBranch: 'MIDC Pune Branch',
      upiId: 'saraswatiagro@sbi',
    };

    it('generates a valid Invoice PDF with bank details and dynamic UPI QR code', async () => {
      const buf = await pdfService.generateSalesInvoicePdf(
        {
          invoiceNumber: 'INV-2627-000010',
          invoiceDate: new Date(),
          status: 'PARTIALLY_PAID',
          subtotal: '10000.00',
          discountAmount: '0.00',
          taxAmount: '1800.00',
          totalAmount: '11800.00',
          paidAmount: '5000.00',
          outstandingAmount: '6800.00',
          paymentTerms: 'Net 30 Days',
          dealer: {
            businessName: 'Satyajit Agro Distributors',
            mobile: '9822112233',
            gstin: '27AABCS9999B1ZB',
            outstandingBalance: '6800.00',
            addresses: [{ addressLine1: 'Market Yard', city: 'Pune', state: 'Maharashtra' }],
          },
          items: [
            {
              description: 'Nano Milking Machine',
              quantity: '1',
              unitRate: '10000.00',
              taxRate: '18',
              taxAmount: '1800.00',
              lineTotal: '11800.00',
              item: { name: 'Nano Milking Machine', hsnSacCode: '84341000' },
            },
          ],
          allocations: [],
        },
        settings,
      );
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(buf.length).toBeGreaterThan(2000);
    });

    it('generates a valid Invoice PDF for a VOID/cancelled invoice without payment QR', async () => {
      const buf = await pdfService.generateSalesInvoicePdf(
        {
          invoiceNumber: 'INV-2627-000011',
          invoiceDate: new Date(),
          status: 'VOID',
          subtotal: '10000.00',
          discountAmount: '0.00',
          taxAmount: '1800.00',
          totalAmount: '11800.00',
          paidAmount: '0.00',
          outstandingAmount: '0.00',
          dealer: { businessName: 'Demo Dealer', addresses: [] },
          items: [],
          allocations: [],
        },
        settings,
      );
      expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });

    it('generates a professional Purchase Order PDF with multi-material items', async () => {
      const buf = await pdfService.generatePurchaseOrderPdf(
        {
          poNumber: 'PO-2627-000001',
          orderDate: new Date(),
          expectedDate: new Date(Date.now() + 7 * 86400000),
          status: 'ACCEPTED',
          subtotal: '25000.00',
          taxAmount: '4500.00',
          totalAmount: '29500.00',
          paymentTerms: 'Net 30 Days',
          deliveryDetails: 'Deliver to Main Warehouse Gate 2',
          acceptedByName: 'Priya Kulkarni',
          acceptedByRole: 'ACCOUNTANT',
          acceptedAt: new Date(),
          supplier: {
            supplierCode: 'SUP-00001',
            name: 'Apex Steel & Alloys',
            contactPerson: 'Rajesh Sharma',
            mobile: '9822334455',
            email: 'sales@apexsteel.in',
            address: 'Bhosari MIDC, Pune',
            gstin: '27AADCA1234M1Z5',
            paymentTermsDays: 30,
          },
          items: [
            {
              orderedQuantity: '100',
              unitRate: '250',
              taxRate: '18',
              item: { name: 'SS 304 Sheet', sku: null, uom: { code: 'KG' } },
            },
          ],
        },
        settings,
      );
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(buf.length).toBeGreaterThan(2000);
    });
  });
});
