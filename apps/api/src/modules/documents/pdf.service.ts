import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import Decimal from 'decimal.js';
import * as QRCode from 'qrcode';

export interface SalesRegisterLine {
  productName: string;
  hsn: string;
  qty: string;
  rate: string;
  taxable: string;
  cgstPct: string;
  cgst: string;
  sgstPct: string;
  sgst: string;
  igstPct: string;
  igst: string;
  itemTotal: string;
}

export interface SalesRegisterRow {
  sr: number;
  saleType: string;
  invoiceId: string;
  invoiceNo: string;
  date: string;
  customer: string;
  grandTotal: string;
  paid: string;
  paymentType: string;
  outstanding: string;
  status: string;
  lines: SalesRegisterLine[];
}

export interface SalesRegisterSummary {
  businessName: string;
  generatedAt: string;
  rows: SalesRegisterRow[];
  subtotals: Array<{
    saleType: string;
    invoiceCount: number;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    itemTotal: string;
    grandTotal: string;
    paid: string;
    outstanding: string;
  }>;
  grandTotal: {
    invoiceCount: number;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    itemTotal: string;
    grandTotal: string;
    paid: string;
    outstanding: string;
  };
}

@Injectable()
export class PdfService {
  private buildPdf(
    options: PDFKit.PDFDocumentOptions,
    draw: (doc: PDFKit.PDFDocument) => void,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument(options);
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      draw(doc);
      doc.end();
    });
  }

  /**
   * Computes CGST/SGST vs IGST split for an invoice line item based on state comparison.
   */
  static splitGstLine(line: {
    quantity: any;
    unitRate: any;
    taxRate: any;
    taxAmount: any;
    lineTotal: any;
    description: string;
    item?: { name?: string; hsnSacCode?: string | null };
  }, isInterState: boolean): SalesRegisterLine {
    const qty = new Decimal(line.quantity.toString());
    const rate = new Decimal(line.unitRate.toString());
    const taxRate = new Decimal(line.taxRate.toString());
    const taxAmt = new Decimal(line.taxAmount.toString());
    const lineTot = new Decimal(line.lineTotal.toString());
    const taxable = lineTot.minus(taxAmt).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let cgstPct = new Decimal(0);
    let cgst = new Decimal(0);
    let sgstPct = new Decimal(0);
    let sgst = new Decimal(0);
    let igstPct = new Decimal(0);
    let igst = new Decimal(0);

    if (taxRate.greaterThan(0)) {
      if (isInterState) {
        igstPct = taxRate;
        igst = taxAmt;
      } else {
        cgstPct = taxRate.dividedBy(2);
        sgstPct = taxRate.dividedBy(2);
        cgst = taxAmt.dividedBy(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        sgst = taxAmt.minus(cgst).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }
    }

    const fmtPct = (d: Decimal) => (d.isZero() ? '0%' : `${d.toFixed(2)}%`);

    return {
      productName: line.item?.name || line.description,
      hsn: line.item?.hsnSacCode || '-',
      qty: qty.toFixed(3),
      rate: rate.toFixed(2),
      taxable: taxable.toFixed(2),
      cgstPct: fmtPct(cgstPct),
      cgst: cgst.toFixed(2),
      sgstPct: fmtPct(sgstPct),
      sgst: sgst.toFixed(2),
      igstPct: fmtPct(igstPct),
      igst: igst.toFixed(2),
      itemTotal: lineTot.toFixed(2),
    };
  }

  /**
   * Generates an A4 Landscape Sales Register PDF matching the exact 22-column
   * navy-header, alternating-band, merged-cell Sales Register format.
   */
  async generateSalesRegisterPdf(register: SalesRegisterSummary): Promise<Buffer> {
    return this.buildPdf(
      { size: 'A4', layout: 'landscape', margin: 20, bufferPages: true },
      (doc) => {
        const pageW = doc.page.width; // 841.89 pt
        const pageH = doc.page.height; // 595.28 pt
        const startX = 20;
        const bottomLimit = pageH - 28;

        // 22 columns summing to ~802 pt
        const cols: Array<{
          key: string;
          label: string;
          width: number;
          align: 'left' | 'right' | 'center';
        }> = [
          { key: 'sr', label: 'Sr', width: 18, align: 'center' },
          { key: 'saleType', label: 'Sale\nType', width: 34, align: 'left' },
          { key: 'invoiceNo', label: 'Invoice\nNo', width: 52, align: 'left' },
          { key: 'date', label: 'Date', width: 42, align: 'left' },
          { key: 'customer', label: 'Customer', width: 58, align: 'left' },
          { key: 'productName', label: 'Product\nName', width: 76, align: 'left' },
          { key: 'hsn', label: 'HSN', width: 32, align: 'left' },
          { key: 'qty', label: 'Qty', width: 28, align: 'right' },
          { key: 'rate', label: 'Rate', width: 36, align: 'right' },
          { key: 'taxable', label: 'Taxable', width: 40, align: 'right' },
          { key: 'cgstPct', label: 'CGST\n%', width: 28, align: 'right' },
          { key: 'cgst', label: 'CGST', width: 32, align: 'right' },
          { key: 'sgstPct', label: 'SGST\n%', width: 28, align: 'right' },
          { key: 'sgst', label: 'SGST', width: 32, align: 'right' },
          { key: 'igstPct', label: 'IGST\n%', width: 28, align: 'right' },
          { key: 'igst', label: 'IGST', width: 32, align: 'right' },
          { key: 'itemTotal', label: 'Item\nTotal', width: 40, align: 'right' },
          { key: 'grandTotal', label: 'Grand\nTotal', width: 40, align: 'right' },
          { key: 'paid', label: 'Paid', width: 38, align: 'right' },
          { key: 'paymentType', label: 'Payment\nType', width: 32, align: 'center' },
          { key: 'outstanding', label: 'Out-\nstanding', width: 34, align: 'right' },
          { key: 'status', label: 'Status', width: 22, align: 'center' },
        ];
        const totalTableWidth = cols.reduce((s, c) => s + c.width, 0);

        const colX: number[] = [];
        let accX = startX;
        for (const c of cols) {
          colX.push(accX);
          accX += c.width;
        }

        const drawHeader = (yPos: number) => {
          const headerH = 22;
          doc.save();
          doc.rect(startX, yPos, totalTableWidth, headerH).fill('#1b2a4a');
          doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(6.2);
          cols.forEach((c, idx) => {
            doc.text(c.label, colX[idx] + 2, yPos + 3, {
              width: c.width - 4,
              align: c.align,
              lineGap: 1,
            });
            doc.strokeColor('#334155').lineWidth(0.4)
              .moveTo(colX[idx], yPos).lineTo(colX[idx], yPos + headerH).stroke();
          });
          doc.rect(startX, yPos, totalTableWidth, headerH).strokeColor('#1b2a4a').lineWidth(0.6).stroke();
          doc.restore();
          return yPos + headerH;
        };

        // Document title block (Page 1)
        doc.fillColor('#1b2a4a').font('Helvetica-Bold').fontSize(13)
          .text(`${register.businessName} — Sales Register - Retail & Wholesale`, startX, 20);
        doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
          .text(`Generated: ${register.generatedAt}`, startX, 37);

        let y = drawHeader(54);

        const mergedIndices = new Set([0, 1, 2, 3, 4, 17, 18, 19, 20, 21]);
        const lineH = 15;

        for (let rIdx = 0; rIdx < register.rows.length; rIdx++) {
          const row = register.rows[rIdx];
          const itemCount = Math.max(1, row.lines.length);
          const blockH = itemCount * lineH;

          if (y + blockH > bottomLimit) {
            doc.addPage();
            y = drawHeader(22);
          }

          const bgColor = rIdx % 2 === 1 ? '#eef3f8' : '#ffffff';
          doc.save();
          doc.rect(startX, y, totalTableWidth, blockH).fill(bgColor);

          // Draw item sub-rows
          for (let lIdx = 0; lIdx < row.lines.length; lIdx++) {
            const line = row.lines[lIdx];
            const ly = y + lIdx * lineH;

            // Internal horizontal divider between item rows (only across non-merged columns 5..16)
            if (lIdx > 0) {
              doc.strokeColor('#cbd5e1').lineWidth(0.35)
                .moveTo(colX[5], ly)
                .lineTo(colX[17], ly)
                .stroke();
            }

            doc.fillColor('#0f172a').font('Helvetica').fontSize(5.9);
            const itemValues: Record<number, string> = {
              5: line.productName,
              6: line.hsn,
              7: line.qty,
              8: line.rate,
              9: line.taxable,
              10: line.cgstPct,
              11: line.cgst,
              12: line.sgstPct,
              13: line.sgst,
              14: line.igstPct,
              15: line.igst,
              16: line.itemTotal,
            };

            Object.entries(itemValues).forEach(([idxStr, val]) => {
              const ci = Number(idxStr);
              doc.text(val, colX[ci] + 2, ly + 4, {
                width: cols[ci].width - 4,
                align: cols[ci].align,
                ellipsis: true,
                lineBreak: false,
              });
            });
          }

          // Vertically centered merged invoice-level columns
          const midY = y + (blockH - 7) / 2;
          doc.fillColor('#0f172a').font('Helvetica').fontSize(5.9);
          const mergedValues: Record<number, string> = {
            0: String(row.sr),
            1: row.saleType,
            2: row.invoiceNo,
            3: row.date,
            4: row.customer,
            17: row.grandTotal,
            18: row.paid,
            19: row.paymentType,
            20: row.outstanding,
            21: row.status === 'PARTIALLY_PAID' ? 'PARTIAL' : row.status,
          };

          Object.entries(mergedValues).forEach(([idxStr, val]) => {
            const ci = Number(idxStr);
            doc.text(val, colX[ci] + 2, midY, {
              width: cols[ci].width - 4,
              align: cols[ci].align,
              ellipsis: true,
              lineBreak: false,
            });
          });

          // Draw vertical column lines & outer border for the invoice block
          doc.strokeColor('#94a3b8').lineWidth(0.4);
          cols.forEach((c, idx) => {
            doc.moveTo(colX[idx], y).lineTo(colX[idx], y + blockH).stroke();
          });
          doc.rect(startX, y, totalTableWidth, blockH).strokeColor('#64748b').lineWidth(0.5).stroke();
          doc.restore();

          y += blockH;
        }

        // Draw Subtotals & GRAND TOTAL rows
        const drawSummaryRow = (
          label: string,
          totals: SalesRegisterSummary['grandTotal'],
          bg: string,
        ) => {
          const rowH = 16;
          if (y + rowH > bottomLimit) {
            doc.addPage();
            y = drawHeader(22);
          }
          doc.save();
          doc.rect(startX, y, totalTableWidth, rowH).fill(bg);
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(6.1);
          doc.text(label, colX[1] + 2, y + 5, { width: colX[9] - colX[1] - 4, align: 'left' });

          const map: Record<number, string> = {
            9: totals.taxable,
            11: totals.cgst,
            13: totals.sgst,
            15: totals.igst,
            16: totals.itemTotal,
            17: totals.grandTotal,
            18: totals.paid,
            20: totals.outstanding,
          };
          Object.entries(map).forEach(([idxStr, val]) => {
            const ci = Number(idxStr);
            doc.text(val, colX[ci] + 2, y + 5, { width: cols[ci].width - 4, align: 'right' });
          });

          doc.strokeColor('#64748b').lineWidth(0.5);
          cols.forEach((c, idx) => {
            if (idx >= 9 || idx === 0) {
              doc.moveTo(colX[idx], y).lineTo(colX[idx], y + rowH).stroke();
            }
          });
          doc.rect(startX, y, totalTableWidth, rowH).stroke();
          doc.restore();
          y += rowH;
        };

        for (const sub of register.subtotals) {
          drawSummaryRow(
            `${sub.saleType} subtotal - ${sub.invoiceCount} invoice(s)`,
            sub,
            '#e8eff7',
          );
        }
        drawSummaryRow(
          `GRAND TOTAL - ${register.grandTotal.invoiceCount} invoice(s)`,
          register.grandTotal,
          '#dbe6f4',
        );
      },
    );
  }

  /**
   * Formats a numeric amount using Indian grouping (e.g., 29,500.00 / 1,25,000.00).
   */
  private static formatIndianAmount(val: string | number | Decimal): string {
    const num = Number(new Decimal(val || 0).toFixed(2));
    return num.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  /**
   * Converts an INR amount into Indian English words (Crores, Lakhs, Thousands, Hundreds, Paise).
   */
  private static amountToInrWords(val: string | number | Decimal): string {
    const dec = new Decimal(val || 0).abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const rupees = Math.floor(dec.toNumber());
    const paise = Math.round((dec.toNumber() - rupees) * 100);

    const ones = [
      '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
      'Seventeen', 'Eighteen', 'Nineteen',
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const twoDigits = (n: number): string => {
      if (n === 0) return '';
      if (n < 20) return ones[n];
      const t = Math.floor(n / 10);
      const o = n % 10;
      return `${tens[t]}${o ? ` ${ones[o]}` : ''}`;
    };

    const threeDigits = (n: number): string => {
      const h = Math.floor(n / 100);
      const rem = n % 100;
      if (h && rem) return `${ones[h]} Hundred ${twoDigits(rem)}`;
      if (h) return `${ones[h]} Hundred`;
      return twoDigits(rem);
    };

    const intToIndianWords = (n: number): string => {
      if (n === 0) return 'Zero';
      const parts: string[] = [];
      const crore = Math.floor(n / 10000000);
      const lakh = Math.floor((n % 10000000) / 100000);
      const thousand = Math.floor((n % 100000) / 1000);
      const rest = n % 1000;
      if (crore) parts.push(`${intToIndianWords(crore)} Crore`);
      if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
      if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
      if (rest) parts.push(threeDigits(rest));
      return parts.join(' ');
    };

    const rupeeWords = `${intToIndianWords(rupees)} Rupees`;
    if (paise > 0) {
      return `INR ${rupeeWords} and ${twoDigits(paise)} Paise Only`;
    }
    return `INR ${rupeeWords} Only`;
  }

  /**
   * Renders the standardized A4 Portrait Boxed GST Invoice / Payment Receipt template.
   */
  private renderBoxedGstDocument(params: {
    docHeading: string;
    docNumber: string;
    docDate: Date;
    statusTag: string;
    partyLabel: string;
    detailsLabel: string;
    bizName: string;
    bizLogo?: string | null;
    bizAddress: string;
    bizPhone?: string | null;
    bizEmail?: string | null;
    bizGstin?: string | null;
    currencyCode?: string;
    customerName: string;
    customerAddress: string;
    customerMobile: string;
    customerGstin?: string | null;
    placeOfSupply: string;
    isInterState: boolean;
    paymentSummary: string;
    paymentDetailsLines: string[];
    items: Array<{
      sr: number;
      name: string;
      hsn: string;
      qty: string;
      rate: string;
      taxable: string;
      gstPct: string;
      gstAmt: string;
      amount: string;
      cgstPct: string;
      cgstAmt: string;
      sgstPct: string;
      sgstAmt: string;
      igstPct: string;
      igstAmt: string;
    }>;
    subtotal: string;
    discount: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    grandTotalLabel: string;
    grandTotal: string;
    receivedAmount: string;
    balanceDue: string;
    accountOutstanding: string;
    noteLine?: string;
    bankDetails?: {
      holderName?: string | null;
      bankName?: string | null;
      accountNumber?: string | null;
      ifscCode?: string | null;
      branch?: string | null;
    };
    upiQr?: {
      buffer?: Buffer | null;
      upiId?: string | null;
      payableAmount?: string | null;
      statusNotice?: string | null;
    };
  }): Promise<Buffer> {
    return this.buildPdf({ size: 'A4', margin: 36 }, (doc) => {
      const pageW = doc.page.width;   // 595.28
      const pageH = doc.page.height;  // 841.89
      const outerX = 36;
      const outerY = 36;
      const outerW = pageW - 72;      // 523.28
      const outerH = pageH - 84;      // 757.89

      const pad = 8;
      const innerX = outerX + pad;
      const innerW = outerW - pad * 2; // 507.28

      const borderColor = '#1e293b';
      const lightFill = '#e8eff7';
      const subtleFill = '#f1f5f9';
      const mutedText = '#475569';
      const darkText = '#0f172a';

      const fmtDate = (d: Date) => {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        return `${dd}-${mm}-${d.getFullYear()}`;
      };

      // Outer document border
      doc.rect(outerX, outerY, outerW, outerH).lineWidth(0.9).strokeColor(borderColor).stroke();

      // -----------------------------------------------------------------------
      // 1. HEADER BOX (with reserved logo slot on top-left)
      // -----------------------------------------------------------------------
      const hY = outerY + pad;
      const hH = 82;
      const splitX = innerX + Math.round(innerW * 0.62);
      doc.rect(innerX, hY, innerW, hH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(splitX, hY).lineTo(splitX, hY + hH).lineWidth(0.75).strokeColor(borderColor).stroke();

      // Reserved logo space on far left of header (kept cleanly blank if no logo is configured)
      const logoBoxX = innerX + 8;
      const logoBoxY = hY + 12;
      const logoBoxSize = 58;
      if (params.bizLogo && typeof params.bizLogo === 'string') {
        const match = params.bizLogo.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
        if (match) {
          try {
            const logoBuffer = Buffer.from(match[2], 'base64');
            doc.image(logoBuffer, logoBoxX, logoBoxY, {
              fit: [logoBoxSize, logoBoxSize],
              align: 'center',
              valign: 'center',
            });
          } catch {
            // Keep reserved space blank if image buffer is invalid
          }
        }
      }

      // Dynamic Business Variables next to reserved logo space
      const bizTextX = logoBoxX + logoBoxSize + 10;
      const bizTextW = splitX - bizTextX - 8;
      let bLineY = hY + 9;
      doc.font('Helvetica-Bold').fontSize(13.5).fillColor(darkText)
        .text(params.bizName || '', bizTextX, bLineY, { width: bizTextW, lineBreak: false });
      bLineY += 18;

      if (params.bizAddress) {
        doc.font('Helvetica').fontSize(8).fillColor(mutedText)
          .text(params.bizAddress, bizTextX, bLineY, { width: bizTextW, height: 22 });
        bLineY = Math.min(hY + 49, doc.y + 2);
      }

      const bizContactParts: string[] = [];
      if (params.bizPhone) bizContactParts.push(`Phone: ${params.bizPhone}`);
      if (params.bizEmail) bizContactParts.push(params.bizEmail);
      if (bizContactParts.length > 0) {
        doc.font('Helvetica').fontSize(7.6).fillColor(mutedText)
          .text(bizContactParts.join(' | '), bizTextX, bLineY, { width: bizTextW, lineBreak: false });
        bLineY += 11;
      }

      if (params.bizGstin) {
        doc.font('Helvetica').fontSize(7.8).fillColor(mutedText)
          .text(`GSTIN: ${params.bizGstin}`, bizTextX, bLineY, { width: bizTextW, lineBreak: false });
      }

      // Right: Document Title, No, Date, Status
      const rightW = innerX + innerW - splitX - 16;
      doc.font('Helvetica-Bold').fontSize(13).fillColor(darkText)
        .text(params.docHeading, splitX + 8, hY + 10, { width: rightW, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(8.8).fillColor(darkText)
        .text(params.docNumber, splitX + 8, hY + 31, { width: rightW, align: 'right' });
      doc.font('Helvetica').fontSize(8.3).fillColor(darkText)
        .text(`Date: ${fmtDate(params.docDate)}`, splitX + 8, hY + 46, { width: rightW, align: 'right' });
      doc.font('Helvetica').fontSize(8.3).fillColor(mutedText)
        .text(params.statusTag, splitX + 8, hY + 60, { width: rightW, align: 'right' });

      // -----------------------------------------------------------------------
      // 2. PARTY & DETAILS BOX
      // -----------------------------------------------------------------------
      const pY = hY + hH + 8;
      const pH = 66;
      const partySplitX = innerX + Math.round(innerW * 0.58);
      doc.rect(innerX, pY, innerW, pH).lineWidth(0.75).strokeColor(borderColor).stroke();

      // Left: Bill To / Received From
      doc.font('Helvetica-Bold').fontSize(8).fillColor(darkText)
        .text(params.partyLabel, innerX + 8, pY + 7);
      doc.font('Helvetica-Bold').fontSize(8.8).fillColor(darkText)
        .text(params.customerName, innerX + 8, pY + 19, { width: partySplitX - innerX - 16 });
      doc.font('Helvetica').fontSize(8).fillColor(darkText)
        .text(params.customerAddress || '-', innerX + 8, pY + 32, { width: partySplitX - innerX - 16 });
      const contactParts: string[] = [];
      if (params.customerMobile) contactParts.push(`Mobile: ${params.customerMobile}`);
      if (params.customerGstin) contactParts.push(`GSTIN: ${params.customerGstin}`);
      doc.font('Helvetica').fontSize(8).fillColor(mutedText)
        .text(contactParts.join(' | ') || '-', innerX + 8, pY + 49, { width: partySplitX - innerX - 16 });

      // Right: Invoice / Receipt Details
      const detW = innerX + innerW - partySplitX - 12;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(darkText)
        .text(params.detailsLabel, partySplitX + 6, pY + 7, { width: detW });
      doc.font('Helvetica').fontSize(8).fillColor(darkText)
        .text(`Place of supply: ${params.placeOfSupply || 'Maharashtra'}`, partySplitX + 6, pY + 19, { width: detW });
      doc.font('Helvetica').fontSize(8).fillColor(darkText)
        .text(
          params.isInterState ? 'Interstate supply - IGST' : 'Intrastate supply - CGST / SGST',
          partySplitX + 6,
          pY + 31,
          { width: detW },
        );
      doc.font('Helvetica').fontSize(8).fillColor(darkText)
        .text(`Currency: ${params.currencyCode || 'INR'}`, partySplitX + 6, pY + 43, { width: detW });
      doc.font('Helvetica').fontSize(8).fillColor(darkText)
        .text(`Payment: ${params.paymentSummary}`, partySplitX + 6, pY + 54, { width: detW });

      // -----------------------------------------------------------------------
      // 3. MAIN LINE-ITEMS TABLE BOX
      // -----------------------------------------------------------------------
      const tY = pY + pH + 8;
      const tH = 298;
      const headerH = 26;
      const cols = [
        { key: 'sr', label: '#', w: 22, align: 'center' as const },
        { key: 'name', label: 'Item', w: 144, align: 'left' as const },
        { key: 'hsn', label: 'HSN / SAC', w: 50, align: 'left' as const },
        { key: 'qty', label: 'Qty', w: 30, align: 'right' as const },
        { key: 'rate', label: 'Rate', w: 56, align: 'right' as const },
        { key: 'taxable', label: 'Taxable', w: 62, align: 'right' as const },
        { key: 'gstPct', label: 'GST%', w: 33, align: 'right' as const },
        { key: 'gstAmt', label: 'GST\nAmt', w: 50, align: 'right' as const },
        { key: 'amount', label: 'Amount', w: 60.28, align: 'right' as const },
      ];

      // Table frame + header background
      doc.rect(innerX, tY, innerW, headerH).fill(lightFill);
      doc.rect(innerX, tY, innerW, tH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(innerX, tY + headerH).lineTo(innerX + innerW, tY + headerH).lineWidth(0.75).strokeColor(borderColor).stroke();

      // Vertical dividers spanning the entire table height (matches template)
      let colX = innerX;
      cols.forEach((c, idx) => {
        if (idx > 0) {
          doc.moveTo(colX, tY).lineTo(colX, tY + tH).lineWidth(0.5).strokeColor(borderColor).stroke();
        }
        doc.font('Helvetica-Bold').fontSize(7.8).fillColor(darkText)
          .text(c.label, colX + 3, tY + 5, { width: c.w - 6, align: c.align });
        colX += c.w;
      });

      // Populate rows
      let rowY = tY + headerH;
      const maxRowY = tY + tH - 18;
      for (const item of params.items) {
        doc.font('Helvetica').fontSize(7.8);
        const nameH = doc.heightOfString(item.name, { width: cols[1].w - 6 });
        const rowH = Math.max(20, nameH + 10);
        if (rowY + rowH > maxRowY) break;

        let rx = innerX;
        const vals: Record<string, string> = {
          sr: String(item.sr),
          name: item.name,
          hsn: item.hsn,
          qty: item.qty,
          rate: item.rate,
          taxable: item.taxable,
          gstPct: item.gstPct,
          gstAmt: item.gstAmt,
          amount: item.amount,
        };
        cols.forEach((c) => {
          doc
            .font(c.key === 'name' || c.key === 'amount' ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(7.8)
            .fillColor(darkText)
            .text(vals[c.key], rx + 3, rowY + 5, { width: c.w - 6, align: c.align });
          rx += c.w;
        });

        rowY += rowH;
        doc.moveTo(innerX, rowY).lineTo(innerX + innerW, rowY).lineWidth(0.5).strokeColor(borderColor).stroke();
      }

      // -----------------------------------------------------------------------
      // 4. BOTTOM SUMMARY SPLIT (TAX TABLE + AMOUNT IN WORDS  |  TOTALS GRID)
      // -----------------------------------------------------------------------
      const sY = tY + tH + 10;
      const leftW = 294;
      const rightX = innerX + leftW + 10;
      const sumRightW = innerW - leftW - 10; // ~203

      // Group HSN/SAC tax breakdown
      const hsnMap = new Map<
        string,
        { hsn: string; cgstPct: string; sgstPct: string; igstPct: string; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; totalTax: Decimal }
      >();
      for (const it of params.items) {
        const key = `${it.hsn}|${it.gstPct}`;
        const cur = hsnMap.get(key) || {
          hsn: it.hsn || '-',
          cgstPct: it.cgstPct,
          sgstPct: it.sgstPct,
          igstPct: it.igstPct,
          taxable: new Decimal(0),
          cgst: new Decimal(0),
          sgst: new Decimal(0),
          igst: new Decimal(0),
          totalTax: new Decimal(0),
        };
        cur.taxable = cur.taxable.plus(it.taxable.replace(/,/g, ''));
        cur.cgst = cur.cgst.plus(it.cgstAmt.replace(/,/g, ''));
        cur.sgst = cur.sgst.plus(it.sgstAmt.replace(/,/g, ''));
        cur.igst = cur.igst.plus(it.igstAmt.replace(/,/g, ''));
        cur.totalTax = cur.totalTax.plus(it.gstAmt.replace(/,/g, ''));
        hsnMap.set(key, cur);
      }
      const hsnRows = Array.from(hsnMap.values());

      // Draw HSN Tax Summary Mini-Table
      const taxCols = params.isInterState
        ? [
            { label: 'HSN/SAC', w: 62, align: 'left' as const },
            { label: 'Taxable', w: 66, align: 'right' as const },
            { label: 'IGST %', w: 46, align: 'right' as const },
            { label: 'IGST', w: 60, align: 'right' as const },
            { label: 'Total tax', w: 60, align: 'right' as const },
          ]
        : [
            { label: 'HSN/SAC', w: 46, align: 'left' as const },
            { label: 'Taxable', w: 48, align: 'right' as const },
            { label: 'CGST %', w: 36, align: 'right' as const },
            { label: 'CGST', w: 42, align: 'right' as const },
            { label: 'SGST %', w: 36, align: 'right' as const },
            { label: 'SGST', w: 42, align: 'right' as const },
            { label: 'Total tax', w: 44, align: 'right' as const },
          ];

      let ty = sY;
      const taxRowH = 16;
      const drawTaxRow = (cells: string[], fill?: string, bold = false) => {
        if (fill) {
          doc.rect(innerX, ty, leftW, taxRowH).fill(fill);
        }
        doc.rect(innerX, ty, leftW, taxRowH).lineWidth(0.5).strokeColor(borderColor).stroke();
        let cx = innerX;
        taxCols.forEach((tc, idx) => {
          if (idx > 0) {
            doc.moveTo(cx, ty).lineTo(cx, ty + taxRowH).lineWidth(0.4).strokeColor(borderColor).stroke();
          }
          doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.9).fillColor(darkText)
            .text(cells[idx] ?? '', cx + 2.5, ty + 4.5, { width: tc.w - 5, align: tc.align, lineBreak: false });
          cx += tc.w;
        });
        ty += taxRowH;
      };

      drawTaxRow(taxCols.map((c) => c.label), lightFill, true);
      for (const hr of hsnRows.slice(0, 3)) {
        const fmtTaxPct = (p: string) => (p.endsWith('%') ? p : `${p}%`);
        drawTaxRow(
          params.isInterState
            ? [
                hr.hsn,
                PdfService.formatIndianAmount(hr.taxable),
                fmtTaxPct(hr.igstPct),
                PdfService.formatIndianAmount(hr.igst),
                PdfService.formatIndianAmount(hr.totalTax),
              ]
            : [
                hr.hsn,
                PdfService.formatIndianAmount(hr.taxable),
                fmtTaxPct(hr.cgstPct),
                PdfService.formatIndianAmount(hr.cgst),
                fmtTaxPct(hr.sgstPct),
                PdfService.formatIndianAmount(hr.sgst),
                PdfService.formatIndianAmount(hr.totalTax),
              ],
        );
      }

      const totTaxSum = new Decimal(params.cgstTotal.replace(/,/g, ''))
        .plus(params.sgstTotal.replace(/,/g, ''))
        .plus(params.igstTotal.replace(/,/g, ''));

      drawTaxRow(
        params.isInterState
          ? ['Total', params.subtotal, '', params.igstTotal, PdfService.formatIndianAmount(totTaxSum)]
          : ['Total', params.subtotal, '', params.cgstTotal, '', params.sgstTotal, PdfService.formatIndianAmount(totTaxSum)],
        lightFill,
        true,
      );

      // Amount in Words + Customer Account
      ty += 8;
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(darkText).text('AMOUNT IN WORDS', innerX, ty);
      ty += 11;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(darkText)
        .text(PdfService.amountToInrWords(params.grandTotal.replace(/,/g, '')), innerX, ty, { width: leftW });
      ty = doc.y + 8;

      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(darkText).text('CUSTOMER ACCOUNT', innerX, ty);
      ty += 11;
      doc.font('Helvetica').fontSize(7.8).fillColor(darkText)
        .text(`Total outstanding: ${params.accountOutstanding}`, innerX, ty, { width: leftW });
      if (params.noteLine) {
        ty += 12;
        doc.font('Helvetica').fontSize(7.5).fillColor(mutedText)
          .text(`Note: ${params.noteLine}`, innerX, ty, { width: leftW });
      }

      // Right Panel: Totals Key-Value Grid
      const rightRows: Array<{ label: string; value: string; bold?: boolean; fill?: string }> = [
        { label: 'Subtotal', value: params.subtotal },
        { label: 'Invoice discount', value: params.discount },
      ];
      if (params.isInterState) {
        rightRows.push({ label: 'IGST', value: params.igstTotal });
      } else {
        rightRows.push({ label: 'CGST', value: params.cgstTotal });
        rightRows.push({ label: 'SGST', value: params.sgstTotal });
      }
      rightRows.push({ label: params.grandTotalLabel, value: params.grandTotal, bold: true });
      rightRows.push({ label: 'Received', value: params.receivedAmount, fill: subtleFill });
      rightRows.push({ label: 'Balance due', value: params.balanceDue, bold: true, fill: lightFill });

      let ry = sY;
      const kvRowH = 19;
      const kvLabelW = Math.round(sumRightW * 0.56);
      const kvValW = sumRightW - kvLabelW;

      for (const rr of rightRows) {
        if (rr.fill) {
          doc.rect(rightX, ry, sumRightW, kvRowH).fill(rr.fill);
        }
        doc.rect(rightX, ry, sumRightW, kvRowH).lineWidth(0.55).strokeColor(borderColor).stroke();
        doc.font(rr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2).fillColor(darkText)
          .text(rr.label, rightX + 6, ry + 5.5, { width: kvLabelW - 8, lineBreak: false });
        doc.font('Helvetica-Bold').fontSize(8.2).fillColor(darkText)
          .text(rr.value, rightX + kvLabelW, ry + 5.5, { width: kvValW - 6, align: 'right', lineBreak: false });
        ry += kvRowH;
      }

      // -----------------------------------------------------------------------
      // 5. BOTTOM FOOTER BOX (BANK & PAYMENT DETAILS | UPI QR | SIGNATORY)
      // -----------------------------------------------------------------------
      const fH = 98;
      const fY = outerY + outerH - pad - fH;
      const hasQrSection = Boolean(params.upiQr);
      const fSplit1 = innerX + Math.round(innerW * (hasQrSection ? 0.47 : 0.62));
      const fSplit2 = innerX + Math.round(innerW * 0.74);

      doc.rect(innerX, fY, innerW, fH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(fSplit1, fY).lineTo(fSplit1, fY + fH).lineWidth(0.75).strokeColor(borderColor).stroke();
      if (hasQrSection) {
        doc.moveTo(fSplit2, fY).lineTo(fSplit2, fY + fH).lineWidth(0.75).strokeColor(borderColor).stroke();
      }

      const leftBoxW = fSplit1 - innerX - 14;
      const bank = params.bankDetails;
      const hasBankInfo = Boolean(
        bank && (bank.holderName || bank.bankName || bank.accountNumber || bank.ifscCode || bank.branch),
      );

      doc.font('Helvetica-Bold').fontSize(7.8).fillColor(darkText)
        .text(hasBankInfo ? 'BANK ACCOUNT & PAYMENT DETAILS' : 'PAYMENT DETAILS', innerX + 7, fY + 6, {
          width: leftBoxW,
        });

      let pdY = fY + 18;
      if (hasBankInfo && bank) {
        const bankLines: string[] = [];
        if (bank.holderName) bankLines.push(`A/C Holder: ${bank.holderName}`);
        if (bank.bankName) bankLines.push(`Bank: ${bank.bankName}`);
        if (bank.accountNumber) bankLines.push(`A/C No: ${bank.accountNumber}`);
        if (bank.ifscCode) bankLines.push(`IFSC: ${bank.ifscCode}${bank.branch ? ` | Branch: ${bank.branch}` : ''}`);
        else if (bank.branch) bankLines.push(`Branch: ${bank.branch}`);

        for (const bl of bankLines.slice(0, 4)) {
          doc.font('Helvetica').fontSize(7.2).fillColor(darkText)
            .text(bl, innerX + 7, pdY, { width: leftBoxW, lineBreak: false });
          pdY += 10.5;
        }
        pdY += 2;
      }

      const maxPayLines = hasBankInfo ? 2 : 5;
      for (const line of params.paymentDetailsLines.slice(0, maxPayLines)) {
        if (pdY > fY + fH - 12) break;
        doc.font('Helvetica').fontSize(7.1).fillColor(mutedText)
          .text(line, innerX + 7, pdY, { width: leftBoxW, lineBreak: false });
        pdY += 10.5;
      }

      // Middle: Dynamic UPI Payment QR Code
      if (hasQrSection && params.upiQr) {
        const qrColW = fSplit2 - fSplit1;
        doc.font('Helvetica-Bold').fontSize(7.4).fillColor(darkText)
          .text('UPI PAYMENT QR', fSplit1 + 4, fY + 6, { width: qrColW - 8, align: 'center' });
        if (params.upiQr.buffer) {
          const qrSize = 58;
          const qrX = fSplit1 + Math.round((qrColW - qrSize) / 2);
          const qrY = fY + 17;
          try {
            doc.image(params.upiQr.buffer, qrX, qrY, { width: qrSize, height: qrSize });
          } catch {
            // fallback text below
          }
          if (params.upiQr.payableAmount) {
            doc.font('Helvetica-Bold').fontSize(7).fillColor(darkText)
              .text(`Pay INR ${params.upiQr.payableAmount}`, fSplit1 + 4, fY + 77, {
                width: qrColW - 8,
                align: 'center',
                lineBreak: false,
              });
          }
          if (params.upiQr.upiId) {
            doc.font('Helvetica').fontSize(6.4).fillColor(mutedText)
              .text(params.upiQr.upiId, fSplit1 + 4, fY + 86, {
                width: qrColW - 8,
                align: 'center',
                lineBreak: false,
              });
          }
        } else {
          doc.font('Helvetica-Bold').fontSize(7.5).fillColor(mutedText)
            .text(params.upiQr.statusNotice || 'QR Not Configured', fSplit1 + 8, fY + 38, {
              width: qrColW - 16,
              align: 'center',
            });
        }
      }

      const sigStartX = hasQrSection ? fSplit2 : fSplit1;
      const sigW = innerX + innerW - sigStartX - 14;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(darkText)
        .text(`For ${params.bizName}`, sigStartX + 7, fY + 8, { width: sigW, align: 'right' });
      doc.moveTo(sigStartX + 18, fY + fH - 22).lineTo(innerX + innerW - 8, fY + fH - 22)
        .lineWidth(0.5).strokeColor('#94a3b8').stroke();
      doc.font('Helvetica').fontSize(7.8).fillColor(mutedText)
        .text('Authorized signatory', sigStartX + 7, fY + fH - 18, { width: sigW, align: 'right' });

      // Page Footer below outer border (prevent auto-page-break)
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
        .text(`${params.docNumber} | ${params.bizName}`, outerX, outerY + outerH + 10, {
          width: outerW - 60,
          lineBreak: false,
        });
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
        .text('Page 1', outerX + outerW - 55, outerY + outerH + 10, {
          width: 55,
          align: 'right',
          lineBreak: false,
        });
      doc.page.margins.bottom = savedBottom;
    });
  }

  /**
   * Generates a single Tax Invoice PDF in the standardized A4 Portrait Boxed GST format.
   */
  async generateSalesInvoicePdf(invoice: any, settings: Record<string, any>): Promise<Buffer> {
    const bizName = settings.businessName || 'Saraswati Agro Industries';
    const bizAddress = String(settings.businessAddress || 'Maharashtra');
    const dealerAddr = invoice.dealer?.addresses?.[0];
    const dealerState = dealerAddr?.state || 'Maharashtra';
    const isInterState = Boolean(
      dealerState && bizAddress && !bizAddress.toLowerCase().includes(dealerState.toLowerCase()),
    );

    const paymentModes = Array.from(
      new Set((invoice.allocations || []).map((a: any) => a.payment?.paymentMode).filter(Boolean)),
    );
    const paymentSummary = paymentModes.length > 0 ? paymentModes.join(', ') : 'Credit';

    const formatQty = (q: string) => {
      const n = Number(q);
      if (Number.isNaN(n)) return q;
      return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
    };

    const items = (invoice.items || []).map((line: any, idx: number) => {
      const split = PdfService.splitGstLine(line, isInterState);
      const gstAmt = new Decimal(split.cgst).plus(split.sgst).plus(split.igst);
      const gstPctNum = Number(line.taxRate?.toString() || '0');
      const gstPctLabel = Number.isInteger(gstPctNum) ? `${gstPctNum}%` : `${gstPctNum.toFixed(2)}%`;
      return {
        sr: idx + 1,
        name: split.productName,
        hsn: split.hsn,
        qty: formatQty(split.qty),
        rate: PdfService.formatIndianAmount(split.rate),
        taxable: PdfService.formatIndianAmount(split.taxable),
        gstPct: gstPctLabel,
        gstAmt: PdfService.formatIndianAmount(gstAmt),
        amount: PdfService.formatIndianAmount(split.itemTotal),
        cgstPct: split.cgstPct,
        cgstAmt: PdfService.formatIndianAmount(split.cgst),
        sgstPct: split.sgstPct,
        sgstAmt: PdfService.formatIndianAmount(split.sgst),
        igstPct: split.igstPct,
        igstAmt: PdfService.formatIndianAmount(split.igst),
      };
    });

    const totals = (invoice.items || []).reduce(
      (acc: any, line: any) => {
        const s = PdfService.splitGstLine(line, isInterState);
        return {
          taxable: acc.taxable.plus(s.taxable),
          cgst: acc.cgst.plus(s.cgst),
          sgst: acc.sgst.plus(s.sgst),
          igst: acc.igst.plus(s.igst),
        };
      },
      { taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0) },
    );

    const statusLabel = invoice.status === 'PARTIALLY_PAID' ? 'PARTIAL' : invoice.status;
    const customerAddressParts = [dealerAddr?.addressLine1, dealerAddr?.city, dealerAddr?.state]
      .filter(Boolean)
      .join(', ');

    const paymentDetailsLines: string[] = [];
    if ((invoice.allocations || []).length > 0) {
      for (const a of invoice.allocations) {
        const ref = a.payment?.transactionRef ? ` • Ref: ${a.payment.transactionRef}` : '';
        paymentDetailsLines.push(
          `${a.payment?.paymentMode || 'Payment'}: INR ${PdfService.formatIndianAmount(a.allocatedAmount)}${ref}`,
        );
      }
    } else {
      paymentDetailsLines.push(`Payment Terms: ${invoice.paymentTerms || 'Net 30 Days'}`);
      paymentDetailsLines.push(`Balance Due: INR ${PdfService.formatIndianAmount(invoice.outstandingAmount)}`);
    }

    const noteParts: string[] = [];
    if (invoice.order?.orderNumber) noteParts.push(`Order ${invoice.order.orderNumber}`);
    if (invoice.appliedOfferCode) noteParts.push(`Offer ${invoice.appliedOfferCode} (${Number(invoice.discountPercent)}% OFF)`);
    if (invoice.notes) noteParts.push(invoice.notes);

    // Dynamic UPI Payment QR Code (never active for VOID/cancelled or fully PAID invoices)
    const upiId = String(settings.upiId || '').trim();
    const payeeName = String(settings.upiPayeeName || bizName).trim();
    const payableDecimal = new Decimal(invoice.outstandingAmount?.toString() || '0').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let upiQr: {
      buffer?: Buffer | null;
      upiId?: string | null;
      payableAmount?: string | null;
      statusNotice?: string | null;
    };

    if (invoice.status === 'VOID') {
      upiQr = { buffer: null, statusNotice: 'INVOICE CANCELLED\nDO NOT PAY' };
    } else if (payableDecimal.lte(0) || invoice.status === 'PAID') {
      upiQr = { buffer: null, statusNotice: 'PAID IN FULL\nNo Balance Due' };
    } else if (upiId && /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upiId)) {
      const upiParams = new URLSearchParams({
        pa: upiId,
        pn: payeeName,
        am: payableDecimal.toFixed(2),
        cu: 'INR',
        tn: `Invoice ${invoice.invoiceNumber}`,
        tr: invoice.invoiceNumber,
      });
      const upiUri = `upi://pay?${upiParams.toString()}`;
      const qrBuffer = await QRCode.toBuffer(upiUri, {
        type: 'png',
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 180,
      });
      upiQr = {
        buffer: qrBuffer,
        upiId,
        payableAmount: PdfService.formatIndianAmount(payableDecimal),
        statusNotice: null,
      };
    } else {
      upiQr = { buffer: null, statusNotice: 'Set UPI ID in\nCompany Settings' };
    }

    const bankDetails = {
      holderName: settings.bankAccountHolderName || null,
      bankName: settings.bankName || null,
      accountNumber: settings.bankAccountNumber || null,
      ifscCode: settings.bankIfscCode || null,
      branch: settings.bankBranch || null,
    };

    return this.renderBoxedGstDocument({
      docHeading: 'TAX INVOICE',
      docNumber: invoice.invoiceNumber,
      docDate: new Date(invoice.invoiceDate),
      statusTag: `WHOLESALE | ${statusLabel}`,
      partyLabel: 'BILL TO',
      detailsLabel: 'INVOICE DETAILS',
      bizName,
      bizLogo: settings.businessLogo || null,
      bizAddress,
      bizPhone: settings.businessPhone || null,
      bizEmail: settings.businessEmail || null,
      bizGstin: settings.gstin || null,
      currencyCode: settings.currencyCode || 'INR',
      customerName: invoice.dealer?.businessName || 'Dealer',
      customerAddress: customerAddressParts || dealerState,
      customerMobile: invoice.dealer?.mobile || '',
      customerGstin: invoice.dealer?.gstin,
      placeOfSupply: dealerState,
      isInterState,
      paymentSummary,
      paymentDetailsLines,
      items,
      subtotal: PdfService.formatIndianAmount(totals.taxable),
      discount: PdfService.formatIndianAmount(invoice.discountAmount || 0),
      cgstTotal: PdfService.formatIndianAmount(totals.cgst),
      sgstTotal: PdfService.formatIndianAmount(totals.sgst),
      igstTotal: PdfService.formatIndianAmount(totals.igst),
      grandTotalLabel: 'Invoice total',
      grandTotal: PdfService.formatIndianAmount(invoice.totalAmount),
      receivedAmount: PdfService.formatIndianAmount(invoice.paidAmount),
      balanceDue: PdfService.formatIndianAmount(invoice.outstandingAmount),
      accountOutstanding: PdfService.formatIndianAmount(invoice.dealer?.outstandingBalance ?? invoice.outstandingAmount),
      noteLine: noteParts.join(' • '),
      bankDetails,
      upiQr,
    });
  }

  /**
   * Generates a Payment Receipt PDF using the exact same A4 Portrait Boxed GST format.
   */
  async generatePaymentReceiptPdf(payment: any, settings: Record<string, any>): Promise<Buffer> {
    const bizName = settings.businessName || 'Saraswati Agro Industries';
    const bizAddress = String(settings.businessAddress || 'Maharashtra');
    const dealerAddr = payment.dealer?.addresses?.[0];
    const dealerState = dealerAddr?.state || 'Maharashtra';
    const isInterState = Boolean(
      dealerState && bizAddress && !bizAddress.toLowerCase().includes(dealerState.toLowerCase()),
    );

    const customerAddressParts = [dealerAddr?.addressLine1, dealerAddr?.city, dealerAddr?.state]
      .filter(Boolean)
      .join(', ');

    // Build line items from allocated invoice(s), or a clean payment row if unallocated/on-account
    const allocations = payment.allocations || [];
    const items: any[] = [];
    let subtotalAcc = new Decimal(0);
    let discountAcc = new Decimal(0);
    let cgstAcc = new Decimal(0);
    let sgstAcc = new Decimal(0);
    let igstAcc = new Decimal(0);
    let invoiceTotalAcc = new Decimal(0);
    let invoiceBalanceAcc = new Decimal(0);

    if (allocations.length > 0 && allocations[0]?.invoice?.items?.length > 0) {
      let sr = 1;
      for (const alloc of allocations) {
        const inv = alloc.invoice;
        discountAcc = discountAcc.plus(inv.discountAmount || 0);
        invoiceTotalAcc = invoiceTotalAcc.plus(inv.totalAmount || 0);
        invoiceBalanceAcc = invoiceBalanceAcc.plus(inv.outstandingAmount || 0);
        for (const line of inv.items || []) {
          const split = PdfService.splitGstLine(line, isInterState);
          const gstAmt = new Decimal(split.cgst).plus(split.sgst).plus(split.igst);
          const gstPctNum = Number(line.taxRate?.toString() || '0');
          const gstPctLabel = Number.isInteger(gstPctNum) ? `${gstPctNum}%` : `${gstPctNum.toFixed(2)}%`;
          const qtyNum = Number(split.qty);
          const qtyLabel = Number.isNaN(qtyNum)
            ? split.qty
            : Number.isInteger(qtyNum)
              ? String(qtyNum)
              : qtyNum.toFixed(2).replace(/\.?0+$/, '');
          subtotalAcc = subtotalAcc.plus(split.taxable);
          cgstAcc = cgstAcc.plus(split.cgst);
          sgstAcc = sgstAcc.plus(split.sgst);
          igstAcc = igstAcc.plus(split.igst);
          items.push({
            sr: sr++,
            name: `${split.productName} (${inv.invoiceNumber})`,
            hsn: split.hsn,
            qty: qtyLabel,
            rate: PdfService.formatIndianAmount(split.rate),
            taxable: PdfService.formatIndianAmount(split.taxable),
            gstPct: gstPctLabel,
            gstAmt: PdfService.formatIndianAmount(gstAmt),
            amount: PdfService.formatIndianAmount(split.itemTotal),
            cgstPct: split.cgstPct,
            cgstAmt: PdfService.formatIndianAmount(split.cgst),
            sgstPct: split.sgstPct,
            sgstAmt: PdfService.formatIndianAmount(split.sgst),
            igstPct: split.igstPct,
            igstAmt: PdfService.formatIndianAmount(split.igst),
          });
        }
      }
    } else {
      const amt = new Decimal(payment.amount || 0);
      subtotalAcc = amt;
      invoiceTotalAcc = amt;
      invoiceBalanceAcc = new Decimal(payment.dealer?.outstandingBalance || 0);
      items.push({
        sr: 1,
        name: `Payment Received (${payment.paymentMode})${payment.transactionRef ? ` — Ref: ${payment.transactionRef}` : ''}`,
        hsn: '-',
        qty: '1',
        rate: PdfService.formatIndianAmount(amt),
        taxable: PdfService.formatIndianAmount(amt),
        gstPct: '0%',
        gstAmt: '0.00',
        amount: PdfService.formatIndianAmount(amt),
        cgstPct: '0.00',
        cgstAmt: '0.00',
        sgstPct: '0.00',
        sgstAmt: '0.00',
        igstPct: '0.00',
        igstAmt: '0.00',
      });
    }

    const paymentDetailsLines = [
      `Payment No: ${payment.paymentNumber} | Mode: ${payment.paymentMode}`,
      ...(payment.transactionRef ? [`Reference / UTR: ${payment.transactionRef}`] : []),
      ...(allocations.length > 0
        ? [`Allocated Invoices: ${allocations.map((a: any) => a.invoice?.invoiceNumber).filter(Boolean).join(', ')}`]
        : [`Unallocated Advance: INR ${PdfService.formatIndianAmount(payment.unallocatedAmount || 0)}`]),
    ];

    const statusTag =
      allocations.length > 0 && invoiceBalanceAcc.greaterThan(0)
        ? 'RECEIPT | PARTIAL'
        : `RECEIPT | ${payment.verificationStatus || 'VERIFIED'}`;

    return this.renderBoxedGstDocument({
      docHeading: 'PAYMENT RECEIPT',
      docNumber: payment.receiptNumber,
      docDate: new Date(payment.paymentDate),
      statusTag,
      partyLabel: 'RECEIVED FROM',
      detailsLabel: 'RECEIPT DETAILS',
      bizName,
      bizLogo: settings.businessLogo || null,
      bizAddress,
      bizPhone: settings.businessPhone || null,
      bizEmail: settings.businessEmail || null,
      bizGstin: settings.gstin || null,
      currencyCode: settings.currencyCode || 'INR',
      customerName: payment.dealer?.businessName || 'Dealer',
      customerAddress: customerAddressParts || dealerState,
      customerMobile: payment.dealer?.mobile || '',
      customerGstin: payment.dealer?.gstin,
      placeOfSupply: dealerState,
      isInterState,
      paymentSummary: payment.paymentMode,
      paymentDetailsLines,
      items,
      subtotal: PdfService.formatIndianAmount(subtotalAcc),
      discount: PdfService.formatIndianAmount(discountAcc),
      cgstTotal: PdfService.formatIndianAmount(cgstAcc),
      sgstTotal: PdfService.formatIndianAmount(sgstAcc),
      igstTotal: PdfService.formatIndianAmount(igstAcc),
      grandTotalLabel: allocations.length > 0 ? 'Invoice total' : 'Receipt total',
      grandTotal: PdfService.formatIndianAmount(invoiceTotalAcc),
      receivedAmount: PdfService.formatIndianAmount(payment.amount),
      balanceDue: PdfService.formatIndianAmount(invoiceBalanceAcc),
      accountOutstanding: PdfService.formatIndianAmount(payment.dealer?.outstandingBalance || 0),
      noteLine: payment.notes || `Official payment receipt ${payment.receiptNumber}`,
    });
  }

  async generateDeliveryChallanPdf(dispatch: any, settings: Record<string, any>): Promise<Buffer> {
    return this.buildPdf({ size: 'A4', margin: 45 }, (doc) => {
      doc.fontSize(18).font('Helvetica-Bold').fillColor('#1b2a4a').text(settings.businessName || 'Business ERP');
      doc.fontSize(14).text('DELIVERY CHALLAN', { align: 'right' });
      doc.moveDown(1);
      doc.fontSize(10).font('Helvetica');
      doc.text(`Challan / Dispatch No: ${dispatch.dispatchNumber}`);
      doc.text(`Order Number: ${dispatch.order.orderNumber}`);
      doc.text(`Dealer: ${dispatch.order.dealer.businessName}`);
      doc.text(`Source Location: ${dispatch.sourceLocation.name}`);
      doc.text(`Dispatch Date: ${new Date(dispatch.dispatchedAt).toLocaleString('en-IN')}`);
      if (dispatch.vehicleNumber) doc.text(`Vehicle: ${dispatch.vehicleNumber}`);
      if (dispatch.transporterName) doc.text(`Transporter: ${dispatch.transporterName}`);
      doc.moveDown(1);
      doc.font('Helvetica-Bold').text('Dispatched Items:');
      doc.font('Helvetica');
      for (const item of dispatch.items) {
        doc.text(`- ${item.item.name} (${item.item.sku || 'N/A'}): ${Number(item.dispatchedQuantity)} ${item.item.uom?.code || ''}`);
      }
    });
  }

  /**
   * Generates a professional business Purchase Order PDF ready for suppliers.
   */
  async generatePurchaseOrderPdf(po: any, settings: Record<string, any>): Promise<Buffer> {
    const bizName = settings.businessName || 'Saraswati Agro Industries';
    const bizAddress = String(settings.businessAddress || 'Industrial Area, India');
    const bizPhone = settings.businessPhone || '';
    const bizEmail = settings.businessEmail || '';
    const bizGstin = settings.gstin || '';
    const bizLogo = settings.businessLogo || null;

    const fmtDate = (d?: Date | string | null) => {
      if (!d) return '-';
      const dt = new Date(d);
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      return `${dd}-${mm}-${dt.getFullYear()}`;
    };

    return this.buildPdf({ size: 'A4', margin: 36 }, (doc) => {
      const pageW = doc.page.width;
      const pageH = doc.page.height;
      const outerX = 36;
      const outerY = 36;
      const outerW = pageW - 72;
      const outerH = pageH - 84;
      const pad = 8;
      const innerX = outerX + pad;
      const innerW = outerW - pad * 2;

      const borderColor = '#1e293b';
      const navyFill = '#1b2a4a';
      const lightFill = '#e8eff7';
      const subtleFill = '#f8fafc';
      const darkText = '#0f172a';
      const mutedText = '#475569';

      doc.rect(outerX, outerY, outerW, outerH).lineWidth(0.9).strokeColor(borderColor).stroke();

      // 1. HEADER BOX
      const hY = outerY + pad;
      const hH = 84;
      const splitX = innerX + Math.round(innerW * 0.62);
      doc.rect(innerX, hY, innerW, hH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(splitX, hY).lineTo(splitX, hY + hH).lineWidth(0.75).strokeColor(borderColor).stroke();

      const logoSize = 58;
      const logoX = innerX + 8;
      const logoY = hY + 13;
      if (bizLogo && typeof bizLogo === 'string') {
        const match = bizLogo.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
        if (match) {
          try {
            doc.image(Buffer.from(match[2], 'base64'), logoX, logoY, {
              fit: [logoSize, logoSize],
              align: 'center',
              valign: 'center',
            });
          } catch {
            // keep blank
          }
        }
      }

      const textX = logoX + logoSize + 10;
      const textW = splitX - textX - 8;
      let by = hY + 9;
      doc.font('Helvetica-Bold').fontSize(13.5).fillColor(darkText).text(bizName, textX, by, { width: textW, lineBreak: false });
      by += 18;
      doc.font('Helvetica').fontSize(8).fillColor(mutedText).text(bizAddress, textX, by, { width: textW, height: 22 });
      by = Math.min(hY + 49, doc.y + 2);
      const contactLine = [bizPhone ? `Phone: ${bizPhone}` : '', bizEmail].filter(Boolean).join(' | ');
      if (contactLine) {
        doc.font('Helvetica').fontSize(7.6).fillColor(mutedText).text(contactLine, textX, by, { width: textW, lineBreak: false });
        by += 11;
      }
      if (bizGstin) {
        doc.font('Helvetica').fontSize(7.8).fillColor(mutedText).text(`GSTIN: ${bizGstin}`, textX, by, { width: textW, lineBreak: false });
      }

      const rightW = innerX + innerW - splitX - 16;
      doc.font('Helvetica-Bold').fontSize(13).fillColor(navyFill).text('PURCHASE ORDER', splitX + 8, hY + 10, { width: rightW, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(darkText).text(po.poNumber, splitX + 8, hY + 30, { width: rightW, align: 'right' });
      doc.font('Helvetica').fontSize(8.2).fillColor(darkText).text(`PO Date: ${fmtDate(po.orderDate)}`, splitX + 8, hY + 45, { width: rightW, align: 'right' });
      doc.font('Helvetica').fontSize(8).fillColor(mutedText).text(`Status: ${String(po.status).replace(/_/g, ' ')}`, splitX + 8, hY + 59, { width: rightW, align: 'right' });

      // 2. SUPPLIER & ORDER DETAILS BOX
      const pY = hY + hH + 8;
      const pH = 82;
      const partySplitX = innerX + Math.round(innerW * 0.56);
      doc.rect(innerX, pY, innerW, pH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(partySplitX, pY).lineTo(partySplitX, pY + pH).lineWidth(0.55).strokeColor(borderColor).stroke();

      const sup = po.supplier || {};
      const supW = partySplitX - innerX - 16;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(navyFill).text('SUPPLIER / VENDOR', innerX + 8, pY + 7);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(darkText).text(sup.name || '-', innerX + 8, pY + 19, { width: supW });
      doc.font('Helvetica').fontSize(7.8).fillColor(darkText).text(sup.address || 'Address not specified', innerX + 8, pY + 32, { width: supW, height: 22 });
      const supContact = [sup.contactPerson ? `Attn: ${sup.contactPerson}` : '', sup.mobile ? `Mob: ${sup.mobile}` : '', sup.email || '']
        .filter(Boolean)
        .join(' | ');
      doc.font('Helvetica').fontSize(7.6).fillColor(mutedText).text(supContact || '-', innerX + 8, pY + 55, { width: supW, lineBreak: false });
      if (sup.gstin) {
        doc.font('Helvetica').fontSize(7.6).fillColor(mutedText).text(`GSTIN: ${sup.gstin} | Code: ${sup.supplierCode || '-'}`, innerX + 8, pY + 67, { width: supW, lineBreak: false });
      }

      const detW = innerX + innerW - partySplitX - 14;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(navyFill).text('ORDER & DELIVERY DETAILS', partySplitX + 7, pY + 7, { width: detW });
      doc.font('Helvetica').fontSize(7.8).fillColor(darkText).text(`Expected Delivery: ${fmtDate(po.expectedDate)}`, partySplitX + 7, pY + 20, { width: detW });
      doc.font('Helvetica').fontSize(7.8).fillColor(darkText).text(
        `Payment Terms: ${po.paymentTerms || (sup.paymentTermsDays ? `Net ${sup.paymentTermsDays} Days` : 'As Agreed')}`,
        partySplitX + 7,
        pY + 32,
        { width: detW },
      );
      doc.font('Helvetica').fontSize(7.8).fillColor(darkText).text(
        `Delivery Details: ${po.deliveryDetails || bizAddress}`,
        partySplitX + 7,
        pY + 44,
        { width: detW, height: 32 },
      );

      // 3. LINE ITEMS TABLE
      const tY = pY + pH + 8;
      const tH = 316;
      const headerH = 24;
      const cols = [
        { key: 'sr', label: '#', w: 22, align: 'center' as const },
        { key: 'name', label: 'Raw Material / Product', w: 162, align: 'left' as const },
        { key: 'qty', label: 'Qty', w: 42, align: 'right' as const },
        { key: 'unit', label: 'Unit', w: 34, align: 'center' as const },
        { key: 'rate', label: 'Rate', w: 60, align: 'right' as const },
        { key: 'taxable', label: 'Subtotal', w: 62, align: 'right' as const },
        { key: 'gstPct', label: 'GST %', w: 34, align: 'right' as const },
        { key: 'gstAmt', label: 'GST Amt', w: 46, align: 'right' as const },
        { key: 'total', label: 'Total', w: 45.28, align: 'right' as const },
      ];

      doc.rect(innerX, tY, innerW, headerH).fill(lightFill);
      doc.rect(innerX, tY, innerW, tH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(innerX, tY + headerH).lineTo(innerX + innerW, tY + headerH).lineWidth(0.75).strokeColor(borderColor).stroke();

      let cx = innerX;
      cols.forEach((c, idx) => {
        if (idx > 0) {
          doc.moveTo(cx, tY).lineTo(cx, tY + tH).lineWidth(0.45).strokeColor(borderColor).stroke();
        }
        doc.font('Helvetica-Bold').fontSize(7.6).fillColor(darkText).text(c.label, cx + 3, tY + 7, { width: c.w - 6, align: c.align });
        cx += c.w;
      });

      let ry = tY + headerH;
      const maxRy = tY + tH - 18;
      (po.items || []).forEach((line: any, idx: number) => {
        const qty = new Decimal(line.orderedQuantity?.toString() || '0');
        const rate = new Decimal(line.unitRate?.toString() || '0');
        const taxRate = new Decimal(line.taxRate?.toString() || '0');
        const sub = qty.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const gstAmt = sub.mul(taxRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const total = sub.plus(gstAmt).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const label = `${line.item?.name || 'Item'}${line.item?.sku ? ` (${line.item.sku})` : ''}`;

        doc.font('Helvetica').fontSize(7.8);
        const nameH = doc.heightOfString(label, { width: cols[1].w - 6 });
        const rowH = Math.max(20, nameH + 10);
        if (ry + rowH > maxRy) return;

        const vals: Record<string, string> = {
          sr: String(idx + 1),
          name: label,
          qty: Number(qty.toString()).toString(),
          unit: line.item?.uom?.code || 'NOS',
          rate: PdfService.formatIndianAmount(rate),
          taxable: PdfService.formatIndianAmount(sub),
          gstPct: `${Number(taxRate.toString())}%`,
          gstAmt: PdfService.formatIndianAmount(gstAmt),
          total: PdfService.formatIndianAmount(total),
        };

        let rx = innerX;
        cols.forEach((c) => {
          doc
            .font(c.key === 'name' || c.key === 'total' ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(7.6)
            .fillColor(darkText)
            .text(vals[c.key], rx + 3, ry + 5, { width: c.w - 6, align: c.align });
          rx += c.w;
        });

        ry += rowH;
        doc.moveTo(innerX, ry).lineTo(innerX + innerW, ry).lineWidth(0.45).strokeColor(borderColor).stroke();
      });

      // 4. SUMMARY & TOTALS
      const sY = tY + tH + 10;
      const leftW = 290;
      const rightX = innerX + leftW + 12;
      const sumW = innerW - leftW - 12;

      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(darkText).text('AMOUNT IN WORDS', innerX, sY);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(darkText).text(
        PdfService.amountToInrWords(po.totalAmount?.toString() || '0'),
        innerX,
        sY + 12,
        { width: leftW },
      );

      let ny = sY + 38;
      if (po.notes) {
        doc.font('Helvetica-Bold').fontSize(7.6).fillColor(darkText).text('NOTES & INSTRUCTIONS', innerX, ny);
        doc.font('Helvetica').fontSize(7.6).fillColor(mutedText).text(po.notes, innerX, ny + 11, { width: leftW, height: 34 });
        ny += 46;
      }
      if (po.acceptedByName) {
        doc.font('Helvetica').fontSize(7.5).fillColor(mutedText).text(
          `Accepted By: ${po.acceptedByName} (${String(po.acceptedByRole || '').replace(/_/g, ' ')}) on ${fmtDate(po.acceptedAt)}`,
          innerX,
          ny,
          { width: leftW },
        );
      }

      const totalsRows = [
        { label: 'Subtotal', value: `INR ${PdfService.formatIndianAmount(po.subtotal || 0)}`, bold: false, fill: undefined },
        { label: 'Total GST', value: `INR ${PdfService.formatIndianAmount(po.taxAmount || 0)}`, bold: false, fill: subtleFill },
        { label: 'Grand Total', value: `INR ${PdfService.formatIndianAmount(po.totalAmount || 0)}`, bold: true, fill: lightFill },
      ];
      let ty = sY;
      const kvH = 22;
      for (const tr of totalsRows) {
        if (tr.fill) doc.rect(rightX, ty, sumW, kvH).fill(tr.fill);
        doc.rect(rightX, ty, sumW, kvH).lineWidth(0.55).strokeColor(borderColor).stroke();
        doc.font(tr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.4).fillColor(darkText)
          .text(tr.label, rightX + 6, ty + 6, { width: sumW * 0.45 });
        doc.font('Helvetica-Bold').fontSize(8.4).fillColor(darkText)
          .text(tr.value, rightX + sumW * 0.45, ty + 6, { width: sumW * 0.55 - 6, align: 'right' });
        ty += kvH;
      }

      // 5. TERMS & AUTHORIZED SIGNATURE FOOTER
      const fH = 82;
      const fY = outerY + outerH - pad - fH;
      const fSplit = innerX + Math.round(innerW * 0.58);
      doc.rect(innerX, fY, innerW, fH).lineWidth(0.75).strokeColor(borderColor).stroke();
      doc.moveTo(fSplit, fY).lineTo(fSplit, fY + fH).lineWidth(0.75).strokeColor(borderColor).stroke();

      doc.font('Helvetica-Bold').fontSize(7.8).fillColor(darkText).text('TERMS & CONDITIONS', innerX + 8, fY + 7);
      doc.font('Helvetica').fontSize(7.3).fillColor(mutedText)
        .text('1. Please quote PO number on all delivery challans and supplier invoices.', innerX + 8, fY + 20, { width: fSplit - innerX - 16 })
        .text('2. Materials are subject to warehouse inspection & quality verification upon receipt.', innerX + 8, fY + 34, { width: fSplit - innerX - 16 })
        .text('3. Notify immediately in case of any delivery delay or specification discrepancy.', innerX + 8, fY + 48, { width: fSplit - innerX - 16 });

      const sigW = innerX + innerW - fSplit - 16;
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(darkText)
        .text(`For ${bizName}`, fSplit + 8, fY + 8, { width: sigW, align: 'right' });
      doc.moveTo(fSplit + 24, fY + fH - 22).lineTo(innerX + innerW - 8, fY + fH - 22)
        .lineWidth(0.5).strokeColor('#94a3b8').stroke();
      doc.font('Helvetica').fontSize(7.8).fillColor(mutedText)
        .text('Authorized Signature & Stamp', fSplit + 8, fY + fH - 18, { width: sigW, align: 'right' });

      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
        .text(`${po.poNumber} | ${bizName}`, outerX, outerY + outerH + 10, { width: outerW - 60, lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b')
        .text('Page 1', outerX + outerW - 55, outerY + outerH + 10, { width: 55, align: 'right', lineBreak: false });
      doc.page.margins.bottom = savedBottom;
    });
  }
}
