import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

const PRIMARY_HEX = '2E520D';
const DARK_HEX = '1B2E07';
const ACCENT_BG = 'F0FDF4';
const CODE_BG = 'F8FAFC';
const BORDER_HEX = 'CBD5E1';
const MUTED_HEX = '475569';

const SYSTEM_ARCHITECTURE_MERMAID = `flowchart TB
  subgraph Clients["Client Layer (Browser / Mobile QR)"]
    AdminStaffUI["Staff & Admin SPA\\n(React 19 + TypeScript + Vite + Tailwind)"]
    CustomerQR["Customer QR Ordering SPA\\n(?customer=true&table=N)"]
    LocalStore["Browser LocalStorage\\n(Chime, Mute, Language, Active Order ID, Auto-Seed Flag)"]
    AudioPrint["Browser APIs\\n(Web Audio / WAV Chime + Window Print)"]
    ExcelQR["Client Libraries\\n(SheetJS xlsx, qrcode, Recharts, Lucide)"]
  end

  subgraph AppServer["Web Server (Node.js / Express — Port 3000)"]
    ExpressSrv["server.ts (Express 5)\\nGET /api/health + Static dist / Vite SPA Middleware"]
  end

  subgraph SupabasePlatform["Supabase BaaS"]
    SupaAuth["Supabase Auth\\n(Email/Password, Session, Password Reset,\\nNon-persisting Auth Helper for Admin User Create)"]
    SupaRealtime["Supabase Realtime\\n(postgres_changes Subscriptions)"]
    SupaRPC["PostgreSQL RPC & Functions\\n(is_admin(), adjust_product_stocks())"]
    subgraph PostgresDB["PostgreSQL Tables + RLS"]
      TUsers["users"]
      TProducts["products"]
      TTables["tables"]
      TOrders["orders"]
      TAudit["audit_logs"]
      TNotif["notifications"]
      TExp["expenses"]
      TBal["inventory_balances"]
      TLoss["sales_losses"]
    end
  end

  AdminStaffUI <--> LocalStore
  CustomerQR <--> LocalStore
  AdminStaffUI --> AudioPrint
  AdminStaffUI --> ExcelQR

  ExpressSrv -->|Serves SPA & /api/health| AdminStaffUI
  ExpressSrv -->|Serves SPA| CustomerQR

  AdminStaffUI <-->|Sign-in / Profile / Password| SupaAuth
  AdminStaffUI <-->|CRUD & Backup/Reset| PostgresDB
  AdminStaffUI -->|Atomic Stock Sync| SupaRPC
  CustomerQR <-->|Anon Menu Read, Table Status, Order CRUD| PostgresDB
  SupaRealtime -->|Live Table, Product, Order, Admin Sync| AdminStaffUI
  SupaRealtime -->|Live Order Status & Menu Sync| CustomerQR`;

const ADMIN_FLOW_MERMAID = `flowchart TD
  Start([Open App without ?customer=true]) --> AuthCheck{"Supabase Session\\n& Role = admin?"}
  AuthCheck -->|No| Login["Login Page\\n(Email / Password / Reset Email)"]
  Login -->|Success| AuthCheck
  AuthCheck -->|Yes| Shell["App Shell + Sidebar + Realtime Sync\\n(New Customer Order Toast & Chime)"]

  Shell --> Overview["Overview (Dashboard.tsx)\\nLive Orders Board / Table View"]
  Shell --> MenuPOS["Menu / POS (POS.tsx)"]
  Shell --> TablesPg["Table Management (Tables.tsx)"]
  Shell --> TxPg["Transactions (Transactions.tsx)"]
  Shell --> InvPg["Inventory (Inventory.tsx)"]
  Shell --> AnalyticsPg["Sales Analytics (SalesAnalytics.tsx)"]
  Shell --> SettingsPg["Settings (Settings.tsx)"]
  Shell --> ProfilePg["Profile Management (ProfileManagement.tsx)"]
  Shell --> SignOut{"Sign Out Confirm?"} -->|Yes| Login

  Overview --> OvFlow["Inspect Order Info & Queue\\nProceed Preparing -> Ready -> Delivered\\nAdd-on Charge / Drag-Drop Table Merge or Split\\nVerify Payment (% Discount + Cash Change) -> Receipt"]
  MenuPOS --> PosFlow["Search / Category Filter -> Cart\\nSelect Dine-In / Reservation + Table\\nApply Fixed ₱ Discount + Payment Method -> Receipt"]
  TablesPg --> TabFlow["Add/Edit Tables -> Generate Printable QR URLs\\nManage Order in POS or Settle Table\\n(Money Received, Change, Sync QR Orders) -> Receipt"]

  TxPg --> TxSub{"Open Drill-Down Report?"}
  TxSub -->|Total Revenue| RevPg["Total Revenue Summary\\n(Revenue, COGS, Expenses, Net Profit)"]
  TxSub -->|Today| DayPg["Today's Sales\\n(Hourly Breakdown + CSV Export)"]
  TxSub -->|Weekly| WkPg["Weekly Sales\\n(Daily Trend -> Inspect Day)"]
  TxSub -->|Monthly| MoPg["Monthly Sales\\n(Calendar Grid -> Inspect Day)"]

  InvPg --> InvFlow["CRUD Menu Products + Quick Restock\\nRecord & Track Operational Expenses"]
  AnalyticsPg --> AnFlow["Revenue / Expense / Loss Charts\\nBeginning Balances & Stock Valuation\\nRecord Sales Losses"]

  SettingsPg --> SetFlow{"Settings Action"}
  SetFlow --> ThemeSet["Color Theme Presets"]
  SetFlow --> BackupSet["Download Excel Backup / Excel Template\\nUpload & Merge or Replace Data"]
  SetFlow --> UserSet["Create/Edit/Delete Users\\n(Writes mock entry to notifications)"]
  SetFlow --> AuditSet["Filter & Search System Audit Trail"]
  SetFlow --> ResetSet["Reset to Default\\n(Clears all non-user tables + sets skip_auto_seed)"]

  ProfilePg --> ProfFlow["Update Username or Change Password\\n(Re-authenticates via supabaseAuthHelper)"]`;

