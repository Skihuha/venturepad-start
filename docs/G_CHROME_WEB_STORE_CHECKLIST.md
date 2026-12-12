# Gee: Chrome Web Store checklist

Status as of December 2026. ☐ = still to do, ☑ = done in the code. Items marked
**Owner** need a decision or an account only the owner has.

## Package

- ☑ Manifest V3, version 1.0.0, name "Gee by VenturePrep", description ≤132 characters
- ☑ Icons 16, 32, 48 and 128 (from the Gee app icon)
- ☑ No remote code: every script is bundled, and the CSP is `script-src 'self'`
- ☑ Least permissions: `sidePanel`, `storage`, `activeTab`, `scripting`, `contextMenus`, `identity`; site access optional and per site
- ☑ `npm run package` makes `gee-extension-1.0.0.zip` and refuses a test build
- ☑ No secret keys in the bundle (the build refuses them and scans the output)

## Listing (Owner)

- ☐ Chrome Web Store developer account (one-off registration fee) in VenturePrep's name
- ☐ Store description, category (Productivity), language English
- ☐ Screenshots 1280×800 or 640×400. `docs/images/gee/` has panel captures from test fixtures; real-page screenshots need the owner's choice of example pages
- ☐ Small promo tile 440×280
- ☐ Support email and website (ventureprepservices.com)

## Privacy (Owner, with the text below as a starting point)

- ☐ The privacy policy at ventureprepservices.com/privacy must cover Gee:
  - what is read (the page the founder opens Gee on)
  - what is sent (page text, questions, relevant Vault facts) and where (VenturePrep's Supabase in eu-west-1; the model provider Groq for one request)
  - what is stored, and for how long (see `G_DATABASE_SCHEMA.md` → Retention)
  - how to delete it (in the extension, or by deleting the account)
  - "Download my data"
- ☐ Store "Privacy practices" tab. A single purpose: helping founders prepare funding applications from their own VenturePrep data. Justify each permission:
  - `activeTab`, `scripting`: read the page and insert approved text when the founder asks
  - `sidePanel`: the interface
  - `storage`: the sign-in and settings
  - `contextMenus`: "Write this answer with Gee"
  - `identity`: "Continue with Google" sign-in
  - optional host access: sites the founder chooses to allow
- ☐ Data disclosure:
  - collects authentication information, personally identifiable information (name, email) and website content (pages the founder opens Gee on)
  - not sold, not used for credit decisions, not used for unrelated purposes
- ☐ Confirm Groq's data-retention terms for API requests and name them in the policy

## Product decisions (Owner)

- ☐ Which packages include Gee (`billing_products.allowances` gets `"gee": <uses>`), and how many uses. Until then every account sees "Your current package doesn't include Gee."
- ☐ Whether new accounts' welcome gift includes Gee uses

## Before submitting

- ☐ Deploy the migration and the `gee` function (see `G_DEPLOYMENT_GUIDE.md`), with explicit authorisation
- ☐ Load `dist/` unpacked against production with a staff test account and do the manual pass in `G_TEST_REPORT.md` → "Manual checks before release"
- ☐ Real-model quality review on 10–20 real funding pages (needs approval for the model calls)
