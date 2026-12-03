// Demo content for `npm run seed:demo`: realistic people, projects and work items.
// Every demo account uses DEMO_EMAIL_DOMAIN, so `--reset` can find (and remove) only them.

export const DEMO_EMAIL_DOMAIN = "demo.taskflow.dev";
export const DEMO_PASSWORD = "Demo@1234";

export type DemoRole = "manager" | "member";

export interface DemoUser {
  name: string;
  role: DemoRole;
  // deactivated after seeding, so the Admin page shows that state
  inactive?: boolean;
}

export const DEMO_USERS: DemoUser[] = [
  { name: "Priya Nair", role: "manager" },
  { name: "Daniel Okafor", role: "manager" },
  { name: "Aarav Sharma", role: "member" },
  { name: "Sofia Martinez", role: "member" },
  { name: "Liam Chen", role: "member" },
  { name: "Emma Johansson", role: "member" },
  { name: "Rohan Mehta", role: "member" },
  { name: "Aisha Khan", role: "member" },
  { name: "Noah Williams", role: "member" },
  { name: "Mei Tanaka", role: "member" },
  { name: "Lucas Silva", role: "member" },
  { name: "Zara Ahmed", role: "member", inactive: true },
];

export const demoEmail = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${DEMO_EMAIL_DOMAIN}`;

type TaskType = "task" | "bug" | "story";

export interface DemoTask {
  title: string;
  type: TaskType;
  labels: string[];
  description: string;
  criteria?: string[];
}

export interface DemoProject {
  key: string;
  name: string;
  description: string;
  // a manager's name, or "admin" for the seeding admin account
  lead: string;
  members: string[];
  archive?: boolean;
  tasks: DemoTask[];
}

const t = (
  type: TaskType,
  title: string,
  labels: string[],
  description: string,
  criteria?: string[]
): DemoTask => ({ type, title, labels, description, criteria });

export const DEMO_PROJECTS: DemoProject[] = [
  {
    key: "MOB",
    name: "Mobile Banking App",
    description:
      "Native iOS and Android banking app: onboarding, accounts, transfers, cards and notifications. Target: public beta by end of quarter.",
    lead: "Priya Nair",
    members: [
      "Aarav Sharma",
      "Sofia Martinez",
      "Liam Chen",
      "Mei Tanaka",
      "Noah Williams",
    ],
    tasks: [
      t(
        "story",
        "Implement biometric login with Face ID and fingerprint",
        ["ios", "android", "security"],
        "As a returning customer I want to sign in with Face ID or my fingerprint so I don't have to type my password every time.\n\nFall back to PIN when biometrics are unavailable or fail three times.",
        [
          "Biometric prompt appears after first successful password login",
          "Three failed attempts fall back to PIN entry",
          "Biometric login can be disabled from Settings",
        ]
      ),
      t(
        "task",
        "Set up push notifications with Firebase Cloud Messaging",
        ["android", "ios", "infra"],
        "Register device tokens on login, store them against the user, and remove them on logout. Use topics for marketing and direct sends for transactional alerts."
      ),
      t(
        "bug",
        "Balance shows stale value after a transfer until app restart",
        ["ios", "frontend"],
        "Steps: make a transfer, go back to Accounts. The balance is unchanged until the app is killed and reopened. Account list query isn't invalidated after a successful transfer.",
        [
          "Balance refreshes immediately after a transfer succeeds",
          "Pull-to-refresh also refetches balances",
        ]
      ),
      t(
        "story",
        "Card freeze and unfreeze from the Cards screen",
        ["frontend", "api"],
        "Customers can temporarily freeze a lost card and unfreeze it when found, without calling support.",
        [
          "Toggle reflects the card's real state from the API",
          "Frozen cards show a clear badge",
          "Action requires re-authentication",
        ]
      ),
      t(
        "task",
        "Design the onboarding KYC document capture flow",
        ["design", "onboarding"],
        "Camera capture for ID front/back and a selfie, with edge detection guidance and retake. Coordinate copy with Compliance."
      ),
      t(
        "task",
        "Add certificate pinning to the networking layer",
        ["security", "ios", "android"],
        "Pin the leaf and intermediate certificates of api.bank.example. Include a backup pin and a remote kill switch for rotation."
      ),
      t(
        "bug",
        "Android: keyboard covers the amount field on small screens",
        ["android", "frontend"],
        'On 5" devices the soft keyboard hides the amount input on the transfer screen. windowSoftInputMode is not set to adjustResize.'
      ),
      t(
        "story",
        "Recent transactions list with infinite scroll",
        ["frontend", "api"],
        "Show the last 90 days of transactions grouped by day, loading 30 at a time.",
        [
          "Groups by calendar day in the user's timezone",
          "Loads the next page before reaching the end",
          "Empty state for new accounts",
        ]
      ),
      t(
        "task",
        "Write accessibility audit for VoiceOver and TalkBack",
        ["accessibility", "qa"],
        "Walk every primary flow with screen readers on and file issues for missing labels, focus order and contrast."
      ),
      t(
        "task",
        "Integrate crash reporting and release health dashboards",
        ["infra", "observability"],
        "Wire up crash reporting for both platforms, upload dSYMs/mapping files in CI, and set alerting for crash-free sessions below 99.5%."
      ),
      t(
        "story",
        "Send money to saved payees",
        ["frontend", "payments"],
        "Users can save frequent payees and send to them in two taps.",
        [
          "Payee list is searchable",
          "Confirmation screen shows payee name and masked account",
          "Transfer limit errors are explained in plain language",
        ]
      ),
      t(
        "bug",
        "Session expires silently while filling the transfer form",
        ["security", "frontend"],
        "After 5 minutes idle the next request fails with 401 and the form is lost. Should warn at 4 minutes and allow extending the session."
      ),
      t(
        "task",
        "Localise the app into Spanish and Hindi",
        ["i18n"],
        "Extract remaining hard-coded strings, send to translation vendor, and add pseudo-locale testing to CI."
      ),
      t(
        "task",
        "Set up Fastlane lanes for TestFlight and Play internal track",
        ["infra", "ci"],
        "One command to build, sign and upload beta builds from CI, with changelog from merged PR titles."
      ),
      t(
        "story",
        "Spending insights by category",
        ["frontend", "analytics"],
        "Monthly breakdown of spending by merchant category with a donut chart and month-over-month comparison.",
        [
          "Categories match the backend's MCC mapping",
          "Tapping a category lists its transactions",
        ]
      ),
      t(
        "bug",
        "iOS 18: dark mode text unreadable on statement PDF preview",
        ["ios"],
        "The PDF viewer inherits the dark appearance and renders black text on a dark background."
      ),
      t(
        "task",
        "Rate-limit OTP resend on the client",
        ["security", "frontend"],
        "Disable the resend button for 30 seconds with a countdown, matching the backend's limit."
      ),
      t(
        "task",
        "Performance pass: cold start under 2 seconds",
        ["performance"],
        "Profile cold start on a mid-range Android device. Defer analytics init and lazy-load the cards module."
      ),
      t(
        "story",
        "In-app support chat",
        ["frontend", "support"],
        "Embed the support chat widget behind the Help tab, pre-filling the customer's ID for agents."
      ),
      t(
        "task",
        "Add feature flags for staged rollout",
        ["infra"],
        "Use remote config to gate new features per percentage of users and per app version."
      ),
      t(
        "bug",
        "Transfer receipt shows UTC time instead of local time",
        ["frontend"],
        "Receipts display 14:30 for a transfer made at 20:00 IST."
      ),
      t(
        "task",
        "Security review of local storage usage",
        ["security"],
        "Confirm no tokens or PII are stored outside Keychain / EncryptedSharedPreferences."
      ),
    ],
  },
  {
    key: "PORTAL",
    name: "Customer Self-Service Portal",
    description:
      "Web portal where customers manage subscriptions, invoices and support tickets without contacting the support team.",
    lead: "Daniel Okafor",
    members: [
      "Emma Johansson",
      "Rohan Mehta",
      "Aisha Khan",
      "Sofia Martinez",
      "Lucas Silva",
    ],
    tasks: [
      t(
        "story",
        "Customers can download past invoices as PDF",
        ["frontend", "billing"],
        "List invoices for the last 24 months with status and a download link.",
        [
          "Invoices sorted newest first",
          "PDF matches the emailed invoice",
          "Unpaid invoices show a Pay now button",
        ]
      ),
      t(
        "story",
        "Change subscription plan with prorated preview",
        ["billing", "api"],
        "Before confirming an upgrade or downgrade, show the prorated amount due today and the new monthly price.",
        [
          "Preview comes from the billing provider, not computed client-side",
          "Downgrades take effect at period end",
        ]
      ),
      t(
        "task",
        "Implement SSO with Google and Microsoft",
        ["auth", "api"],
        "OIDC login for workspace customers, linking to existing accounts by verified email."
      ),
      t(
        "bug",
        "Support ticket attachments over 5 MB fail without an error",
        ["bug-bash", "frontend"],
        "Upload spinner keeps spinning; the API returns 413 but the UI ignores it.",
        [
          "Files over the limit are rejected before upload with a clear message",
          "413 responses surface as an error toast",
        ]
      ),
      t(
        "task",
        "Build the support ticket timeline view",
        ["frontend"],
        "Chronological list of customer and agent replies, status changes and attachments."
      ),
      t(
        "story",
        "Team admins can invite and remove seats",
        ["frontend", "api"],
        "Workspace admins manage who has access and see how many seats are in use.",
        [
          "Invite sends an email with a 7-day link",
          "Removing a seat revokes active sessions",
          "Seat count updates without reload",
        ]
      ),
      t(
        "task",
        "Add audit log for account changes",
        ["api", "security"],
        "Record who changed billing details, plan, seats and SSO settings, viewable by workspace admins."
      ),
      t(
        "bug",
        "Password reset email link opens the login page instead",
        ["auth"],
        "Reset links from Outlook are rewritten by Safe Links and lose the token fragment. Move the token to the query string."
      ),
      t(
        "task",
        "Migrate portal styles to the new design tokens",
        ["design", "frontend"],
        "Replace hard-coded colours and spacing with tokens so dark mode works."
      ),
      t(
        "task",
        "Write end-to-end tests for checkout and plan change",
        ["qa", "testing"],
        "Playwright tests against the staging billing sandbox covering upgrade, downgrade and failed card."
      ),
      t(
        "story",
        "Usage dashboard for API customers",
        ["frontend", "analytics"],
        "Daily API calls, error rate and quota usage for the current billing period.",
        [
          "Chart covers the current billing period",
          "Shows a warning at 80% of quota",
        ]
      ),
      t(
        "task",
        "Rate-limit login and password reset endpoints",
        ["security", "api"],
        "Per-IP and per-account limits with exponential backoff."
      ),
      t(
        "bug",
        "Invoice totals off by one cent for EUR customers",
        ["billing"],
        "Rounding is applied per line item instead of on the total."
      ),
      t(
        "task",
        "Accessibility fixes from external audit",
        ["accessibility"],
        "Address the 14 findings from the WCAG 2.2 AA audit, prioritising keyboard traps and form labels."
      ),
      t(
        "story",
        "Self-serve cancellation with retention offer",
        ["billing", "frontend"],
        "Customers can cancel online; before confirming, offer a one-time discount based on tenure."
      ),
      t(
        "task",
        "Set up error monitoring and source maps upload",
        ["observability", "infra"],
        "Upload source maps on deploy and alert on new error types in production."
      ),
      t(
        "task",
        "Content: write help articles for billing FAQs",
        ["docs", "support"],
        "Top 10 billing questions from support tickets, linked from the billing page."
      ),
      t(
        "bug",
        "Dark mode: dropdown menus are transparent in Firefox",
        ["frontend"],
        "backdrop-filter isn't supported on the select popup; fall back to a solid surface."
      ),
      t(
        "story",
        "Two-factor authentication with authenticator apps",
        ["auth", "security"],
        "TOTP-based 2FA with recovery codes.",
        [
          "QR code and manual key during setup",
          "10 single-use recovery codes",
          "Admins can require 2FA for their workspace",
        ]
      ),
      t(
        "task",
        "Load test the invoice listing endpoint",
        ["performance", "api"],
        "Target p95 under 300 ms at 200 RPS with 24 months of invoices per account."
      ),
      t(
        "task",
        "Update privacy policy links and cookie banner",
        ["legal", "frontend"],
        "New policy URL and granular cookie consent categories."
      ),
      t(
        "bug",
        "Session cookie not cleared on logout in Safari",
        ["auth"],
        "The cookie path doesn't match the one it was set with."
      ),
    ],
  },
  {
    key: "PAY",
    name: "Payments Platform",
    description:
      "Core payments service: card charges, refunds, payouts and reconciliation with acquiring banks.",
    lead: "Priya Nair",
    members: [
      "Rohan Mehta",
      "Liam Chen",
      "Noah Williams",
      "Aarav Sharma",
      "Aisha Khan",
      "Daniel Okafor",
    ],
    tasks: [
      t(
        "task",
        "Add idempotency keys to the charge endpoint",
        ["api", "reliability"],
        "Clients send an Idempotency-Key header; repeated requests within 24h return the original result instead of charging twice.",
        [
          "Same key and body returns the stored response",
          "Same key with a different body returns 422",
          "Keys expire after 24 hours",
        ]
      ),
      t(
        "story",
        "Partial refunds from the merchant dashboard",
        ["api", "frontend"],
        "Merchants can refund part of a charge, multiple times, up to the captured amount.",
        [
          "Total refunded can't exceed the captured amount",
          "Each refund appears on the charge timeline",
        ]
      ),
      t(
        "task",
        "Nightly reconciliation job against acquirer settlement files",
        ["batch", "finance"],
        "Parse the acquirer's settlement file, match by reference and flag mismatches for the finance team."
      ),
      t(
        "bug",
        "Webhook retries stop after the first 500 response",
        ["webhooks", "reliability"],
        "The retry schedule isn't persisted, so a worker restart drops pending retries.",
        [
          "Retries survive worker restarts",
          "Exponential backoff up to 72 hours",
          "Dead-lettered events are visible in the dashboard",
        ]
      ),
      t(
        "task",
        "3-D Secure 2 challenge flow support",
        ["security", "api"],
        "Handle frictionless and challenge outcomes and surface the challenge URL to the client SDK."
      ),
      t(
        "task",
        "Encrypt card fingerprints at rest with KMS",
        ["security", "compliance"],
        "Rotate data keys yearly; re-encrypt in the background."
      ),
      t(
        "story",
        "Payouts to merchants on a configurable schedule",
        ["payouts", "api"],
        "Daily, weekly or monthly payouts with a minimum balance threshold."
      ),
      t(
        "bug",
        "Currency conversion uses rates cached for 48 hours",
        ["fx"],
        "The FX cache TTL is in minutes, not seconds, so rates go stale."
      ),
      t(
        "task",
        "PCI DSS evidence collection for annual audit",
        ["compliance"],
        "Gather access reviews, change records and vulnerability scan reports for the QSA."
      ),
      t(
        "task",
        "Split the monolith's refund module into its own service",
        ["architecture"],
        "Move refund logic behind an internal gRPC API with its own database schema."
      ),
      t(
        "story",
        "Dispute evidence upload for chargebacks",
        ["disputes", "frontend"],
        "Merchants respond to chargebacks by uploading receipts and delivery proof before the deadline.",
        [
          "Deadline countdown shown on each dispute",
          "Accepted file types: PDF, PNG, JPG up to 10 MB",
        ]
      ),
      t(
        "task",
        "Add p99 latency SLO and alerting for authorisations",
        ["observability"],
        "SLO: 99% of authorisations under 800 ms over 30 days, with burn-rate alerts."
      ),
      t(
        "bug",
        "Duplicate payout created when the scheduler overlaps",
        ["payouts", "reliability"],
        "Two scheduler instances picked up the same batch. Needs a distributed lock or unique batch constraint."
      ),
      t(
        "task",
        "Support Apple Pay and Google Pay tokens",
        ["api", "wallets"],
        "Decrypt network tokens and route them as card-present-equivalent transactions."
      ),
      t(
        "task",
        "Write runbook for acquirer outage failover",
        ["docs", "reliability"],
        "Steps to switch routing to the secondary acquirer and how to verify."
      ),
      t(
        "story",
        "Merchant-level fraud rules",
        ["fraud", "api"],
        "Merchants can block by country, BIN range or amount threshold."
      ),
      t(
        "bug",
        "Refund webhook sent before the refund is committed",
        ["webhooks"],
        "Event is published inside the transaction; consumers sometimes can't find the refund."
      ),
      t(
        "task",
        "Chaos test: kill the ledger database primary",
        ["reliability", "testing"],
        "Verify failover completes within 60 seconds with no lost writes."
      ),
      t(
        "task",
        "Deprecate API v1 charge endpoints",
        ["api"],
        "Add Sunset headers, email affected merchants and track remaining traffic."
      ),
      t(
        "story",
        "Real-time balance API for merchants",
        ["api", "ledger"],
        "Available and pending balances by currency, updated within 5 seconds of a charge."
      ),
      t(
        "task",
        "Tune connection pool sizes for peak traffic",
        ["performance"],
        "Black Friday load test showed pool exhaustion at 1.8k RPS."
      ),
      t(
        "bug",
        "Rounding error on JPY amounts (zero-decimal currency)",
        ["fx"],
        "Amounts are multiplied by 100 for JPY, charging 100x the price in sandbox."
      ),
    ],
  },
  {
    key: "WEB",
    name: "Marketing Website Redesign",
    description:
      "New marketing site with a refreshed brand, faster pages and a CMS the marketing team can edit without engineering.",
    lead: "Daniel Okafor",
    members: ["Mei Tanaka", "Emma Johansson", "Lucas Silva", "Sofia Martinez"],
    tasks: [
      t(
        "story",
        "Homepage hero with product video",
        ["design", "frontend"],
        "Autoplaying muted video with a poster image and a clear primary CTA.",
        [
          "Video is lazy-loaded and under 3 MB",
          "Respects prefers-reduced-motion",
          "LCP under 2.5s on 4G",
        ]
      ),
      t(
        "task",
        "Migrate blog posts from WordPress to the headless CMS",
        ["cms", "content"],
        "Export 240 posts with images, preserve slugs and set up 301s for changed URLs."
      ),
      t(
        "task",
        "Build pricing page with monthly/annual toggle",
        ["frontend"],
        "Three tiers, feature comparison table and FAQ accordion."
      ),
      t(
        "bug",
        "Contact form submits twice on slow connections",
        ["frontend", "forms"],
        "Submit button isn't disabled while the request is in flight."
      ),
      t(
        "story",
        "Customer stories section with filters",
        ["content", "frontend"],
        "Filter case studies by industry and company size.",
        [
          "Filters are reflected in the URL",
          "Works without JavaScript (server-rendered)",
        ]
      ),
      t(
        "task",
        "Set up image CDN with AVIF/WebP and responsive sizes",
        ["performance", "infra"],
        "Serve the smallest format the browser supports at the right width."
      ),
      t(
        "task",
        "SEO: structured data for articles and FAQ",
        ["seo"],
        "Add JSON-LD for Article, FAQPage and Organization."
      ),
      t(
        "task",
        "Cookie consent integration with analytics",
        ["legal", "analytics"],
        "Analytics loads only after consent; respect Global Privacy Control."
      ),
      t(
        "bug",
        "Mobile nav doesn't close after selecting a link",
        ["frontend", "mobile"],
        "Menu stays open over the new page on iOS Safari."
      ),
      t(
        "story",
        "Interactive ROI calculator",
        ["frontend", "growth"],
        "Prospects enter team size and current tooling cost to estimate savings."
      ),
      t(
        "task",
        "Design system: buttons, cards, typography for the new brand",
        ["design"],
        "Figma library and matching React components with Storybook."
      ),
      t(
        "task",
        "Lighthouse budget checks in CI",
        ["performance", "ci"],
        "Fail the build if performance drops below 90 on key pages."
      ),
      t(
        "task",
        "Write copy for the security & compliance page",
        ["content"],
        "Cover SOC 2, GDPR, data residency and the trust centre link."
      ),
      t(
        "bug",
        "Footer links 404 after the docs domain move",
        ["seo"],
        "Update links and add redirects from the old docs paths."
      ),
      t(
        "story",
        "Localised landing pages for DE and FR",
        ["i18n", "content"],
        "Translated homepage and pricing with hreflang tags."
      ),
      t(
        "task",
        "A/B test the signup CTA copy",
        ["growth", "analytics"],
        "Two variants on the homepage hero, 50/50 split, 2-week run."
      ),
      t(
        "task",
        "Accessibility review of the new templates",
        ["accessibility"],
        "Keyboard navigation, focus styles and colour contrast across templates."
      ),
      t(
        "bug",
        "Video poster image stretched on ultrawide screens",
        ["frontend"],
        "object-fit is missing on the poster element."
      ),
      t(
        "task",
        "Launch checklist and DNS cutover plan",
        ["launch", "infra"],
        "Freeze window, rollback plan, redirects verification and monitoring."
      ),
      t(
        "story",
        "Newsletter signup with double opt-in",
        ["growth", "forms"],
        "Embedded form on blog posts, synced to the email platform."
      ),
      t(
        "task",
        "Set up uptime monitoring for marketing pages",
        ["observability"],
        "Check homepage, pricing and signup every minute from three regions."
      ),
      t(
        "task",
        "Train marketing team on the CMS",
        ["cms", "docs"],
        "Recorded walkthrough and a short how-to for publishing and previewing."
      ),
    ],
  },
  {
    key: "DWH",
    name: "Data Warehouse Migration",
    description:
      "Moved reporting from the legacy on-prem warehouse to the cloud warehouse. Completed and archived; kept for reference.",
    lead: "admin",
    members: ["Liam Chen", "Rohan Mehta", "Noah Williams", "Aisha Khan"],
    archive: true,
    tasks: [
      t(
        "task",
        "Inventory legacy reports and owners",
        ["planning"],
        "List every scheduled report, its consumers and whether it's still used."
      ),
      t(
        "task",
        "Set up cloud warehouse accounts and RBAC",
        ["infra", "security"],
        "Separate dev/prod, role per team, SSO enforced."
      ),
      t(
        "task",
        "Build ELT pipelines for core tables",
        ["pipelines"],
        "Orders, customers, payments and subscriptions with incremental loads."
      ),
      t(
        "bug",
        "Timezone shift in migrated order timestamps",
        ["data-quality"],
        "Legacy stored local time without offset; normalise to UTC during load."
      ),
      t(
        "story",
        "Finance can run month-end reports in the new warehouse",
        ["finance", "reporting"],
        "Revenue, refunds and deferred revenue reports match legacy within 0.1%.",
        [
          "Reports reconcile with legacy for the last 3 closed months",
          "Finance signs off",
        ]
      ),
      t(
        "task",
        "Data quality tests with dbt",
        ["data-quality", "testing"],
        "Not-null, unique and relationship tests on all core models."
      ),
      t(
        "task",
        "Backfill five years of history",
        ["pipelines"],
        "Chunked backfill by month with checksums per partition."
      ),
      t(
        "task",
        "Decommission legacy ETL jobs",
        ["cleanup"],
        "Turn off jobs one week after parallel run with no discrepancies."
      ),
      t(
        "bug",
        "Duplicate customers after the CRM merge",
        ["data-quality"],
        "Merged CRM records kept both IDs; dedupe on the golden record ID."
      ),
      t(
        "task",
        "Cost monitoring and warehouse auto-suspend",
        ["infra", "finance"],
        "Suspend idle warehouses after 5 minutes and alert on daily spend spikes."
      ),
      t(
        "task",
        "Document the new data model",
        ["docs"],
        "ER diagram and column descriptions published to the data catalogue."
      ),
      t(
        "story",
        "Self-serve dashboards for the sales team",
        ["reporting"],
        "Pipeline, win rate and quota attainment dashboards."
      ),
      t(
        "task",
        "Retire the on-prem warehouse hardware",
        ["infra", "cleanup"],
        "Final backup to cold storage, then hand hardware back to IT."
      ),
      t(
        "task",
        "Post-migration retrospective",
        ["planning"],
        "What went well, what didn't, and recommendations for the next migration."
      ),
    ],
  },
];
