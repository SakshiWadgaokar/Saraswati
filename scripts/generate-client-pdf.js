/**
 * Generates a client-facing executive PDF explaining Business ERP completely,
 * including native vector System Architecture Flowchart, Order-to-Cash + Partial Payment
 * Workflow Diagram, Inventory/Manufacturing/Scrap Flowchart, and Multi-Portal RBAC Diagram.
 *
 * Usage: node scripts/generate-client-pdf.js
 * Output: docs/Business_ERP_Client_Proposal_and_Architecture_Guide.pdf
 */
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const OUT_PATH = path.resolve(
  __dirname,
  '..',
  'docs',
  'Business_ERP_Client_Proposal_and_Architecture_Guide.pdf',
);

const C = {
  navy: '#1B2A4A',
  navyMid: '#263B66',
  blue: '#2563EB',
  blueLight: '#EFF6FF',
  blueBorder: '#93C5FD',
  teal: '#0F766E',
  tealLight: '#F0FDFA',
  tealBorder: '#5EEAD4',
  amber: '#B45309',
  amberLight: '#FFFBEB',
  amberBorder: '#FCD34D',
  emerald: '#047857',
  emeraldLight: '#ECFDF5',
  emeraldBorder: '#6EE7B7',
  purple: '#6D28D9',
  purpleLight: '#F5F3FF',
  purpleBorder: '#C4B5FD',
  rose: '#BE123C',
  roseLight: '#FFF1F2',
  roseBorder: '#FDA4AF',
  text: '#0F172A',
  muted: '#475569',
  subtle: '#64748B',
  border: '#CBD5E1',
  rowAlt: '#F8FAFC',
  white: '#FFFFFF',
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 44;
const W = PAGE_W - M * 2;
const BOTTOM = PAGE_H - 56;

function buildPdf() {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: M, bottom: M, left: M, right: M },
    bufferPages: true,
    info: {
      Title: 'Business ERP — Client Overview, Workflows & System Architecture Guide',
      Author: 'Business ERP',
      Subject: 'Complete Client Presentation, Workflow Diagrams & Architecture Flowcharts',
    },
  });

  function ensureSpace(h) {
    if (doc.y + h > BOTTOM) {
      doc.addPage();
      doc.y = M + 14;
    }
  }

  function newPage() {
    doc.addPage();
    doc.y = M + 14;
  }

  function sectionHeader(num, title, subtitle) {
    ensureSpace(90);
    if (doc.y > M + 22) doc.moveDown(0.5);
    const y = doc.y;
    doc.rect(M, y, 5, 24).fill(C.blue);
    doc
      .font('Helvetica-Bold')
      .fontSize(14.5)
      .fillColor(C.navy)
      .text(`${num}. ${title}`, M + 13, y + 3, { width: W - 13 });
    if (subtitle) {
      doc
        .font('Helvetica')
        .fontSize(9.2)
        .fillColor(C.subtle)
        .text(subtitle, M + 13, doc.y + 1, { width: W - 13 });
    }
    doc.moveDown(0.3);
    doc.moveTo(M, doc.y).lineTo(M + W, doc.y).lineWidth(0.8).strokeColor(C.border).stroke();
    doc.moveDown(0.45);
  }

  function subHeader(title) {
    ensureSpace(56);
    doc.moveDown(0.25);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.navyMid).text(title, M, doc.y, { width: W });
    doc.moveDown(0.22);
  }

  function para(text) {
    doc.font('Helvetica').fontSize(9.3).fillColor(C.text);
    const h = doc.heightOfString(text, { width: W, lineGap: 2.4 });
    ensureSpace(h + 8);
    doc.text(text, M, doc.y, { width: W, lineGap: 2.4 });
    doc.moveDown(0.38);
  }

  function bullets(items) {
    for (const it of items) {
      const lead = typeof it === 'object' ? it.lead : '';
      const body = typeof it === 'object' ? it.body : it;
      doc.font('Helvetica').fontSize(9);
      const h = doc.heightOfString((lead ? lead + ' ' : '') + body, { width: W - 15, lineGap: 2 });
      ensureSpace(h + 6);
      const y = doc.y;
      doc.circle(M + 5, y + 4.8, 2).fill(C.blue);
      if (lead) {
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor(C.text)
          .text(lead + ' ', M + 14, y, { width: W - 14, continued: true, lineGap: 2 });
        doc.font('Helvetica').fillColor(C.muted).text(body, { lineGap: 2 });
      } else {
        doc.font('Helvetica').fontSize(9).fillColor(C.text).text(body, M + 14, y, { width: W - 14, lineGap: 2 });
      }
      doc.moveDown(0.2);
    }
    doc.moveDown(0.15);
  }

  function callout(title, body, theme = 'blue') {
    const map = {
      blue: [C.blueLight, C.blue],
      emerald: [C.emeraldLight, C.emerald],
      amber: [C.amberLight, C.amber],
    };
    const [bg, bar] = map[theme] || map.blue;
    doc.font('Helvetica').fontSize(8.8);
    const bh = doc.heightOfString(body, { width: W - 24, lineGap: 2 });
    const boxH = bh + 27;
    ensureSpace(boxH + 8);
    const y = doc.y;
    doc.roundedRect(M, y, W, boxH, 4).fill(bg);
    doc.rect(M, y, 4, boxH).fill(bar);
    doc.font('Helvetica-Bold').fontSize(9.2).fillColor(C.navy).text(title, M + 12, y + 7, { width: W - 20 });
    doc.font('Helvetica').fontSize(8.8).fillColor(C.text).text(body, M + 12, y + 20, { width: W - 20, lineGap: 2 });
    doc.y = y + boxH + 8;
  }

  function drawTable(headers, rows, widths) {
    const px = 6;
    const py = 5;
    const hh = 21;

    function headerRow() {
      const y = doc.y;
      doc.rect(M, y, W, hh).fill(C.navy);
      let x = M;
      headers.forEach((h, i) => {
        doc.font('Helvetica-Bold').fontSize(8.3).fillColor(C.white).text(h, x + px, y + 6, { width: widths[i] - px * 2, lineBreak: false });
        x += widths[i];
      });
      doc.y = y + hh;
    }

    ensureSpace(hh + 26);
    headerRow();

    rows.forEach((r, ri) => {
      doc.font('Helvetica').fontSize(8.2);
      let maxH = 13;
      r.forEach((cell, i) => {
        const ch = doc.heightOfString(String(cell), { width: widths[i] - px * 2, lineGap: 1.4 });
        if (ch > maxH) maxH = ch;
      });
      const rh = maxH + py * 2;
      if (doc.y + rh > BOTTOM) {
        doc.addPage();
        doc.y = M + 14;
        headerRow();
      }
      const y = doc.y;
      if (ri % 2 === 1) doc.rect(M, y, W, rh).fill(C.rowAlt);
      doc.rect(M, y, W, rh).lineWidth(0.4).strokeColor(C.border).stroke();
      let x = M;
      r.forEach((cell, i) => {
        doc
          .font(i === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.2)
          .fillColor(i === 0 ? C.navy : C.text)
          .text(String(cell), x + px, y + py, { width: widths[i] - px * 2, lineGap: 1.4 });
        x += widths[i];
      });
      doc.y = y + rh;
    });
    doc.moveDown(0.5);
  }

  // ---- Vector Flowchart Helpers ----
  function drawNode(x, y, w, h, title, sub, fill, stroke, titleColor = C.navy) {
    doc.roundedRect(x, y, w, h, 5).fill(fill).lineWidth(1).strokeColor(stroke).stroke();
    if (sub) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .fillColor(titleColor)
        .text(title, x + 5, y + 6, { width: w - 10, align: 'center' });
      doc
        .font('Helvetica')
        .fontSize(7.1)
        .fillColor(C.muted)
        .text(sub, x + 5, y + 18, { width: w - 10, align: 'center', lineGap: 1 });
    } else {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .fillColor(titleColor)
        .text(title, x + 5, y + h / 2 - 5, { width: w - 10, align: 'center' });
    }
  }

  function drawArrow(x1, y1, x2, y2, label, color = C.navyMid, labelOffsetY = 0) {
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(1.2).strokeColor(color).stroke();
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = 6;
    doc
      .moveTo(x2, y2)
      .lineTo(x2 - len * Math.cos(angle - Math.PI / 6), y2 - len * Math.sin(angle - Math.PI / 6))
      .lineTo(x2 - len * Math.cos(angle + Math.PI / 6), y2 - len * Math.sin(angle + Math.PI / 6))
      .closePath()
      .fill(color);
    if (label) {
      const mx = (x1 + x2) / 2;
      const isHoriz = Math.abs(y2 - y1) < 6;
      const my = (y1 + y2) / 2 + (isHoriz ? -11 : 0) + labelOffsetY;
      doc.font('Helvetica-Bold').fontSize(6.7).fillColor(color);
      const lw = doc.widthOfString(label) + 6;
      doc.roundedRect(mx - lw / 2, my - 5.5, lw, 10.5, 2).fill('#FAFBFD');
      doc.fillColor(color).text(label, mx - lw / 2 + 3, my - 3.8, { lineBreak: false });
    }
  }

  function drawDiamond(cx, cy, rx, ry, text, fill = C.amberLight, stroke = C.amber) {
    doc
      .moveTo(cx, cy - ry)
      .lineTo(cx + rx, cy)
      .lineTo(cx, cy + ry)
      .lineTo(cx - rx, cy)
      .closePath()
      .fill(fill)
      .lineWidth(1)
      .strokeColor(stroke)
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(7.4)
      .fillColor(C.amber)
      .text(text, cx - rx + 8, cy - 8, { width: rx * 2 - 16, align: 'center', lineGap: 1 });
  }

  // ==========================================================================
  // PAGE 1 — CLIENT COVER PAGE
  // ==========================================================================
  doc.rect(0, 0, PAGE_W, 250).fill(C.navy);
  doc.rect(0, 250, PAGE_W, 6).fill(C.blue);

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#93C5FD')
    .text('CLIENT SOLUTION OVERVIEW  •  WORKFLOW DIAGRAMS  •  SYSTEM ARCHITECTURE', M, 44, {
      characterSpacing: 1,
    });

  doc.font('Helvetica-Bold').fontSize(33).fillColor(C.white).text('Business ERP', M, 72);

  doc
    .font('Helvetica')
    .fontSize(13)
    .fillColor('#E2E8F0')
    .text(
      'All-in-One Cloud Platform for Manufacturing, Multi-Warehouse Stock, Dealer Ordering, GST Billing, Partial Payment Tracking & Executive Analytics',
      M,
      118,
      { width: W, lineGap: 3.5 },
    );

  // Executive Highlight Cards on Cover
  const pillars = [
    ['5 Role Portals', 'Owner, Dealer, Factory, Accountant & Inventory'],
    ['22-Col GST Billing', 'Auto CGST/SGST/IGST & Instant Invoice PDFs'],
    ['Zero-Cost Cloud', 'Live 24/7 on Vercel HTTPS + Neon PostgreSQL'],
    ['100% Audited', 'Append-Only Ledgers & Role-Based Security'],
  ];
  const pw = (W - 24) / 4;
  pillars.forEach(([h, s], i) => {
    const px = M + i * (pw + 8);
    doc.roundedRect(px, 182, pw, 50, 5).fill(C.navyMid);
    doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C.white).text(h, px + 8, 191, { width: pw - 16 });
    doc.font('Helvetica').fontSize(7.2).fillColor('#CBD5E1').text(s, px + 8, 205, { width: pw - 16, lineGap: 1.2 });
  });

  // Executive Value Summary
  doc.y = 276;
  doc.font('Helvetica-Bold').fontSize(12.5).fillColor(C.navy).text('Why Business ERP Transforms Daily Operations', M, doc.y);
  doc.moveDown(0.35);
  para(
    'Business ERP replaces disconnected spreadsheets, WhatsApp order tracking, manual billing registers, and paper job cards with a single, live, cloud-hosted platform. Every department—from the Owner monitoring 19 live business KPIs, to Dealers placing orders and declaring full or partial payments, to Factory Technicians logging production and scrap—works off one synchronized database in real time.',
  );

  drawTable(
    ['Business Challenge Solved', 'How Business ERP Solves It Automatically'],
    [
      ['Manual Order & Credit Tracking', 'Dealers order directly online; automatic credit limit checks (Soft/Hard Block) & Owner 1-click approval.'],
      ['Delayed Invoicing & Payment Follow-Up', 'Approving an order immediately generates a GST Payment Invoice & notifies the dealer to pay (Full or Partial).'],
      ['Unclear Partial Payment Promises', 'Dealers must explicitly state partial payment reasons & balance dates; Owner verifies before ledger credit.'],
      ['Festive Discount Confusion (e.g., Diwali)', 'Owner launches 10% OFF festive offers -> auto-notifies all dealers -> 1-click server-enforced discount.'],
      ['Stock Mismatches & Silent Shrinkage', 'Append-only multi-warehouse stock ledger with stock reservations, WAC costing & approval-gated adjustments.'],
      ['Factory Material Loss & Costing Blindspots', 'Job Cards separate Issued vs. Consumed vs. Defective materials, return unused stock & compute unit cost.'],
      ['Complex GST Register & Billing Format', 'Built-in 22-column Retail & Wholesale GST Sales Register with auto CGST/SGST vs. IGST & PDF/Excel exports.'],
    ],
    [175, W - 175],
  );

  // Quick Guide Contents Box
  const gy = doc.y + 4;
  const toc = [
    ['Page 2', 'System Architecture Flowchart & Cloud Hosting Design (Vercel + Neon PostgreSQL)'],
    ['Page 3', 'Multi-Portal Experience & 6-Role Access Control Diagram (All Portal Logins)'],
    ['Page 4', 'Order-to-Cash, Instant Approval Invoice & Full/Partial Payment Workflow Flowchart'],
    ['Page 5', 'Promotional Festive Offers (Diwali Discount), 22-Column GST Billing & Catalog Features'],
    ['Page 6', 'Multi-Warehouse Inventory, Procurement (PO/GRN), Manufacturing Job Cards & Scrap Flowchart'],
    ['Page 7', 'Executive 19-KPI Dashboard, Reports Hub, Global Keyboard Shortcuts & Security/QA Summary'],
  ];
  const gh = 28 + toc.length * 15.5 + 8;
  doc.roundedRect(M, gy, W, gh, 6).fill(C.rowAlt).lineWidth(0.7).strokeColor(C.border).stroke();
  doc.font('Helvetica-Bold').fontSize(9.8).fillColor(C.navy).text('Inside This Client Guide', M + 12, gy + 9, { lineBreak: false });
  let ty = gy + 26;
  toc.forEach(([pg, desc]) => {
    doc.font('Helvetica-Bold').fontSize(8.2).fillColor(C.blue).text(pg, M + 12, ty, { width: 46, lineBreak: false });
    doc.font('Helvetica').fontSize(8.2).fillColor(C.text).text(desc, M + 60, ty, { width: W - 72, lineBreak: false });
    ty += 15.5;
  });

  // ==========================================================================
  // PAGE 2 — SYSTEM ARCHITECTURE FLOWCHART
  // ==========================================================================
  newPage();
  sectionHeader(
    '1',
    'System Architecture Flowchart',
    'Modern cloud-native architecture connecting all 5 portals through one secure API and database.',
  );

  para(
    'The platform runs on a unified, zero-duplication cloud architecture. Every browser and mobile device connects over encrypted HTTPS to the Next.js web application on Vercel, which securely proxies API calls same-origin to the centralized NestJS backend and Neon PostgreSQL 17 database.',
  );

  // --- VECTOR DIAGRAM 1: SYSTEM ARCHITECTURE FLOWCHART ---
  const d1Y = doc.y + 4;
  const d1H = 408;
  doc.roundedRect(M, d1Y, W, d1H, 8).fill('#FAFBFD').lineWidth(0.9).strokeColor(C.border).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor(C.navy)
    .text('SYSTEM ARCHITECTURE FLOWCHART — BUSINESS ERP CLOUD TOPOLOGY', M + 12, d1Y + 9, {
      width: W - 24,
      align: 'center',
    });

  // Layer 1: Client Devices / Portals
  const l1Y = d1Y + 28;
  doc.font('Helvetica-Bold').fontSize(7.2).fillColor(C.subtle).text('CLIENT LAYER (ANY BROWSER / PHONE)', M + 12, l1Y);
  const cW = (W - 44) / 4;
  const clients = [
    ['Owner / Admin', 'Executive Dashboard\nApprovals & Settings'],
    ['Dealer Portal', 'Place Orders, Offers\nPay Invoices & PDFs'],
    ['Factory Employee', 'Job Cards, Usage\nOutput & Scrap'],
    ['Accountant / Inv.', 'Verify Payments\nWarehouses & GRN'],
  ];
  clients.forEach(([t, s], i) => {
    drawNode(M + 12 + i * (cW + 6.5), l1Y + 11, cW, 44, t, s, C.blueLight, C.blueBorder, C.navy);
  });

  // Arrows from Clients to Layer 2 (Next.js Edge)
  const l2Y = l1Y + 82;
  drawArrow(M + W / 2, l1Y + 55, M + W / 2, l2Y + 9, 'HTTPS / TLS 1.3 (Encrypted)', C.blue, -6);

  // Layer 2: Frontend Presentation & Same-Origin Proxy
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.subtle).text('PRESENTATION & PROXY LAYER (VERCEL — apps/web)', M + 12, l2Y);
  drawNode(
    M + 12,
    l2Y + 10,
    W - 24,
    46,
    'Next.js 15 App Router Multi-Portal Web App (44 Routes + Recharts + Keyboard Shortcuts)',
    'Same-Origin /api/v1/* Rewrite Proxy  •  Zero CORS Issues  •  HttpOnly Cookie Forwarding  •  Responsive Mobile & Desktop UI',
    C.white,
    C.navyMid,
    C.navy,
  );

  // Arrow from Layer 2 to Layer 3 (NestJS API)
  const l3Y = l2Y + 84;
  drawArrow(M + W / 2, l2Y + 56, M + W / 2, l3Y + 9, 'REST JSON + JWT + CSRF + Idempotency-Key', C.navyMid, -7);

  // Layer 3: Centralized Backend API Container
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.subtle).text('APPLICATION & SECURITY LAYER (VERCEL SERVERLESS — apps/api)', M + 12, l3Y);
  doc.roundedRect(M + 12, l3Y + 10, W - 24, 108, 6).fill(C.purpleLight).lineWidth(1).strokeColor(C.purpleBorder).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(8.4)
    .fillColor(C.purple)
    .text('NestJS 11 Centralized REST API (/api/v1) + @erp/shared Zod & Permission Contracts', M + 20, l3Y + 16, {
      width: W - 40,
      align: 'center',
    });

  // Security Pipeline strip inside API
  const secBoxes = ['Helmet + Rate Limit', 'Argon2id + JWT Guard', 'RBAC Permissions', 'Idempotency & Audit'];
  const sbW = (W - 60) / 4;
  secBoxes.forEach((lbl, i) => {
    drawNode(M + 21 + i * (sbW + 6), l3Y + 31, sbW, 24, lbl, null, C.white, C.purpleBorder, C.purple);
  });

  // Domain Modules row inside API
  const modBoxes = [
    ['Orders & Offers', 'Approval, Credit\nFestive Discounts'],
    ['Finance & GST', '22-Col Register\nPartial Payments'],
    ['Inventory & PO', 'Multi-Warehouse\nWAC & GRN'],
    ['Factory & Scrap', 'Job Cards, Costing\nScrap Recovery'],
  ];
  modBoxes.forEach(([t, s], i) => {
    drawNode(M + 21 + i * (sbW + 6), l3Y + 62, sbW, 46, t, s, C.white, C.navyMid, C.navy);
  });

  // Arrows from Layer 3 to Layer 4 (Data & Services)
  const l4Y = l3Y + 148;
  const dBoxW = (W - 40) / 3;
  drawArrow(M + 12 + dBoxW / 2, l3Y + 118, M + 12 + dBoxW / 2, l4Y + 10, 'Prisma (Pooled)', C.teal, -7);
  drawArrow(M + W / 2, l3Y + 118, M + W / 2, l4Y + 10, 'PDFKit / ExcelJS', C.emerald, -7);
  drawArrow(M + W - 12 - dBoxW / 2, l3Y + 118, M + W - 12 - dBoxW / 2, l4Y + 10, 'Events & Alerts', C.amber, -7);

  // Layer 4: Data, Documents & Notifications
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.subtle).text('DATA, DOCUMENT & REAL-TIME LAYER', M + 12, l4Y);
  drawNode(
    M + 12,
    l4Y + 10,
    dBoxW,
    50,
    'Neon PostgreSQL 17',
    '60+ Normalized Tables\nDECIMAL(18,2) & Append-Only\nAtomic Sequence Locks',
    C.tealLight,
    C.tealBorder,
    C.teal,
  );
  drawNode(
    M + 20 + dBoxW,
    l4Y + 10,
    dBoxW,
    50,
    'Private PDF & Export Engine',
    'GST Bills, Receipts, Challans\nS3 / R2 Signed URLs +\nAuto-Regen Serverless PDFs',
    C.emeraldLight,
    C.emeraldBorder,
    C.emerald,
  );
  drawNode(
    M + 28 + dBoxW * 2,
    l4Y + 10,
    dBoxW,
    50,
    'Notification & Audit Engine',
    'In-App Bell + Socket.IO\nOffer & Payment Broadcasts\nImmutable Audit History',
    C.amberLight,
    C.amberBorder,
    C.amber,
  );

  doc.y = d1Y + d1H + 14;

  subHeader('Key Technical Advantages for the Business');
  bullets([
    { lead: '100% Free Cloud Hosting Ready:', body: 'Deployed across Vercel (Web + Serverless API) and Neon PostgreSQL with automatic HTTPS, zero server maintenance, and instant global access on phones, tablets, and office desktops.' },
    { lead: 'Single Source of Truth:', body: 'All stock counts, dealer balances, GST invoices, and production costs live in one PostgreSQL 17 database using exact DECIMAL math—eliminating rounding errors or conflicting spreadsheets.' },
    { lead: 'Easy Scale-Up Anytime:', body: 'Includes production Dockerfiles, docker-compose.yml, and render.yaml blueprints so the system can move to a dedicated India VPS (Mumbai/Bengaluru) or private cloud anytime with zero code rewrite.' },
  ]);

  // ==========================================================================
  // PAGE 3 — MULTI-PORTAL & RBAC ACCESS DIAGRAM
  // ==========================================================================
  newPage();
  sectionHeader(
    '2',
    'Multi-Portal Experience & Role-Based Access Control',
    'One unified login screen that adapts automatically to each user’s exact role and permissions.',
  );

  para(
    'Instead of managing separate websites or software licenses for dealers, factory staff, accountants, and managers, Business ERP provides one unified login portal (/login). The server verifies each user’s role and custom permission overrides on every single click and API request.',
  );

  // --- VECTOR DIAGRAM 2: 5-PORTAL RBAC ARCHITECTURE ---
  const d2Y = doc.y + 4;
  const d2H = 228;
  doc.roundedRect(M, d2Y, W, d2H, 8).fill('#FAFBFD').lineWidth(0.9).strokeColor(C.border).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(8.8)
    .fillColor(C.navy)
    .text('UNIFIED LOGIN & STRICT ROLE-BASED ISOLATION FLOW', M + 12, d2Y + 9, { width: W - 24, align: 'center' });

  // Top Login Node
  doc.roundedRect(M + W / 2 - 145, d2Y + 26, 290, 38, 5).fill(C.navy);
  doc.font('Helvetica-Bold').fontSize(8.6).fillColor(C.white).text('Unified Portal Login (/login) + RBAC Permission Engine', M + W / 2 - 140, d2Y + 32, { width: 280, align: 'center' });
  doc.font('Helvetica').fontSize(7.2).fillColor('#CBD5E1').text('Argon2id Verification • 5-Attempt Lockout • Rotating HttpOnly Sessions', M + W / 2 - 140, d2Y + 45, { width: 280, align: 'center' });

  // Horizontal bus line
  const busY = d2Y + 80;
  doc.moveTo(M + W / 2, d2Y + 64).lineTo(M + W / 2, busY).lineWidth(1.2).strokeColor(C.navyMid).stroke();
  const pCols = 5;
  const pGap = 6;
  const pW = (W - 24 - pGap * (pCols - 1)) / pCols;
  const firstCx = M + 12 + pW / 2;
  const lastCx = M + 12 + (pCols - 1) * (pW + pGap) + pW / 2;
  doc.moveTo(firstCx, busY).lineTo(lastCx, busY).lineWidth(1.2).strokeColor(C.navyMid).stroke();

  const portals = [
    { title: 'Admin / Owner', sub: '19 KPIs • Approvals\nPricing • Offers\nUsers • Audit Logs', fill: C.blueLight, stroke: C.blue, tc: C.navy, lock: 'FULL CONTROL' },
    { title: 'Dealer Portal', sub: 'Place Orders\nFestive Offers\nPay Invoices & PDF', fill: C.emeraldLight, stroke: C.emerald, tc: C.emerald, lock: 'OWN DATA ONLY' },
    { title: 'Employee Portal', sub: 'Assigned Job Cards\nMaterial Usage\nOutput & Scrap', fill: C.amberLight, stroke: C.amber, tc: C.amber, lock: 'NO FINANCIALS' },
    { title: 'Accountant', sub: 'Verify Payments\n22-Col GST Bills\nLedger & Expenses', fill: C.purpleLight, stroke: C.purple, tc: C.purple, lock: 'NO STOCK EDITS' },
    { title: 'Inventory Mgr', sub: 'Add Products & GST\nWarehouses & GRN\nIssues & Transfers', fill: C.tealLight, stroke: C.teal, tc: C.teal, lock: 'STOCK CONTROL' },
  ];

  portals.forEach((p, i) => {
    const px = M + 12 + i * (pW + pGap);
    const cx = px + pW / 2;
    drawArrow(cx, busY, cx, d2Y + 96, null, p.stroke);
    drawNode(px, d2Y + 97, pW, 84, p.title, p.sub, p.fill, p.stroke, p.tc);
    doc.roundedRect(px + 6, d2Y + 188, pW - 12, 16, 3).fill(p.stroke);
    doc.font('Helvetica-Bold').fontSize(6.4).fillColor(C.white).text(p.lock, px + 6, d2Y + 192.5, { width: pW - 12, align: 'center', lineBreak: false });
  });

  doc.y = d2Y + d2H + 14;

  subHeader('Complete Role & Portal Feature Breakdown');
  drawTable(
    ['Portal / Role', 'Key Daily Operations', 'Built-In Data Isolation & Security'],
    [
      ['Owner (Super Admin)', 'Executive 19-KPI dashboard, order approval, edit Cost/Selling/GST prices, launch Diwali/festive offers, verify payments, manage users/roles/settings & audit logs.', 'Unrestricted access; permissions cannot be accidentally revoked.'],
      ['Admin / Manager', 'Onboard dealers, approve & dispatch orders, manage warehouses, POs, employees, job cards, and scrap.', 'Financial permissions (payments, credit notes, expenses) stay locked unless explicitly enabled by Owner.'],
      ['Dealer Portal', 'Browse catalog, avail festive discounts, place orders, view approval payment invoices, declare Full or Partial payment with reason/UTR, download GST Bills & Receipts.', 'Strict server-side isolation: a dealer can NEVER view another dealer’s orders, prices, invoices, or balances.'],
      ['Employee / Factory', 'Mobile-friendly job card queue, record consumed & defective raw materials, request replacements, return unused stock, log finished output & scrap.', 'Zero visibility into dealer balances, selling prices, profit margins, or accounting data.'],
      ['Accountant', 'Review pending dealer payment declarations, verify/reject receipts, allocate multi-invoice payments, export 22-column GST Sales Register, manage expenses & credit notes.', 'Cannot modify warehouse inventory counts or factory production entries.'],
      ['Inventory Manager', 'Add unlimited products & inline categories, update Cost/Selling/GST/HSN, manage warehouses, opening stock, PO receipts (GRN), transfers, issues & scrap verification.', 'Stock adjustments require explicit Owner/Admin approval to prevent silent shrinkage.'],
    ],
    [102, 232, W - 334],
  );

  callout(
    'Ready-to-Test Portal Accounts (Pre-Seeded on Your Live Cloud Site)',
    'Owner: owner@businesserp.local / ChangeMe@2026!   |   Dealer: dealer@businesserp.local / Dealer@2026!   |   Employee: employee@businesserp.local / Employee@2026!   |   Accountant: accountant@businesserp.local / Accountant@2026!   |   Inventory: inventory@businesserp.local / Inventory@2026!',
    'emerald',
  );

  // ==========================================================================
  // PAGE 4 — ORDER-TO-CASH & PARTIAL PAYMENT WORKFLOW FLOWCHART
  // ==========================================================================
  newPage();
  sectionHeader(
    '3',
    'Order-to-Cash, Approval Invoice & Partial Payment Flowchart',
    'Complete automated flow from dealer order placement to payment verification and dispatch.',
  );

  para(
    'The diagram below shows how Business ERP handles every dealer order with complete financial transparency—automatically generating the payment invoice upon Owner approval and letting dealers declare full or partial payments with mandatory reasons for Owner verification.',
  );

  // --- VECTOR DIAGRAM 3: ORDER-TO-CASH + PARTIAL PAYMENT FLOWCHART ---
  const d3Y = doc.y + 4;
  const d3H = 408;
  doc.roundedRect(M, d3Y, W, d3H, 8).fill('#FAFBFD').lineWidth(0.9).strokeColor(C.border).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(8.8)
    .fillColor(C.navy)
    .text('END-TO-END DEALER ORDER, INVOICE & PARTIAL PAYMENT FLOWCHART', M + 12, d3Y + 9, { width: W - 24, align: 'center' });

  // Row 1 (Left -> Right): Step 1 -> Step 2 -> Decision (Credit)
  const r1Y = d3Y + 28;
  drawNode(M + 14, r1Y, 145, 48, '1. Dealer Places Order', 'Selects products + optional\nFestive Offer (e.g., DIWALI10)\nServer computes GST & Total', C.emeraldLight, C.emerald, C.emerald);
  drawArrow(M + 159, r1Y + 24, M + 185, r1Y + 24, null, C.navyMid);

  drawNode(M + 186, r1Y, 138, 48, '2. Credit & Stock Check', 'Checks available stock &\nCredit Limit (Soft / Hard Block)\nNotifies Owner & Manager', C.blueLight, C.blue, C.navy);
  drawArrow(M + 324, r1Y + 24, M + 351, r1Y + 24, null, C.navyMid);

  drawNode(M + 352, r1Y, 141, 48, '3. Owner Approves Order', 'Selects Source Warehouse\nReserves stock (not deducted)\nStatus -> APPROVED', C.blueLight, C.navy, C.navy);

  // Down arrow from Step 3 to Row 2 Right (Step 4)
  const r2Y = r1Y + 72;
  drawArrow(M + 422, r1Y + 48, M + 422, r2Y - 1, 'Atomic TX', C.blue);

  // Row 2 (Right -> Left): Step 4 -> Step 5 (draw boxes BEFORE arrow so label sits cleanly on top)
  drawNode(M + 278, r2Y, 215, 52, '4. Auto Payment Invoice & Notification', 'Generates GST Invoice (INV-YYYY-NNNNNN)\nDebits Dealer Ledger automatically\nAlerts Dealer: "Approved — Please Pay"', C.purpleLight, C.purple, C.purple);
  drawNode(M + 14, r2Y, 212, 52, '5. Dealer Clicks "Pay Now"', 'Sees "Payment Requested" banner on Dashboard\n& My Invoices. Enters Mode (UPI/NEFT/Cash)\nand Transaction Reference / UTR', C.emeraldLight, C.emerald, C.emerald);
  drawArrow(M + 278, r2Y + 28, M + 228, r2Y + 28, 'Notifies', C.purple);

  // Down arrow from Step 5 to Decision Diamond (Full vs Partial)
  const r3Y = r2Y + 78;
  drawArrow(M + 120, r2Y + 52, M + 120, r3Y - 2, null, C.amber);

  drawDiamond(M + 120, r3Y + 28, 76, 30, 'Full or Partial\nPayment?', C.amberLight, C.amber);

  // Two branches from Diamond -> Right side boxes
  drawNode(M + 259, r3Y - 6, 234, 34, '6A. Full Payment Submitted (PENDING)', 'Pays 100% balance due • Owner/Accountant notified', C.emeraldLight, C.emerald, C.emerald);
  drawNode(M + 259, r3Y + 34, 234, 42, '6B. Partial Payment + Mandatory Statement', 'Dealer MUST state partial reason & expected balance\ndate • Remaining balance shown • Owner alerted', C.amberLight, C.amber, C.amber);
  drawArrow(M + 196, r3Y + 18, M + 258, r3Y + 10, 'FULL', C.emerald);
  drawArrow(M + 196, r3Y + 38, M + 258, r3Y + 48, 'PARTIAL', C.amber);

  // Merge both 6A & 6B down to Row 4: Step 7 (Owner Verification)
  const r4Y = r3Y + 100;
  drawArrow(M + 376, r3Y + 76, M + 376, r4Y - 1, 'Pending Verification', C.navyMid);

  drawNode(M + 278, r4Y, 215, 54, '7. Owner / Accountant Verification', 'Reviews UTR & Partial Statement in Finance\n• Verify & Credit: Invoice (PARTIAL/PAID)\n• Reject: Sends reason to Dealer', C.blueLight, C.blue, C.navy);
  drawNode(M + 14, r4Y, 212, 54, '8. Dispatch, Challan & Delivery', 'Releases reservation & deducts stock\nLinks dispatch to existing invoice (no dup!)\nGenerates Challan & confirms delivery', C.tealLight, C.teal, C.teal);
  drawArrow(M + 278, r4Y + 29, M + 228, r4Y + 29, 'Receipt PDF', C.teal);

  // Footer note inside diagram
  doc
    .font('Helvetica-Bold')
    .fontSize(7.4)
    .fillColor(C.subtle)
    .text(
      'Accounting Safeguard: Cancelling an unpaid approved order automatically voids the invoice & posts a ledger reversal; paid orders require Credit Note / Reversal.',
      M + 14,
      d3Y + d3H - 17,
      { width: W - 28, align: 'center' },
    );

  doc.y = d3Y + d3H + 14;

  subHeader('Why This Approval-Invoice & Verification Flow Protects Your Business');
  bullets([
    { lead: 'Zero Phantom Payments:', body: 'When a dealer submits a payment, it stays PENDING until the Owner or Accountant confirms receipt in the bank/UPI and clicks "Verify & Credit". Only then does the ledger credit and the official Receipt PDF unlock.' },
    { lead: 'Full Accountability on Partial Payments:', body: 'Dealers cannot silently underpay—partial submissions require a written statement and expected balance date, permanently stored on the payment record and audit trail.' },
    { lead: 'Zero Double-Billing at Dispatch:', body: 'Because the GST invoice is already issued on approval, dispatching goods later automatically links to that exact invoice without creating a duplicate bill or double-debiting the dealer.' },
  ]);

  // ==========================================================================
  // PAGE 5 — FESTIVE OFFERS, 22-COLUMN GST BILLING & PRODUCT CATALOG
  // ==========================================================================
  newPage();
  sectionHeader(
    '4',
    'Promotional Offers, 22-Column GST Billing & Product Catalog',
    'Built-in festive promotions, exact Indian GST retail/wholesale registers, and live pricing control.',
  );

  subHeader('4.1 Festive & Promotional Discounts (e.g., Diwali 10% OFF)');
  para(
    'Whenever the Owner runs a seasonal scheme—such as 10% OFF for Diwali, Gudi Padwa, or bulk dealer incentives—creating the offer in Admin -> Offers immediately notifies every active dealer in their portal and displays a festive banner on their Dashboard.',
  );
  bullets([
    { lead: 'Instant Broadcast:', body: 'Owner sets Title, Promo Code (e.g., DIWALI10), Discount % or Flat Amount, Validity Dates, and Minimum Order Value. All dealers receive a live notification bell alert immediately.' },
    { lead: '1-Click Dealer Redemption:', body: 'Dealers click "Avail Offer" on their Dashboard banner -> opens Place Order with the discount pre-selected -> server validates dates & rules and applies the discount before GST.' },
  ]);

  subHeader('4.2 Standardized 22-Column GST Sales Register & Invoice PDFs');
  para(
    'Both the consolidated Sales Register (/finance/invoices & /reports) and every individual Bill PDF match your exact navy-header landscape GST bill format. Intra-state orders automatically split GST into CGST + SGST, while inter-state orders apply IGST.',
  );

  drawTable(
    ['Columns', 'Exact Fields Included', 'Automated System Logic'],
    [
      ['Cols 1 – 5', 'Sr, Sale Type, Invoice No, Date, Customer', 'Sequential numbering (INV-YYYY-NNNNNN), Retail/Wholesale tag, Dealer business name.'],
      ['Cols 6 – 10', 'Product Name, HSN, Qty, Rate, Taxable', 'Pulls HSN/SAC & selling rate; applies promotional discount to compute Taxable Value.'],
      ['Cols 11 – 16', 'CGST %, CGST, SGST %, SGST, IGST %, IGST', 'Compares Business State vs. Dealer State to split 50/50 CGST+SGST or 100% IGST automatically.'],
      ['Cols 17 – 18', 'Item Total, Grand Total', 'Exact Decimal(18,2) line total and full invoice Grand Total + Retail/Wholesale subtotals.'],
      ['Cols 19 – 22', 'Paid, Payment Type, Outstanding, Status', 'Live verified paid amount, payment modes (UPI/NEFT/Cash/Credit), balance due & PAID/PARTIAL badge.'],
    ],
    [68, 172, W - 240],
  );

  subHeader('4.3 Pre-Loaded Equipment Catalog, Live Pricing & Rapid Entry');
  para(
    'Your ERP comes pre-loaded with 7 dairy & agricultural equipment categories (30 products) and allows both the Owner and Inventory Manager to edit Cost Price, Selling Price, GST %, and HSN/SAC anytime, add new categories inline ("+ New Category"), and onboard multiple items rapidly via "Save & Add Another".',
  );

  drawTable(
    ['#', 'Equipment Category', 'Items', 'Sample Products Pre-Loaded in Live Database'],
    [
      ['1', 'Milking Machines', '12', 'Nano Single/Double Bucket, Oil & Dry Vacuum, Trolley & Fixed Cow/Buffalo Machines'],
      ['2', 'Chaff Cutters', '4', '2 HP & 3 HP Heavy Duty Chaff Cutters, Mini Chaff Cutter, Motorised Fodder Cutter'],
      ['3', 'Spare Parts & Accessories', '5', 'Milking Claw Assembly, Pulsator, Silicon Liners Set, Vacuum Pump Vanes, SS Lid'],
      ['4', 'Dairy & Milk Handling', '3', 'SS Milk Cans (40L / 20L), Milk Cream Separator, Digital Milk Weighing Scale'],
      ['5', 'Cow Comfort & Farm Care', '2', 'Heavy Duty Cow Rubber Mats, Automatic Cow Drinking Water Bowl'],
      ['6', 'Brush Cutters & Agri Tools', '2', '4-Stroke Backpack Brush Cutter, Handheld Agricultural Sprayer'],
      ['7', 'Power Sprayers & Washing', '2', 'HTP High-Pressure Power Sprayer, Portable Pressure Washer Pump'],
    ],
    [24, 138, 38, W - 200],
  );

  // ==========================================================================
  // PAGE 6 — INVENTORY, PROCUREMENT, MANUFACTURING & SCRAP FLOWCHART
  // ==========================================================================
  newPage();
  sectionHeader(
    '5',
    'Inventory, Procurement, Manufacturing & Scrap Flowchart',
    'Complete material custody from supplier receipt to factory assembly, finished goods, and scrap recovery.',
  );

  para(
    'Business ERP tracks every raw material and finished machine across unlimited warehouses, factory floors, and scrap yards. Weighted Average Cost (WAC) updates automatically on verified goods receipts, and factory Job Cards separate issued stock from actual consumption so nothing goes unaccounted for.',
  );

  // --- VECTOR DIAGRAM 4: INVENTORY + MANUFACTURING + SCRAP FLOWCHART ---
  const d4Y = doc.y + 4;
  const d4H = 362;
  doc.roundedRect(M, d4Y, W, d4H, 8).fill('#FAFBFD').lineWidth(0.9).strokeColor(C.border).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(8.8)
    .fillColor(C.navy)
    .text('PROCUREMENT, MULTI-WAREHOUSE, JOB CARD & SCRAP LIFECYCLE FLOWCHART', M + 12, d4Y + 9, {
      width: W - 24,
      align: 'center',
    });

  // Lane 1: Purchasing -> Main Warehouse (draw boxes first, then arrows with labels cleanly above)
  const p1Y = d4Y + 28;
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.teal).text('1. PURCHASING & MULTI-WAREHOUSE INVENTORY', M + 14, p1Y);
  drawNode(M + 14, p1Y + 11, 134, 46, 'Supplier Purchase Order', 'PO issued to supplier\n(Does NOT alter stock yet)\nTracks pending qty', C.white, C.teal, C.navy);
  drawNode(M + 186, p1Y + 11, 138, 46, 'Goods Receipt (GRN)', 'Logs Accepted vs. Rejected\nOnly Accepted enters stock\nRecalculates WAC cost', C.tealLight, C.teal, C.teal);
  drawNode(M + 362, p1Y + 11, 131, 46, 'Main Warehouse Stock', 'Multi-Location Balances\nTransfers • Low-Stock Alerts\nApproval-Gated Adjustments', C.blueLight, C.blue, C.navy);
  drawArrow(M + 148, p1Y + 36, M + 185, p1Y + 36, 'GRN', C.teal);
  drawArrow(M + 324, p1Y + 36, M + 361, p1Y + 36, 'Stock IN', C.teal);

  // Down arrow from Main Warehouse to Factory Material Issue
  const p2Y = p1Y + 86;
  drawArrow(M + 427, p1Y + 57, M + 427, p2Y + 10, 'Material Issue (Stock Out)', C.amber, -2);

  // Lane 2: Factory Job Cards (Right -> Left -> Output)
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.amber).text('2. MANUFACTURING JOB CARDS & SHOP-FLOOR CUSTODY', M + 14, p2Y);
  drawNode(M + 356, p2Y + 11, 137, 50, 'Job Card Created & Issued', 'JC-YYYY-NNNNNN assigned\nto Factory Employees\nTracks Issued Qty separately', C.amberLight, C.amber, C.amber);
  drawNode(M + 178, p2Y + 11, 142, 50, 'Employee Shop-Floor Log', 'Records Actual Consumed &\nDefective Qty • Requests\nReplacement • Returns Unused', C.amberLight, C.amber, C.navy);
  drawNode(M + 14, p2Y + 11, 128, 50, 'Finished Goods Receipt', 'Adds assembled machines to\nWarehouse Stock • Computes\nUnit Cost (Mat+Labor+OH)', C.emeraldLight, C.emerald, C.emerald);
  drawArrow(M + 356, p2Y + 38, M + 321, p2Y + 38, null, C.amber);
  drawArrow(M + 178, p2Y + 38, M + 143, p2Y + 38, 'Output', C.emerald);

  // Return Unused Material feedback arrow from Employee back up to Main Warehouse
  doc
    .moveTo(M + 249, p2Y + 11)
    .lineTo(M + 249, p1Y + 71)
    .lineTo(M + 384, p1Y + 71)
    .lineTo(M + 384, p1Y + 58)
    .lineWidth(1)
    .strokeColor(C.teal)
    .stroke();
  drawArrow(M + 384, p1Y + 65, M + 384, p1Y + 57, null, C.teal);
  doc.font('Helvetica-Bold').fontSize(6.7).fillColor(C.teal).text('Unused Return Restores Stock', M + 255, p1Y + 61);

  // Lane 3: Job Card Closure (left) + Scrap Recovery (right)
  const p3Y = p2Y + 94;
  doc.font('Helvetica-Bold').fontSize(7.1).fillColor(C.rose).text('3. CLOSURE AUDIT & SCRAP RECOVERY LIFECYCLE', M + 14, p3Y);
  drawNode(M + 14, p3Y + 12, 136, 52, 'Locked Job Card Closure', 'Prevents silent post-closure\nedits • Audited Reopen with\nmandatory reason if needed', C.blueLight, C.navy, C.navy);
  drawNode(M + 178, p3Y + 12, 142, 52, 'Scrap Logged & Verified', 'Unique SCRAP-YYYY-NNNNNN\nSupervisor verifies weight into\nScrap Storage location', C.roseLight, C.rose, C.rose);
  drawNode(M + 356, p3Y + 12, 137, 52, 'Scrap Sale / Reuse Value', 'Tracks Estimated Recovery vs.\nRealized Sale Value separately\nfor accurate P&L reporting', C.purpleLight, C.purple, C.purple);
  drawArrow(M + 78, p2Y + 61, M + 78, p3Y + 11, 'Lock', C.navy, -6);
  drawArrow(M + 249, p2Y + 61, M + 249, p3Y + 11, 'Defective / Waste', C.rose, -6);
  drawArrow(M + 320, p3Y + 40, M + 355, p3Y + 40, 'Dispose', C.rose);

  // Note at bottom of Diagram 4
  doc
    .font('Helvetica-Bold')
    .fontSize(7.4)
    .fillColor(C.subtle)
    .text(
      'Transparent Production Costing: If labor or factory overhead entries are missing on a Job Card, the system flags "Incomplete Costing" instead of hiding costs.',
      M + 14,
      d4Y + d4H - 18,
      { width: W - 28, align: 'center' },
    );

  doc.y = d4Y + d4H + 14;

  subHeader('Operational Highlights for Factory & Warehouse Teams');
  bullets([
    { lead: 'Low-Stock Alerts & Replenishment Costing:', body: 'Automatically detects items at or below reorder threshold across all warehouses and calculates the exact cash required to restock.' },
    { lead: 'Supplier Payables Tracking:', body: 'Matches supplier invoices and supplier payments against Purchase Orders so accounts payable stays clear.' },
    { lead: 'Mobile-First Employee Portal:', body: 'Factory technicians can update Job Cards, request replacement parts, and log scrap directly from a phone or tablet on the shop floor.' },
  ]);

  // ==========================================================================
  // PAGE 7 — EXECUTIVE ANALYTICS, SHORTCUTS, SECURITY & QA SUMMARY
  // ==========================================================================
  newPage();
  sectionHeader(
    '6',
    'Executive Dashboard, Keyboard Shortcuts, Security & Quality Assurance',
    'Live decision-making metrics, rapid keyboard navigation, and bank-grade data protection.',
  );

  subHeader('6.1 Executive Dashboard — 19 Live KPIs & Reports Hub');
  drawTable(
    ['Dashboard Area', 'Live Metrics & Interactive Visualizations'],
    [
      ['Sales & Collections', 'Total Sales Revenue, Cash Collected, Total Dealer Receivables, Overdue Receivables, Avg Order Value, Active Orders, Sales vs. Cash Collected Trend Chart'],
      ['Inventory & Purchasing', 'Total Stock Valuation (WAC), Low-Stock SKU Alerts, Replenishment Cost Estimate, Purchase Spend, Supplier Payables'],
      ['Manufacturing & Scrap', 'Active Job Cards, Finished Units Produced, Total Production Cost, Verified Scrap Qty, Estimated vs. Realized Scrap Recovery'],
      ['Reports & Exports', '22-Col GST Sales Register, Dealer Aging, Stock Valuation, Job Card Costing, Scrap Valuation & P&L — 1-click CSV, Excel (.xlsx) & PDF exports'],
    ],
    [130, W - 130],
  );

  subHeader('6.2 Built-In Global Keyboard Shortcuts (Hands-Free Speed)');
  drawTable(
    ['Shortcut', 'Action', 'Shortcut', 'Action'],
    [
      ['Ctrl + K  or  /', 'Open Global Search', 'G then D / O', 'Go to Dashboard / Orders'],
      ['Alt + N', 'Smart Quick-Create (Product / Order)', 'G then I / F', 'Go to Items / GST Invoices'],
      ['Shift + ?', 'Show Keyboard Shortcuts Help', 'G then P / L', 'Go to Payments / Dealer Ledger'],
      ['Esc', 'Close Any Open Modal / Menu', 'G then J / S / R', 'Go to Job Cards / Scrap / Reports'],
    ],
    [88, 165, 88, W - 341],
  );

  subHeader('6.3 Enterprise Security, Data Integrity & Quality Verification');
  bullets([
    { lead: 'Bank-Grade Authentication:', body: 'Argon2id password hashing, 10+ character password rules, automatic 15-minute lockout after 5 failed attempts, short-lived in-memory JWTs, rotating HttpOnly refresh cookies, and CSRF protection.' },
    { lead: 'Immutable Audit Trail & Zero Silent Edits:', body: 'Every approval, price/GST change, payment verification, stock adjustment, and job card reopen records actor, timestamp, IP address, and before/after values permanently in audit_logs.' },
    { lead: 'Duplicate-Click Protection (Idempotency):', body: 'All financial payments, dispatches, stock transfers, GRNs, and production receipts require unique Idempotency Keys so slow internet retries never create double payments or double stock deductions.' },
    { lead: 'Automated Backup & Verified Recovery:', body: 'Includes automated PostgreSQL pg_dump backup script with SHA-256 checksums, 30-day retention pruning, and clean-database restore verification.' },
  ]);

  callout(
    'Production Quality & Live Cloud Readiness',
    'Verified with 15/15 automated unit tests, 24/24 live PostgreSQL end-to-end business workflow scenarios, and live Backup/Restore Verification Drill (#25). Hosted 24/7 over encrypted HTTPS on Vercel + Neon PostgreSQL from your GitHub repository (SakshiWadgaokar/BusinessERP) with zero monthly infrastructure cost.',
    'emerald',
  );

  // ==========================================================================
  // HEADERS & FOOTERS WITH PAGE NUMBERS (zero extra-page overflow!)
  // ==========================================================================
  const range = doc.bufferedPageRange();
  const total = range.count;

  for (let i = 0; i < total; i++) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    if (i === 0) {
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(C.subtle)
        .text('Business ERP — Client Overview, Workflow Diagrams & System Architecture  |  Version 1.0', M, PAGE_H - 28, {
          width: W,
          align: 'center',
          lineBreak: false,
        });
      doc.page.margins.bottom = savedBottom;
      continue;
    }

    // Header
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.navy).text('BUSINESS ERP', M, 20, { lineBreak: false });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(C.subtle)
      .text('Client Solution Guide, Workflow Diagrams & System Architecture', M + 80, 20, {
        width: W - 80,
        align: 'right',
        lineBreak: false,
      });
    doc.moveTo(M, 33).lineTo(M + W, 33).lineWidth(0.5).strokeColor(C.border).stroke();

    // Footer
    doc.moveTo(M, PAGE_H - 38).lineTo(M + W, PAGE_H - 38).lineWidth(0.5).strokeColor(C.border).stroke();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(C.subtle)
      .text('Business ERP  •  Client Presentation & Architecture Guide', M, PAGE_H - 29, {
        width: W - 90,
        lineBreak: false,
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(C.navy)
      .text(`Page ${i + 1} of ${total}`, M + W - 85, PAGE_H - 29, {
        width: 85,
        align: 'right',
        lineBreak: false,
      });

    doc.page.margins.bottom = savedBottom;
  }

  return doc;
}

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
const doc = buildPdf();
const stream = fs.createWriteStream(OUT_PATH);
doc.pipe(stream);
doc.end();

stream.on('finish', () => {
  const stat = fs.statSync(OUT_PATH);
  console.log(`CLIENT_PDF_READY path=${OUT_PATH} bytes=${stat.size}`);
});
stream.on('error', (err) => {
  console.error('CLIENT_PDF_ERR', err);
  process.exit(1);
});