const STAFF_FLOW_MERMAID = `flowchart TD
  Start([Open App without ?customer=true]) --> AuthCheck{"Supabase Session\\n& Role = staff?"}
  AuthCheck -->|No| Login["Login Page\\n(Email / Password / Forgot Password)"]
  Login -->|Success| AuthCheck
  AuthCheck -->|Yes| StaffShell["App Shell + Restricted Sidebar\\n(Allowed: Overview & Menu only)"]

  StaffShell --> ViewGate{"Requested View in\\nDASHBOARD or POS?"}
  ViewGate -->|No / Blocked| Fallback["Redirect to Overview /\\nAccess Restricted Screen"]

  ViewGate -->|DASHBOARD| Overview["Overview (Live Orders)\\nChannel Filter + Chime Selector/Mute"]
  Overview --> LiveChoice{"Order / Table Action"}
  LiveChoice -->|New Order| OrderInfo["Order Information Modal\\n(Itemized List + Queue Position)\\nProceed to Preparing (Deducts Stock)"]
  LiveChoice -->|Preparing / Ready| Advance["Mark Ready -> Mark Delivered"]
  LiveChoice -->|Table View Drag| MergeSplit["Merge / Combine Tables or Split Table\\n(Consolidates Active Orders & Stock Map)"]
  LiveChoice -->|Awaiting Payment| AddOnOrPay["Optional Add-On Charge -> Verify Payment\\n(% Discount, Payment Amount, Live Change)\\nConfirm Paid -> Receipt Modal"]

  ViewGate -->|POS| POS["Menu / POS Screen"]
  POS --> CartFlow["Filter Products & Add to Cart\\nChoose Dine-In or Reservation + Table\\nOptional Fixed ₱ Discount & Notes"]
  CartFlow --> Checkout["Confirm Payment (Cash / GCash / Card / Bank)\\nSave Order + Deduct Stock + Print Receipt"]

  StaffShell --> Logout["Sign Out Modal"] --> Login`;

const CUSTOMER_FLOW_MERMAID = `flowchart TD
  Scan([Scan Table QR: ?customer=true&table=N]) --> TableCheck{"Table Reserved\\nby another party?"}
  TableCheck -->|Yes| ReservedScreen["Reserved Table Notice\\nSwitch to an Empty Table or Privacy Policy"]
  ReservedScreen -->|Switch Table| Splash
  TableCheck -->|No| Splash["Splash Screen\\n(EN/TL Toggle, Privacy Policy, How to Order)"]

  Splash -->|How to Order| Guide["How to Order Guide"] --> Splash
  Splash -->|Privacy Policy| Privacy["Privacy Policy Page"] --> Splash
  Splash -->|Start Ordering| Menu["Menu Screen\\n(Search, Categories, Stock Check, Cart)"]

  Menu --> Place{"Place Order\\n(Name, Dine-In / Takeout, Notes)"}
  Place --> Cancellable["5-Min Cancellable Window\\n(Customer Order Tracker)"]
  Cancellable -->|Cancel Order| Cancelled["Order Cancelled Notice"] --> Menu
  Cancellable -->|Proceed Immediately or Timer Expires| Pending["Status: Pending\\n(Alerts Staff with Chime & Toast)"]

  Pending --> Preparing["Status: Confirmed / Preparing"]
  Preparing --> Ready["Status: Ready for Serving / Pickup"]
  Ready --> Delivered["Status: Delivered"]

  Delivered --> AddMore{"Order Additional Items?"}
  AddMore -->|Yes| MenuAdd["Add Extra Dishes to Existing Order\\n(Resets stage to Pending & Notifies Staff)"] --> Pending
  AddMore -->|No / Ready to Pay| PayChoice{"Select Payment Method"}

  PayChoice -->|GCash| GCashForm["Enter Account Number & Holder\\nInstant Confirm -> Paid"]
  PayChoice -->|Cash| CashWait["Set status: awaiting_cash\\nPay at Counter -> Staff Confirms"]

  GCashForm --> Receipt["Digital Order Receipt\\n(Items, VAT, Add-ons, Discounts, Total, Change)"]
  CashWait --> Receipt
  Receipt -->|Start New Order| Menu`;

const h1 = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 120 },
    border: { bottom: { color: PRIMARY_HEX, style: BorderStyle.SINGLE, size: 12, space: 4 } },
    children: [new TextRun({ text, bold: true, color: DARK_HEX, size: 32 })],
  });

const h2 = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    children: [new TextRun({ text, bold: true, color: PRIMARY_HEX, size: 26 })],
  });

const h3 = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 180, after: 80 },
    children: [new TextRun({ text, bold: true, color: '0F172A', size: 22 })],
  });

const p = (text: string, options?: { boldPrefix?: string; italic?: boolean; spaceAfter?: number }) => {
  const children: TextRun[] = [];
  if (options?.boldPrefix) {
    children.push(new TextRun({ text: options.boldPrefix, bold: true, color: '0F172A', size: 21 }));
  }
  children.push(
    new TextRun({
      text,
      italics: options?.italic,
      color: '334155',
      size: 21,
    })
  );
  return new Paragraph({
    spacing: { after: options?.spaceAfter ?? 110, line: 276 },
    children,
  });
};

const bullet = (boldPrefix: string, text: string, level = 0) =>
  new Paragraph({
    bullet: { level },
    spacing: { after: 80, line: 264 },
    children: [
      ...(boldPrefix
        ? [new TextRun({ text: boldPrefix, bold: true, color: '0F172A', size: 20 })]
        : []),
      new TextRun({ text, color: '334155', size: 20 }),
    ],
  });

const callout = (title: string, body: string) =>
  new Paragraph({
    spacing: { before: 120, after: 160, line: 264 },
    shading: { fill: ACCENT_BG, type: ShadingType.CLEAR },
    border: {
      left: { color: PRIMARY_HEX, style: BorderStyle.SINGLE, size: 24, space: 8 },
      top: { color: 'BBF7D0', style: BorderStyle.SINGLE, size: 4, space: 4 },
      bottom: { color: 'BBF7D0', style: BorderStyle.SINGLE, size: 4, space: 4 },
      right: { color: 'BBF7D0', style: BorderStyle.SINGLE, size: 4, space: 4 },
    },
    children: [
      new TextRun({ text: `${title}: `, bold: true, color: DARK_HEX, size: 20 }),
      new TextRun({ text: body, color: '1E293B', size: 20 }),
    ],
  });

const mermaidBlock = (title: string, diagram: string) => {
  const lines = diagram.split('\n');
  return [
    new Paragraph({
      spacing: { before: 140, after: 60 },
      children: [
        new TextRun({
          text: `Mermaid.js Diagram — ${title}`,
          bold: true,
          color: PRIMARY_HEX,
          size: 20,
        }),
      ],
    }),
    ...lines.map(
      (line, idx) =>
        new Paragraph({
          spacing: {
            before: idx === 0 ? 80 : 0,
            after: idx === lines.length - 1 ? 140 : 20,
            line: 220,
          },
          shading: { fill: CODE_BG, type: ShadingType.CLEAR },
          border: {
            left: { color: PRIMARY_HEX, style: BorderStyle.SINGLE, size: 12, space: 6 },
            right: { color: BORDER_HEX, style: BorderStyle.SINGLE, size: 4, space: 4 },
            ...(idx === 0 ? { top: { color: BORDER_HEX, style: BorderStyle.SINGLE, size: 4, space: 4 } } : {}),
            ...(idx === lines.length - 1
              ? { bottom: { color: BORDER_HEX, style: BorderStyle.SINGLE, size: 4, space: 4 } }
              : {}),
          },
          children: [
            new TextRun({
              text: line.length > 0 ? line : ' ',
              font: 'Consolas',
              size: 16,
              color: '0F172A',
            }),
          ],
        })
    ),
  ];
};

const makeTable = (headers: string[], rows: string[][]) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (headerText) =>
            new TableCell({
              shading: { fill: DARK_HEX, type: ShadingType.CLEAR },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 6, color: DARK_HEX },
                bottom: { style: BorderStyle.SINGLE, size: 6, color: DARK_HEX },
                left: { style: BorderStyle.SINGLE, size: 4, color: PRIMARY_HEX },
                right: { style: BorderStyle.SINGLE, size: 4, color: PRIMARY_HEX },
              },
              children: [
                new Paragraph({
                  spacing: { before: 80, after: 80 },
                  children: [new TextRun({ text: headerText, bold: true, color: 'FFFFFF', size: 18 })],
                }),
              ],
            })
        ),
      }),
      ...rows.map(
        (row, rIdx) =>
          new TableRow({
            children: row.map(
              (cellText) =>
                new TableCell({
                  shading: { fill: rIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF', type: ShadingType.CLEAR },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
                    left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
                    right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
                  },
                  children: [
                    new Paragraph({
                      spacing: { before: 60, after: 60, line: 240 },
                      children: [new TextRun({ text: cellText, color: '334155', size: 18 })],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });

const pageBreak = () => new Paragraph({ children: [new PageBreak()] });

export const buildSystemManualDocument = (): Document => {
  const generatedDate = '2026-12-27';

  return new Document({
    title: 'MPSU Espresso — Complete System Manual',
    description:
      'Complete Technical Architecture Guide, Administrator Guide, Staff Guide, Customer QR Ordering Guide, and Known Gaps Reference for MPSU Espresso.',
    creator: 'MPSU Espresso System Documentation',
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 21, color: '334155' },
        },
      },
    },
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'MPSU Espresso — Complete System Manual',
                    color: MUTED_HEX,
                    size: 16,
                    italics: true,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'MPSU Espresso   |   Page ', color: MUTED_HEX, size: 16 }),
                  new TextRun({ children: [PageNumber.CURRENT], color: MUTED_HEX, size: 16 }),
                  new TextRun({ text: ' of ', color: MUTED_HEX, size: 16 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], color: MUTED_HEX, size: 16 }),
                ],
              }),
            ],
          }),
        },
        children: [
          // COVER HEADER
          new Paragraph({
            spacing: { before: 800, after: 120 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'MPSU ESPRESSO',
                bold: true,
                color: PRIMARY_HEX,
                size: 28,
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.TITLE,
            spacing: { before: 80, after: 160 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'Complete System & Operations Manual',
                bold: true,
                color: DARK_HEX,
                size: 48,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 320 },
            children: [
              new TextRun({
                text: 'Technical Architecture Guide  •  Administrator Guide  •  Staff Guide  •  Customer QR Guide  •  System Audit & Gaps',
                color: MUTED_HEX,
                size: 22,
              }),
            ],
          }),
          callout(
            'Document Baseline',
            `Generated ${generatedDate} directly from the live MPSU Espresso codebase (App.tsx, server.ts, supabase.ts, supabase/schema.sql, components/, pages/, and utils/). Every architecture component, user screen, and decision branch is documented 1-to-1 with the approved Mermaid.js system diagrams.`
          ),
          makeTable(
            ['Manual Section', 'Audience', 'Scope Covered'],
            [
              ['Part 1: Technical & Admin Architecture Guide', 'Developers & System Admins', 'Client SPA, Customer QR SPA, LocalStorage, Audio/Print, SheetJS/QR, Express 5 Server, Supabase Auth/Realtime/RPC/PostgreSQL RLS'],
              ['Part 2: Administrator User Guide', 'Restaurant Administrators', 'All Admin screens, Live Orders, POS, Table Layout & QR, Transactions & 4 Sales Reports, Inventory & Expenses, Analytics & Losses, Settings & Backup/Reset, Profile'],
              ['Part 3: Staff User Guide', 'Cashiers & Floor Staff', 'Login, Role Gate, Overview (Live Orders, Merge/Split, % Discount & Cash Change Verification), Menu/POS Checkout, Logout'],
              ['Part 4: Customer QR Self-Service Guide', 'Dining & Takeout Customers', 'QR Table Entry, Reserved Table Check, Bilingual Splash, How to Order, Privacy Policy, Menu/Cart, 5-Min Grace Window, Live Tracker, Add-On Orders, GCash/Cash, Receipt'],
              ['Part 5: Missing Routes & Unclear Logic', 'Maintainers & QA', '8 verified architectural gaps, RLS scope notes, query limits, and behavioral differences'],
            ]
          ),

          pageBreak(),

          // =========================================================================
          // PART 1: TECHNICAL & ADMIN ARCHITECTURE GUIDE
          // =========================================================================
          h1('Part 1: Technical & Administrator Architecture Guide'),
          p(
            'MPSU Espresso is a React 19 + TypeScript Single-Page Application (SPA) served by an Express 5 Node.js server (server.ts) on Port 3000 and backed by Supabase (PostgreSQL, Row-Level Security, Auth, RPC, and Realtime). A single deployment serves both the authenticated Staff/Admin console and the anonymous Customer QR self-service portal.'
          ),
          ...mermaidBlock('High-Level System Architecture', SYSTEM_ARCHITECTURE_MERMAID),

          h2('1.1 Client Layer (Browser / Mobile QR)'),

          h3('Component: AdminStaffUI — Staff & Admin SPA (App.tsx, components/, pages/)'),
          p(
            'Bootstrapped via index.tsx and wrapped in ErrorBoundary.tsx, AdminStaffUI runs when the URL contains neither ?customer=true nor ?table=.'
          ),
          bullet('View State Routing: ', 'Navigation uses an in-memory View enum (DASHBOARD, POS, TABLES, INVENTORY, HISTORY, TRANSACTIONS, TOTAL_REVENUE, DAILY_SALES, WEEKLY_SALES, MONTHLY_SALES, SETTINGS, PROFILE) rather than URL path routes.'),
          bullet('Role Enforcement Gate: ', 'STAFF_ALLOWED_VIEWS restricts staff users to View.DASHBOARD and View.POS. Calling onViewChange for any other View redirects staff to DASHBOARD or renders the "Access Restricted" screen.'),
          bullet('Permission Setup Recovery: ', 'If any Supabase query returns PostgreSQL error code 42501 ("permission denied"), App.tsx opens the "Supabase Permissions Setup Needed" modal containing copyable GRANT SQL (SUPABASE_GRANT_SQL) and a Retry button that increments dbSyncEpoch.'),

          h3('Component: CustomerQR — Customer QR Ordering SPA (pages/CustomerOrder.tsx)'),
          p(
            'Activated automatically by App.tsx whenever urlParams.get("customer") === "true" or urlParams.get("table") !== null (defaulting to Table 1 when ?table= is omitted).'
          ),
          bullet('Sub-Step Navigation: ', 'Switches between splash, how_to_order, privacy_policy, and menu using ?view=how-to-order, ?view=privacy-policy, and ?view=menu pushed to window.history.pushState (with browser Back support via popstate).'),
          bullet('Bilingual Dictionary: ', 'utils/customerTranslations.ts provides complete English (en) and Tagalog (tl) copy across all customer screens, errors, and receipts.'),
          bullet('Staff-Assisted Mode: ', 'Accepts an isStaffAssisted prop to skip splash/reserved checks and open directly on the Menu.'),

          h3('Component: LocalStore — Browser LocalStorage Keys'),
          makeTable(
            ['LocalStorage Key', 'Component', 'Stored Values & Lifecycle'],
            [
              ['mpsu_order_sound_muted', 'App.tsx / Dashboard', '"true" or "false". Persists Live Orders chime mute state across reloads.'],
              ['mpsu_order_chime_id', 'utils/notificationSound.ts', 'One of 6 chime IDs (default: classic_bell). Persists selected notification sound.'],
              ['mpsu_customer_lang', 'pages/CustomerOrder.tsx', '"en" or "tl". Remembers customer language preference on the mobile browser.'],
              ['mpsu_order_t<N>', 'pages/CustomerOrder.tsx', 'Active Order ID for Table N; restores live tracking on reload; cleared on cancel, expiry, or paid completion.'],
              ['mpsu_skip_auto_seed', 'App.tsx', '"true" after Admin executes Reset to Default, preventing auto-seeding of INITIAL_PRODUCTS and INITIAL_TABLES.'],
            ]
          ),

          h3('Component: AudioPrint — Browser APIs (Web Audio / WAV Chime + Window Print)'),
          bullet('Notification Chimes (utils/notificationSound.ts): ', 'Synthesizes 6 distinct multi-tone restaurant chimes via Web Audio API oscillators. Audio context is unlocked on the first pointerdown/keydown interaction; if Web Audio is unavailable or suspended, a generated base64 PCM WAV HTMLAudioElement fallback is played.'),
          bullet('Receipt Printing (components/InvoiceModal.tsx): ', 'Renders a printable receipt modal (itemized list, Subtotal, 12% VAT, Additional Amount, Discount + Details, Total, Money Received, Change) and triggers window.print() using @media print styles.'),

          h3('Component: ExcelQR — Client Libraries (SheetJS xlsx, qrcode, Recharts, Lucide)'),
          bullet('SheetJS (xlsx) via utils/databaseBackup.ts: ', 'Generates multi-sheet backup workbooks (mpsu-espresso-backup-YYYY-MM-DD.xlsx), blank data-population templates (mpsu-espresso-data-template.xlsx), and parses .xlsx, .xls, .csv, or .json files client-side.'),
          bullet('CSV Export (utils/salesHelpers.ts): ', 'Exports filtered order ledgers including Discount and Discount Details columns for Transactions and daily/weekly/monthly sales reports.'),
          bullet('QR Generation (qrcode in pages/Tables.tsx): ', 'Generates downloadable/printable QR PNG images encoding ${window.location.origin}?customer=true&table=<number>.'),
          bullet('Charting & Icons (Recharts & Lucide): ', 'Renders accounting P&L bars/areas, hourly/daily sales charts, and consistent UI icons.'),

          h2('1.2 Web Server Layer (server.ts — Express 5 on Port 3000)'),
          bullet('Health Endpoint: ', 'GET /api/health responds with HTTP 200 JSON { "status": "ok" }.'),
          bullet('Development Mode (NODE_ENV !== "production"): ', 'Creates a Vite dev server in middlewareMode: true (appType: "spa") and mounts vite.middlewares.'),
          bullet('Production Mode: ', 'Serves compiled static files from dist/ and routes all wildcard (*) GET requests to dist/index.html.'),
          callout(
            'Unused Dependencies Note',
            'package.json includes nodemailer and @google/genai (and index.html maps @google/genai), but server.ts contains no SMTP or AI proxy routes.'
          ),

          h2('1.3 Supabase BaaS Layer (supabase.ts & supabase/schema.sql)'),

          h3('Component: SupaAuth — Authentication & Dual-Client Session Isolation'),
          bullet('Primary Client (supabase): ', 'Configured with persistSession: true, autoRefreshToken: true, and detectSessionInUrl: true. Handles login, logout, password reset emails, session tracking, and self password updates.'),
          bullet('Non-Persisting Helper Client (supabaseAuthHelper): ', 'Configured with persistSession: false, autoRefreshToken: false, detectSessionInUrl: false. Used when Admin creates new users (signUp) and when Profile Management re-verifies the current password so the active session is never overwritten.'),
          bullet('Profile Resolution (resolveAuthSession): ', 'Queries public.users by authUser.id. If no row exists, assigns role = "admin" when email === "igorotcoders@gmail.com" (otherwise "staff") and upserts the profile.'),

          h3('Component: SupaRealtime — Live postgres_changes Subscriptions'),
          bullet('Core Channel (mpsu-core-*): ', 'Subscribes to *, public.products, public.tables, and public.orders for both Staff/Admin and anonymous Customer QR sessions. When a non-staff customer order enters pending status, Staff/Admin browsers play the selected chime and show newOrderAlert.'),
          bullet('Admin Channel (mpsu-admin-*): ', 'Subscribes to audit_logs, expenses, inventory_balances, sales_losses, and users strictly when currentUser.role === "admin".'),

          h3('Component: SupaRPC — PostgreSQL Stored Functions'),
          bullet('public.is_admin(): ', 'STABLE SECURITY DEFINER SQL helper returning true if the JWT email is igorotcoders@gmail.com or public.users.role = "admin" for auth.uid().'),
          bullet('public.adjust_product_stocks(deltas jsonb): ', 'SECURITY DEFINER PL/pgSQL function requiring auth.uid() IS NOT NULL. Atomically adjusts product stock (GREATEST(0, stock - qty_delta)). If RPC fails, App.tsx runs a direct read-and-update fallback on public.products.'),

          h3('Component: PostgresDB — Tables & Row-Level Security (RLS)'),
          makeTable(
            ['Table', 'Key Columns', 'SELECT Policy', 'INSERT / UPDATE / DELETE Policy'],
            [
              ['users', 'uid (PK), username, role, email, photo_url', 'Self or is_admin()', 'Insert/Update: self (staff only unless primary admin email) or is_admin(); Delete: is_admin()'],
              ['products', 'id (PK), name, price, category, image, stock, description', 'Public (true)', 'All writes: auth.uid() IS NOT NULL'],
              ['tables', 'id (PK), number (UNIQUE), name, seats, occupied_seats, status, active_order', 'Public (true)', 'Insert/Delete: auth.uid() IS NOT NULL; Update: true (with occupied_seats & status check for anon)'],
              ['orders', 'id (PK), items, total, payment_method, payment_status, status, discount_amount, discount_details, additional_amount, amount_tendered, change_amount, table_number, customer_order_status, type, stock_deducted_items', 'Public (true)', 'Insert/Update: true (anon QR + staff); Delete: is_admin()'],
              ['audit_logs', 'id (PK), timestamp, action, details, user_info, category', 'is_admin()', 'Insert: auth.uid() IS NOT NULL; Delete: is_admin()'],
              ['notifications', 'id (PK), recipient, subject, content, timestamp, status', 'auth.uid() IS NOT NULL', 'All writes: auth.uid() IS NOT NULL'],
              ['expenses', 'id (PK), title, category, amount (>0), date, notes, recorded_by', 'is_admin()', 'All writes: is_admin()'],
              ['inventory_balances', 'id (PK), product_id, unit_cost, selling_price, beginning_qty, beginning_value', 'is_admin()', 'All writes: is_admin()'],
              ['sales_losses', 'id (PK), title, reason, product_id, quantity, loss_amount, date', 'is_admin()', 'All writes: is_admin()'],
            ]
          ),

          pageBreak(),

          // =========================================================================
          // PART 2: ADMINISTRATOR USER GUIDE
          // =========================================================================
          h1('Part 2: Administrator User Guide'),
          p(
            'Every box and decision branch in the Administrator Flowchart below maps 1-to-1 to a dedicated step-by-step section in this chapter.'
          ),
          ...mermaidBlock('Administrator User Flowchart', ADMIN_FLOW_MERMAID),

          h2('2.1 Entry & Authentication (Start -> AuthCheck -> Login Page)'),
          bullet('Node [Start]: ', 'Open the application URL without ?customer=true or ?table= query parameters.'),
          bullet('Decision [AuthCheck — Supabase Session & Role = admin?]: ', 'App.tsx checks supabase.auth.getSession() and resolves the user profile.'),
          bullet('Branch [No -> Login Page]: ', 'Displays the "Sign in with email" form with Email, Password (show/hide toggle), Forgot password?, and Get Started button.'),
          bullet('Sign-In Validation & Error Paths: ', 'Submitting empty fields displays "Please enter both email and password." Invalid credentials display "Invalid credential or no user was found." Unverified accounts display "Please confirm your email address before signing in." Any other exception displays "Failed to sign in. Please try again."'),
          bullet('Forgot Password Decision Path: ', 'Clicking Forgot password? with an empty Email field shows "Enter your email address above first to reset your password." With a valid email, Supabase sends password reset instructions and displays a green confirmation banner.'),
          bullet('Branch [Yes -> Shell]: ', 'Authenticated Admin enters the main App Shell with full sidebar access and active Realtime sync.'),

          h2('2.2 App Shell, Sidebar, Realtime Alerts & Sign Out (Shell -> Sign Out Confirm?)'),
          bullet('Sidebar Navigation: ', 'Expand or collapse the left menu. Admin has access to Overview, Menu, Table Management, Transactions, Inventory, Sales Analytics, Settings, Profile Management, and Sign Out.'),
          bullet('New Customer Order Alert: ', 'When a customer QR order transitions to pending, the app plays the selected notification chime (unless muted) and shows a 12-second floating alert with View Live Orders and Dismiss buttons.'),
          bullet('Decision [Sign Out Confirm?]: ', 'Clicking Sign Out opens a confirmation dialog. Cancelling returns to the active screen; confirming ("Yes") clears user state, calls supabase.auth.signOut(), and returns to the Login Page.'),

          h2('2.3 Overview / Live Orders (Overview -> OvFlow)'),
          p('Accessible via Sidebar -> Overview (pages/Dashboard.tsx).'),
          bullet('Controls — Audio & Chime Menu: ', 'Toggle Mute/Unmute, or click the Chime selector to preview and save any of 6 chimes (Classic Bell, Chime Cascade, Service Ding, Warm Marimba, Kitchen Triple, Soft Harp). Test Chime reports live status: Playing, Played, or Audio Blocked if the browser blocked autoplay.'),
          bullet('Controls — Channel Filter & View Switch: ', 'Filter by All, QR Orders, Dine In, Takeout, or Reserved; switch between Table View and Board View (4 columns: New, Preparing, Ready, Payment).'),
          bullet('Stage 1 — New Orders (Order Information Modal): ', 'Clicking Proceed to Preparing opens Order Information showing customer name, channel/table, itemized dishes, and queue order of all pending orders. Confirming deducts item stock in Supabase, logs "Stock Deducted", and moves the order to Preparing.'),
          bullet('Stage 2 & 3 — Preparing & Ready: ', 'Advance orders with Mark Ready and Mark Delivered. Optionally enter an Add-on Amount (₱) and save to increase additionalAmount and order total.'),
          bullet('Table View — Drag-and-Drop Merge & Split: ', 'Drag one active table card onto another to open Combine Tables (with optional custom name). Guard: dragging onto the same table is ignored; DB failures show an inline error inside the modal. Confirming merges items, sums totals/discounts/add-ons/stock maps, keeps the earliest active order stage, marks secondary orders cancelled, frees the source table, and logs a table audit entry. On merged tables, click Split Table to restore original table seats and name.'),
          bullet('Stage 4 — Verify Payment Details & Confirmation: ', 'Click Confirm Payment on a Payment-stage order to open Verify Payment Details:'),
          bullet('Discount (%): Enter 0 to 100. Automatically calculates the peso discount and updates Amount to Confirm.', 'Step 1 — ', 1),
          bullet('Discount Details (Optional): Appears when Discount > 0 (defaults to "<X>%" if left blank).', 'Step 2 — ', 1),
          bullet('Payment Amount (₱) & Change: Type cash received or click Use Exact. If Payment Amount < Amount to Confirm, an "Insufficient Amount / Short by ₱X" warning appears in rose and disables Yes, Confirm Payment. If Payment Amount >= Amount to Confirm, "Payment Received" and "Change to Customer" calculate live in emerald.', 'Step 3 — ', 1),
          bullet('Confirm & Receipt: Clicking Yes, Confirm Payment records discount, total, amountTendered, and changeAmount to Supabase, frees the table if no other active orders remain, logs a transaction audit entry, opens Payment Confirmed (with Money Received & Change Given), and lets you click Print Receipt (InvoiceModal).', 'Step 4 — ', 1),

          h2('2.4 Menu / POS (MenuPOS -> PosFlow)'),
          p('Accessible via Sidebar -> Menu (pages/POS.tsx).'),
          bullet('Menu Search & Category Filter: ', 'Search dishes or click category pills. Out-of-stock products cannot be added to cart.'),
          bullet('Cart Management & Confirmations: ', 'Open the floating cart drawer to adjust quantities. Removing the last unit or clicking Clear triggers confirmation modals (Item Remove Confirm / Clear Cart Confirm).'),
          bullet('Order Configuration: ', 'Select Order Type (Dine In or Reservation), pick a Table, enter Customer Name, select Payment Method (Cash, GCash, Debit/Credit, or Bank—card/bank reveals account/cardholder/expiry/CVV fields), enter fixed Discount Amount (₱) + optional Discount Details, and add Notes.'),
          bullet('Decision — Save to Table vs Confirm Payment: ', 'Save to Table syncs the cart to tables.activeOrder and creates/updates an unpaid Live Order. Confirm Payment opens the confirmation modal, saves the completed order, deducts stock, logs the transaction, and opens the InvoiceModal receipt.'),

          h2('2.5 Table Management (TablesPg -> TabFlow)'),
          p('Accessible via Sidebar -> Table Management (pages/Tables.tsx).'),
          bullet('Floor Plan & KPIs: ', 'Displays Reserved, Occupied, and Available table counts plus interactive table cards.'),
          bullet('Edit Layout Mode: ', 'Toggle Edit Layout to Add Table (+1 numbered 4-seat table), Remove Last Table, or click any table to rename it, change seat capacity, or Delete Table.'),
          bullet('QR Code Generator: ', 'Generate scannable QR codes per table linking to ?customer=true&table=<number> for printing.'),
          bullet('Table Modal — Empty vs Occupied/Reserved: ', 'Clicking an Empty table lets you Start Service (assign POS cart or jump to POS). Clicking an Occupied/Reserved table lets you adjust item quantities (+/-), Add Order in POS, or Remove Order (cancels active QR orders, restores deducted stock, and resets the table to Empty).'),
          bullet('Settle Table Decision & Validation: ', 'Click Settle Table, select Payment Method, enter optional fixed Discount (₱) + Details. When Cash is selected, enter Money Received (₱) or click Exact / quick-cash chips. Validation: if Money Received is missing (when total > 0) or less than Total Due, "Insufficient Amount — Short by ₱X" disables settlement. Valid confirmation settles active QR orders, deducts stock, frees the table, and opens InvoiceModal.'),

          h2('2.6 Transactions & Drill-Down Sales Reports (TxPg -> TxSub)'),
          p('Accessible via Sidebar -> Transactions (pages/Transactions.tsx).'),
          bullet('Main Ledger: ', 'Search by Order ID or Customer, filter by Payment Method, Status (completed/cancelled), and Date Range, Reset filters, sort by Timestamp/Total, paginate, Export CSV (includes Discount & Discount Details), or click any row to inspect the Transaction Detail Modal and Print Receipt.'),
          bullet('Branch [Total Revenue -> TotalRevenueSummary.tsx]: ', 'Shows all-time Gross Sales, Discounts, Net Revenue, COGS, Operational Expenses, Sales Losses, Net Profit, expense entry/deletion, beginning balance adjustments, and CSV export.'),
          bullet('Branch [Today -> TodaysSales.tsx]: ', 'Displays hourly revenue chart and today’s completed orders (or any inspected date passed from Weekly/Monthly views) with CSV export.'),
          bullet('Branch [Weekly -> WeeklySales.tsx]: ', 'Displays 7-day trend chart and daily summaries; clicking a day drills down into Today’s Sales for that date.'),
          bullet('Branch [Monthly -> MonthlySales.tsx]: ', 'Displays monthly calendar heatmap/grid and daily totals; clicking any calendar day drills down into Today’s Sales for that date.'),

          h2('2.7 Inventory & Operational Expenses (InvPg -> InvFlow)'),
          p('Accessible via Sidebar -> Inventory (pages/Inventory.tsx).'),
          bullet('Stock KPIs & Filtering: ', 'Monitors Total Stock Value, Low Stock (<10), Critical Stock (<5), and Stock Health %. Filter by Search or Stock Status and sort columns.'),
          bullet('Menu Product CRUD: ', 'Click Add New Item or Edit Product to set Name, Price, Stock, Description, Category (preset or custom—blank category blocks save), and Image (upload or URL). Adjust stock +/- inline or delete via Delete Item confirmation.'),
          bullet('Quick Restock Branch: ', 'When any product has stock < 10, Quick Restock opens a confirmation modal that adds +25 units to every low-stock item.'),
          bullet('Record & Track Expenses: ', 'Open the Expenses modal to add expenses (requires Title and Amount > 0), pick Category and Date, or delete existing expenses.'),

          h2('2.8 Sales Analytics & Accounting (AnalyticsPg -> AnFlow)'),
          p('Accessible via Sidebar -> Sales Analytics (pages/SalesAnalytics.tsx).'),
          bullet('Financial Stock Chart & Role Gate: ', 'Renders interactive AccountingStockChart (Bar/Line/Area) for admin users; non-admin access displays "Financial Stock Chart Restricted".'),
          bullet('Accounting Statement & Sales Balance Analyzer: ', 'Computes Gross Sales, Discounts, Net Revenue, COGS (using Inventory Beginning Balances), Gross Profit, Expenses, Sales Losses, and Net Margin %.'),
          bullet('Loss Tracking Ledger & Revenue by Category: ', 'Add/delete Sales Losses (Spoilage/Expired, Kitchen Waste/Spillage, Stock Shortage, Damaged/Unfulfilled, Other) and inspect category revenue and tracked loss breakdowns.'),

          h2('2.9 Settings (SettingsPg -> SetFlow)'),
          p('Accessible via Sidebar -> Settings (pages/Settings.tsx).'),
          bullet('Branch [ThemeSet — Color Theme]: ', 'Select any of 6 preset color schemes or customize Primary and Accent hex values.'),
          bullet('Branch [BackupSet — Database Management]: ', 'Download full Excel Backup (.xlsx), download blank Excel Template (.xlsx), or Upload Backup/Data File (.xlsx, .xls, .csv, .json). Validation branches: 0 valid rows triggers "No Data Found"; unreadable files trigger "Invalid File". Valid files prompt choosing Merge (upsert) or Replace (wipe non-user tables then insert).'),
          bullet('Branch [UserSet — User Management]: ', 'Add, Edit, or Delete accounts. Validation: missing required fields, password < 6 chars, or duplicate email displays an inline error. Creating a user calls supabaseAuthHelper.auth.signUp, upserts public.users, writes a sent_mock row to public.notifications, and logs "User Created". Cannot delete your own logged-in account.'),
          bullet('Branch [AuditSet — System Audit Trail]: ', 'Search logs by keyword/username and filter by category (transaction, inventory, table, profile, system).'),
          bullet('Branch [ResetSet — Reset to Default]: ', 'Clicking Reset System Data opens a confirmation modal requiring the exact word "RESET" (case-insensitive). Executing deletes all rows from orders, tables, products, expenses, inventory_balances, sales_losses, notifications, and audit_logs while preserving users, sets localStorage["mpsu_skip_auto_seed"] = "true", resets theme, and re-syncs.'),

          h2('2.10 Profile Management (ProfilePg -> ProfFlow)'),
          p('Accessible by clicking the Admin user card in the Sidebar (pages/ProfileManagement.tsx).'),
          bullet('Update Username: ', 'Rejects empty usernames ("Username cannot be empty."). Valid saves update public.users and write a profile audit log.'),
          bullet('Change Password: ', 'Validates New Password === Confirm Password ("Passwords do not match.") and length >= 6 ("Password must be at least 6 characters."), verifies Current Password via supabaseAuthHelper.auth.signInWithPassword ("Incorrect current password." if invalid), and updates Auth via supabase.auth.updateUser.'),

          pageBreak(),

          // =========================================================================
          // PART 3: STAFF USER GUIDE
          // =========================================================================
          h1('Part 3: Staff User Guide'),
          p(
            'Staff accounts have a streamlined operational workflow focused on Live Order fulfillment, cash/payment verification, and POS order entry.'
          ),
          ...mermaidBlock('Staff User Flowchart', STAFF_FLOW_MERMAID),

          h2('3.1 Staff Login & Role Gate (Start -> AuthCheck -> StaffShell -> ViewGate)'),
          bullet('Login [AuthCheck = No]: ', 'Staff sign in on the Login Page with Email and Password (or click Forgot password? after entering their email). Validation and error messages mirror Section 2.1.'),
          bullet('Restricted Sidebar [StaffShell]: ', 'Upon login with role = "staff", the Sidebar renders only Overview and Menu plus an informational (non-clickable) user badge and Sign Out button.'),
          bullet('View Access Gate [ViewGate]: ', 'If a restricted view (Table Management, Transactions, Inventory, Sales Analytics, Settings, or Profile Management) is ever targeted, App.tsx automatically redirects to Overview (View.DASHBOARD) or displays the "Access Restricted" screen.'),

          h2('3.2 Overview / Live Orders (DASHBOARD -> LiveChoice)'),
          bullet('Channel Filters & Chime Controls: ', 'Filter active orders by All, QR, Dine In, Takeout, or Reserved; mute/unmute audio or choose/test any of the 6 notification chimes.'),
          bullet('Branch [New Order -> OrderInfo]: ', 'Click Proceed to Preparing to review the Order Information modal (customer details, itemized dish list, and pending queue position). Confirming deducts item stock and moves the order to Preparing.'),
          bullet('Branch [Preparing / Ready -> Advance]: ', 'Click Mark Ready when cooking finishes, then Mark Delivered once served or handed to the customer.'),
          bullet('Branch [Table View Drag -> MergeSplit]: ', 'In Table View, drag one active table card onto another to open Combine Tables (ignore self-drops; inline error shown on failure). Use Split Table on merged tables to separate them back.'),
          bullet('Branch [Awaiting Payment -> AddOnOrPay]: ', 'Optionally save an Add-on Amount (₱). Click Verify & Confirm Payment to enter Discount (%) (0–100%), optional Discount Details, and Payment Amount (₱) (or Use Exact). Validation blocks confirmation with "Insufficient Amount — Short by ₱X" whenever Payment Amount < Amount to Confirm; valid input shows live Change to Customer, saves to Supabase, and opens Payment Confirmed + Receipt printing.'),

          h2('3.3 Menu / POS (POS -> CartFlow -> Checkout)'),
          bullet('Cart Building [CartFlow]: ', 'Filter products by category or search, add available dishes (out-of-stock items disabled), and manage quantities in the cart drawer (with item-remove and clear-cart confirmation dialogs).'),
          bullet('Order & Payment Options: ', 'Choose Dine In or Reservation, select a Table, enter Customer Name, select Payment Method (Cash, GCash, Debit/Credit, Bank), enter fixed Discount Amount (₱) + Details, and add Notes.'),
          bullet('Checkout [Checkout]: ', 'Click Save to Table to hold as an unpaid table order in Live Orders, or Confirm Payment to settle immediately, deduct stock, and print the customer receipt.'),

          h2('3.4 Sign Out (Logout -> Login)'),
          p('Click Sign Out at the bottom of the Sidebar and confirm in the modal to terminate the session and return to the Login Page.'),

          pageBreak(),

          // =========================================================================
          // PART 4: CUSTOMER QR SELF-SERVICE GUIDE
          // =========================================================================
          h1('Part 4: Customer (QR Self-Service) User Guide'),
          p(
            'Customers access the self-service portal directly from any mobile browser by scanning a table QR code (?customer=true&table=N) without needing an account.'
          ),
          ...mermaidBlock('Customer QR Ordering Flowchart', CUSTOMER_FLOW_MERMAID),

          h2('4.1 QR Entry & Reserved Table Check (Scan -> TableCheck -> ReservedScreen)'),
          bullet('Scan [Scan]: ', 'Scanning a table QR opens ?customer=true&table=N (defaults to Table 1 if table query parameter is omitted).'),
          bullet('Decision [TableCheck — Table Reserved by another party?]: ', 'Checks whether currentTable.status === "Reserved" or an active reservation order exists on Table N.'),
          bullet('Branch [Yes -> Reserved Table Notice]: ', 'Blocks ordering on that table and offers two alternative paths: select any available Empty Table from the list to switch directly to its Splash Screen, or open the Privacy Policy page.'),
          bullet('Branch [No -> Splash Screen]: ', 'Proceeds directly to the Splash Screen for Table N.'),

          h2('4.2 Splash Screen, Language Switch, How to Order & Privacy Policy (Splash, Guide, Privacy)'),
          bullet('Language Switch (EN / TL): ', 'Available in headers across customer views; switches all labels, instructions, privacy policy, and receipts between English and Tagalog and saves to localStorage["mpsu_customer_lang"].'),
          bullet('Branch [How to Order -> Guide]: ', 'Opens the 6-step illustrated ordering guide (?view=how-to-order) with navigation back to Splash or directly to Menu.'),
          bullet('Branch [Privacy Policy -> Privacy]: ', 'Opens the Privacy Policy page (?view=privacy-policy) detailing system data handling, masked payment info, and local storage usage; Back returns to whichever screen opened it (splash, how_to_order, or menu).'),
          bullet('Branch [Start Ordering -> Menu]: ', 'Opens the interactive Menu Screen (?view=menu).'),

          h2('4.3 Menu Browsing & Placing an Order (Menu -> Place)'),
          bullet('Menu Discovery: ', 'Search dishes or filter by category. Items with stock = 0 display "Out of Stock" and cannot be added.'),
          bullet('Checkout Form [Place]: ', 'Open the cart drawer, choose Dine In or Takeout, optionally enter Customer Name (defaults to Table N Guest or Walk-in Guest) and special Notes, and submit. Empty cart submissions are blocked.'),
          bullet('Order Creation: ', 'Creates the order with customerOrderStatus = "cancellable", sets a 5-minute cancelDeadline, saves the order ID to localStorage["mpsu_order_tN"], and opens the Live Order Tracker.'),

          h2('4.4 5-Minute Cancellable Window (Cancellable -> Cancelled or Pending)'),
          p('A live countdown timer gives customers 5 minutes to review or cancel before the order reaches the kitchen:'),
          bullet('Branch [Cancel Order / Timer Expires -> Cancelled]: ', 'Clicking Cancel Order—or letting the countdown expire automatically—marks the order cancelled, clears localStorage["mpsu_order_tN"], displays the Order Cancelled Notice (distinguishing manual cancel vs expired window), and returns to the Menu.'),
          bullet('Branch [Proceed Immediately -> Pending]: ', 'Clicking Proceed Immediately clears the cancel deadline, updates status to pending, and sends a realtime chime + toast alert to Staff/Admin.'),

          h2('4.5 Live Order Tracker (Pending -> Preparing -> Ready -> Delivered)'),
          p('The tracker updates automatically via Supabase Realtime across four kitchen stages:'),
          bullet('1. Pending: ', 'Order received; awaiting kitchen confirmation.'),
          bullet('2. Confirmed / Preparing: ', 'Kitchen accepted the order and is actively preparing the dishes.'),
          bullet('3. Ready: ', 'Dishes are ready to be served to the table (Dine In) or picked up at the counter (Takeout).'),
          bullet('4. Delivered: ', 'Order has been delivered to the customer, unlocking additional ordering and payment.'),

          h2('4.6 Order Additional Items or Pay (AddMore -> MenuAdd or PayChoice)'),
          bullet('Decision [AddMore — Order Additional Items?]: ', 'At the Delivered stage, customers may either add more dishes or proceed to pay:'),
          bullet('Branch [Yes -> MenuAdd]: ', 'Returns to the Menu linked to the existing order. Placing new items appends them to the same order, recalculates Subtotal + 12% VAT, appends notes, resets customerOrderStatus to "pending", and alerts staff.'),
          bullet('Branch [No / Ready to Pay -> PayChoice]: ', 'Customer chooses between GCash and Cash.'),
          bullet('Payment Branch [GCash -> GCashForm]: ', 'Customer enters required GCash Account Number and Account Holder Name. Submitting immediately confirms payment (paid / completed), clears localStorage["mpsu_order_tN"], frees the table if no other active orders remain, and opens the Digital Order Receipt.'),
          bullet('Payment Branch [Cash -> CashWait]: ', 'Sets paymentStatus = "awaiting_cash" so Staff/Admin see the order in the Payment column. Once the customer pays at the counter and staff confirms via Verify Payment Details, the customer screen automatically transitions to the Digital Order Receipt.'),

          h2('4.7 Digital Order Receipt (Receipt -> Menu)'),
          p(
            'Displays Order ID, timestamp, customer name, table/channel, full itemized dish list, Subtotal, VAT (12%), Additional Amount (if any), Discount + Details (if any), Total, Payment Method, Money Received, and Change Given (when entered by staff). Clicking Start New Order returns the customer to the Menu for a fresh order.'
          ),

          pageBreak(),

          // =========================================================================
          // PART 5: MISSING ROUTES & UNCLEAR LOGIC REFERENCE
          // =========================================================================
          h1('Part 5: Known Missing Routes & Unclear Logic Reference'),
          p(
            'The following 8 architectural and behavioral items were identified during codebase inspection and should be kept in mind during operations, training, or future system upgrades:'
          ),
          makeTable(
            ['#', 'Area', 'Observed Behavior / Gap', 'Operational Impact'],
            [
              ['1', 'URL Path Routing', 'Admin/Staff views use React state (View enum) rather than URL paths.', 'Direct links like /pos or /transactions are ignored; browser refresh resets Staff/Admin to Overview.'],
              ['2', 'Staff Profile Route', 'STAFF_ALLOWED_VIEWS blocks View.PROFILE for staff accounts.', 'New staff receive welcome text advising a password change, but have no UI page to change it themselves.'],
              ['3', 'Mock Email & Unused AI SDK', 'handleAdminAddUser writes "sent_mock" rows to notifications; server.ts has no /api/email or AI endpoints.', 'Welcome emails are not actually delivered via SMTP even though nodemailer and @google/genai exist in package.json.'],
              ['4', 'Admin User Deletion', 'handleAdminDeleteUser deletes only from public.users.', 'The Supabase Auth credential remains active and resolveAuthSession recreates the profile row on next login.'],
              ['5', '100-Order Query Limit', 'App.tsx fetches and retains only the latest 100 orders (.limit(100) / .slice(0, 100)).', 'When total historical orders exceed 100, older transactions are omitted from analytics, reports, and backups.'],
              ['6', 'Anonymous Order RLS', 'supabase/schema.sql sets public SELECT and UPDATE policies (true) on orders.', 'Any anonymous QR browser can read/update order rows unless scoped by per-table or session tokens.'],
              ['7', 'Theme & Contrast', 'Settings theme state resets on reload; Tables.tsx still uses .text-accent (#bef264) on white.', 'Custom colors are temporary per session, and discount text in Tables.tsx appears faint on white backgrounds.'],
              ['8', 'Discount Units & Stock Timing', 'Verify Payment uses % discounts, while POS/Tables use fixed ₱; Live Orders deducts stock at Preparing while POS/Tables deduct at settlement.', 'Cashiers must note % vs ₱ input differences depending on which screen they use to finalize an order.'],
            ]
          ),
        ],
      },
    ],
  });
};

export const downloadSystemManualDocx = async (): Promise<void> => {
  const doc = buildSystemManualDocument();
  const blob = await Packer.toBlob(doc);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'MPSU_Espresso_System_Manual.docx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};
