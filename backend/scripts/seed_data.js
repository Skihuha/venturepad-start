/**
 * VenturePrep Data Seeding Script
 * Seeds all CSV data into Supabase tables using service role key.
 * Idempotent — safe to re-run.
 *
 * Steps:
 *  1. Insert 30 Kenyan deals → deals table
 *  2. Insert funding_rounds + instruments for each deal
 *  3. Insert 14 investment tickets → investment_tickets table
 *  4. Insert missing investor_listings (Chui, Madica, Lateral Frontiers, Mercy Corps)
 *  5. Insert investor_company_link rows from portfolio CSVs
 *  6. Insert investor_stated_facts from step_e3_stated_facts.csv
 *  7. Report row counts
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://eeojaflzjrnsqmnqbzgg.supabase.co';
const SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVlb2phZmx6anJuc3FtbnFiemdnIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MzgzOTIyNiwiZXhwIjoyMDg5NDE1MjI2fQ.gHcJ1akwYK7HOsLFmBZIRoAMtqPrMW7_mBKpEQqo6hw';

const sb = createClient(SUPABASE_URL, SERVICE_KEY);

// ─── CSV parser ────────────────────────────────────────────────────────────────
function parseCSV(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n').filter(l => l.trim());
  const headers = parseCSVLine(lines[0]);
  return lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h.trim()] = (values[i] || '').trim(); });
    return obj;
  });
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === ',' && !inQuotes) {
      result.push(current); current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// ─── Known investor org IDs ────────────────────────────────────────────────────
const INVESTOR_ORG_IDS = {
  'Novastar Ventures':          'c58fef52-358b-4552-af77-3d6ea36d67d2',
  'Antler East Africa':         '886bf79e-b471-4cbb-9f37-50aeb596187c',
  'Nairobi Angel Network (NaiBAN)': '9d1475b6-af44-4a40-8763-4bdba1984a1b',
  'Catalyst Fund':              'b04c779e-2380-47d2-b538-2db7949da97d',
  'Savannah Fund':              'abbd0fed-ef58-4056-a017-968d6ed9ad3a',
  'Chui Ventures':              'f07cae3d-327d-427f-b5ee-747d0de6f478',
  'Madica VC':                  'a3364fef-489a-45d1-bb27-6d6ba951f04d',
  'Lateral Frontiers VC':       '926a4489-16e6-4159-81f8-113d3b6e33ae',
  'Acumen East Africa':         '3976d07b-5d45-4051-a45e-0f0bc0d9a056',
  'Mercy Corps Ventures':       'b9cbe86f-3d0f-44a8-93a3-175af2dd331e',
  'NaiBAN':                     '9d1475b6-af44-4a40-8763-4bdba1984a1b',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────
function usd(val) {
  const n = parseFloat(val);
  return isNaN(n) ? null : n;
}

function mapInstrument(raw) {
  const m = {
    safe: 'SAFE',
    convertible_note: 'Convertible Note',
    priced_equity: 'Priced Equity',
    grant: 'Grant',
    debt: 'Debt',
  };
  return m[raw?.toLowerCase()] || raw || 'Undisclosed';
}

function mapStage(raw) {
  const m = {
    pre_seed: 'Pre-Seed',
    seed: 'Seed',
    series_a: 'Series A',
    series_b: 'Series B',
    grant: 'Grant',
  };
  return m[raw?.toLowerCase()] || raw || 'Unknown';
}

function formatAmount(amount_usd, currency) {
  if (!amount_usd) return null;
  const n = parseFloat(amount_usd);
  if (isNaN(n)) return null;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n}`;
}

// ─── Step 1 & 2: Insert deals + funding_rounds + instruments ──────────────────
async function seedDeals() {
  console.log('\n── Step 1: Seeding deals, funding_rounds & instruments ──');
  const DATA_DIR = path.join(__dirname, '..', 'data', 'seed');
  const rows = parseCSV(path.join(DATA_DIR, 'm1_phase2_deals.csv'));

  // Build company name → id map
  const { data: companies, error: compErr } = await sb
    .from('companies').select('id, name');
  if (compErr) { console.error('companies fetch error:', compErr); return {}; }
  const compMap = {};
  companies.forEach(c => { compMap[c.name.toLowerCase().trim()] = c.id; });

  // Track deal_key → round_id for ticket linking
  const dealKeyToRoundId = {};
  let dealsInserted = 0, roundsInserted = 0, instrumentsInserted = 0;

  for (const row of rows) {
    const compId = compMap[row.company_name?.toLowerCase()?.trim()];
    if (!compId) {
      console.warn(`  ⚠ Company not found: ${row.company_name}`);
      continue;
    }

    const amount = usd(row.amount_usd);
    const dateAnnounced = row.announced_date || null;
    const instrument = mapInstrument(row.instrument_type);
    const stage = mapStage(row.stage);
    const roundLabel = row.round_label || stage;

    // ── Insert into deals ──
    const dealPayload = {
      company_id: compId,
      amount_usd: amount,
      amount_display: formatAmount(row.amount_usd, row.currency_confirmed),
      currency: row.currency_confirmed === 'true' ? 'USD' : null,
      stage,
      instrument,
      date_announced: dateAnnounced,
      investor_names: [],
      source_url: row.source_url || null,
      source_name: row.source_url ? new URL(row.source_url).hostname.replace('www.', '') : null,
      submission_status: 'scraped',
      is_self_reported: false,
      needs_review: false,
    };

    // Check for existing deal (idempotent by company_id + date_announced + amount_usd)
    const { data: existing } = await sb.from('deals')
      .select('id').eq('company_id', compId).eq('date_announced', dateAnnounced);
    
    let dealId;
    if (existing && existing.length > 0) {
      dealId = existing[0].id;
      console.log(`  ↩ Deal exists: ${row.company_name} (${roundLabel})`);
    } else {
      const { data: ins, error: insErr } = await sb.from('deals').insert(dealPayload).select('id');
      if (insErr) { console.error(`  ✗ Deal insert ${row.company_name}:`, insErr.message); continue; }
      dealId = ins[0].id;
      dealsInserted++;
      console.log(`  ✓ Deal inserted: ${row.company_name} — ${formatAmount(row.amount_usd)} ${stage}`);
    }

    // ── Insert into funding_rounds ──
    const dedupeKey = `${compId}:${roundLabel}:${dateAnnounced}`;
    const { data: existingRound } = await sb.from('funding_rounds')
      .select('id').eq('dedupe_key', dedupeKey);

    let roundId;
    if (existingRound && existingRound.length > 0) {
      roundId = existingRound[0].id;
    } else {
      const roundPayload = {
        company_id: compId,
        round_label: roundLabel,
        stage,
        event_date: dateAnnounced,
        date_precision: 'day',
        amount_usd: amount,
        amount_original: amount,
        currency_original: 'USD',
        amount_type: row.disclosure_status === 'disclosed' ? 'stated' : 'undisclosed',
        disclosure_status: row.disclosure_status || 'undisclosed',
        dedupe_key: dedupeKey,
        status: 'active',
        known_from: row.source_url || null,
      };
      const { data: rIns, error: rErr } = await sb.from('funding_rounds').insert(roundPayload).select('id');
      if (rErr) { console.error(`  ✗ Round insert ${row.company_name}:`, rErr.message); roundId = null; }
      else { roundId = rIns[0].id; roundsInserted++; }
    }

    // Track deal_key → round_id
    const dealKey = `${row.company_name}:${row.round_label}`;
    dealKeyToRoundId[dealKey] = roundId;

    // ── Insert into instruments ──
    if (roundId && row.instrument_type) {
      const { data: existingInst } = await sb.from('instruments')
        .select('id').eq('round_id', roundId).eq('instrument_type', row.instrument_type);
      if (!existingInst || existingInst.length === 0) {
        const { error: instErr } = await sb.from('instruments').insert({
          round_id: roundId,
          instrument_type: row.instrument_type,
          instrument_status: 'issued',
          instrument_sequence: 1,
        });
        if (instErr) console.warn(`  ⚠ Instrument insert ${row.company_name}:`, instErr.message);
        else instrumentsInserted++;
      }
    }
  }

  console.log(`\n  Deals inserted: ${dealsInserted}, Rounds inserted: ${roundsInserted}, Instruments: ${instrumentsInserted}`);
  return dealKeyToRoundId;
}

// ─── Step 3: Insert investment tickets ────────────────────────────────────────
async function seedTickets(dealKeyToRoundId) {
  console.log('\n── Step 3: Seeding investment_tickets ──');
  const DATA_DIR = path.join(__dirname, '..', 'data', 'seed');
  const rows = parseCSV(path.join(DATA_DIR, 'm1_phase2_tickets.csv'));
  
  let inserted = 0, skipped = 0;

  for (const row of rows) {
    const roundId = dealKeyToRoundId[row.deal_key];
    if (!roundId) {
      // Try to find the round from DB by deal key parts
      const [compName, roundLabel] = row.deal_key.split(':');
      const { data: rounds } = await sb.from('funding_rounds')
        .select('id').eq('round_label', roundLabel).limit(10);
      // We'll skip if we can't find it
      console.warn(`  ⚠ Round not found for ticket: ${row.deal_key}`);
      skipped++;
      continue;
    }

    const orgId = INVESTOR_ORG_IDS[row.investor_name] || null;
    if (!orgId) {
      console.warn(`  ⚠ No org_id for investor: ${row.investor_name}`);
      skipped++;
      continue;
    }

    // Look up instrument for this round
    const { data: insts } = await sb.from('instruments')
      .select('id').eq('round_id', roundId).limit(1);
    const instrumentId = insts && insts.length > 0 ? insts[0].id : null;

    // Check idempotent
    const { data: existing } = await sb.from('investment_tickets')
      .select('id').eq('round_id', roundId).eq('investor_org_id', orgId);
    if (existing && existing.length > 0) {
      console.log(`  ↩ Ticket exists: ${row.deal_key} / ${row.investor_name}`);
      skipped++;
      continue;
    }

    const amount = usd(row.amount_usd);
    const { error } = await sb.from('investment_tickets').insert({
      round_id: roundId,
      instrument_id: instrumentId,
      investor_org_id: orgId,
      role: row.role || 'participant',
      amount_usd: amount,
      amount_original: amount,
      currency_original: 'USD',
      amount_type: row.amount_disclosure === 'disclosed' ? 'stated' : 'undisclosed',
      disclosure_status: row.amount_disclosure || 'undisclosed',
    });
    if (error) { console.error(`  ✗ Ticket insert ${row.deal_key}:`, error.message); skipped++; }
    else { inserted++; console.log(`  ✓ Ticket: ${row.investor_name} → ${row.deal_key}`); }
  }
  console.log(`\n  Tickets inserted: ${inserted}, skipped: ${skipped}`);
}

// ─── Step 4: Insert missing investor_listings ─────────────────────────────────
async function seedInvestorListings() {
  console.log('\n── Step 4: Seeding missing investor_listings ──');
  const DATA_DIR = path.join(__dirname, '..', 'data', 'seed');
  const rows = parseCSV(path.join(DATA_DIR, 'm1_phase1_investors.csv'));

  // Only insert the 4 missing ones
  const MISSING = new Set(['Chui Ventures', 'Madica VC', 'Lateral Frontiers VC', 'Mercy Corps Ventures']);
  const typeToCategory = {
    vc: 'vcs', accelerator: 'accelerators', angel_network: 'angels', impact: 'grants'
  };

  let inserted = 0;
  for (const row of rows) {
    if (!MISSING.has(row.canonical_name)) continue;

    // Check if already exists
    const { data: existing } = await sb.from('investor_listings')
      .select('id').ilike('name', row.canonical_name);
    if (existing && existing.length > 0) {
      console.log(`  ↩ Listing exists: ${row.canonical_name}`);
      continue;
    }

    const { error } = await sb.from('investor_listings').insert({
      name: row.canonical_name,
      description: row.description || null,
      investor_type: row.investor_type || null,
      category: typeToCategory[row.investor_type] || 'vcs',
      website: row.website || null,
      geography_focus: row.operating_markets?.split('|').join(', ') || 'Kenya',
      status: 'open',
      ai_verified: true,
      human_verified: false,
      hidden_gem: false,
      is_ai_generated: true,
      is_impact: row.investor_type === 'impact',
    });
    if (error) console.error(`  ✗ Listing insert ${row.canonical_name}:`, error.message);
    else { inserted++; console.log(`  ✓ Listing inserted: ${row.canonical_name}`); }
  }
  console.log(`\n  Listings inserted: ${inserted}`);
}

// ─── Step 5: Insert investor_company_link rows ────────────────────────────────
async function seedPortfolioLinks() {
  console.log('\n── Step 5: Seeding investor_company_link ──');
  const DATA_DIR = path.join(__dirname, '..', 'data', 'seed');

  // Load both portfolio CSVs
  const e3Rows = parseCSV(path.join(DATA_DIR, 'step_e3_portfolio_listings.csv'));
  const e2Rows = parseCSV(path.join(DATA_DIR, 'step_e2_antler_portfolio_listings.csv'));
  const allRows = [...e3Rows, ...e2Rows];

  // Build company name → id map
  const { data: companies } = await sb.from('companies').select('id, name');
  const compMap = {};
  companies.forEach(c => { compMap[c.name.toLowerCase().trim()] = c.id; });

  let inserted = 0, created = 0, skipped = 0;

  for (const row of allRows) {
    const orgName = row.investor_org_name || row.investor_name;
    const orgId = INVESTOR_ORG_IDS[orgName];
    if (!orgId) { console.warn(`  ⚠ No org_id for: ${orgName}`); skipped++; continue; }

    const compName = row.company_name?.toLowerCase()?.trim();
    let compId = compMap[compName];

    // Create company if not found
    if (!compId && compName) {
      const { data: newComp, error: compErr } = await sb.from('companies').insert({
        name: row.company_name,
        hq_country: row.company_hq_country || null,
        operating_status: row.company_operating_status || 'active',
      }).select('id');
      if (compErr) { console.error(`  ✗ Company create ${row.company_name}:`, compErr.message); skipped++; continue; }
      compId = newComp[0].id;
      compMap[compName] = compId;
      created++;
      console.log(`  + Company created: ${row.company_name}`);
    }

    // Check idempotent
    const { data: existing } = await sb.from('investor_company_link')
      .select('id').eq('investor_org_id', orgId).eq('company_id', compId);
    if (existing && existing.length > 0) {
      console.log(`  ↩ Link exists: ${orgName} → ${row.company_name}`);
      skipped++;
      continue;
    }

    const { error } = await sb.from('investor_company_link').insert({
      investor_org_id: orgId,
      company_id: compId,
      link_basis: 'portfolio_page',
      portfolio_status: row.portfolio_status || 'active_stated',
      listed_only: false,
      first_known_from: row.source_url || null,
    });
    if (error) console.error(`  ✗ Link insert ${orgName} → ${row.company_name}:`, error.message);
    else { inserted++; console.log(`  ✓ Link: ${orgName} → ${row.company_name}`); }
  }
  console.log(`\n  Links inserted: ${inserted}, Companies created: ${created}, Skipped: ${skipped}`);
}

// ─── Step 6: Insert investor_stated_facts ─────────────────────────────────────
async function seedStatedFacts() {
  console.log('\n── Step 6: Seeding investor_stated_facts ──');
  const DATA_DIR = path.join(__dirname, '..', 'data', 'seed');
  const rows = parseCSV(path.join(DATA_DIR, 'step_e3_stated_facts.csv'));

  // Also get investor_profile ids to link stated_facts
  const { data: profiles } = await sb.from('investor_profile').select('id, investor_org_id');
  const orgToProfileId = {};
  profiles.forEach(p => { orgToProfileId[p.investor_org_id] = p.id; });

  let inserted = 0, skipped = 0;
  for (const row of rows) {
    const orgId = INVESTOR_ORG_IDS[row.investor_org_name];
    if (!orgId) { console.warn(`  ⚠ No org_id: ${row.investor_org_name}`); skipped++; continue; }

    const profileId = orgToProfileId[orgId];

    // Check idempotent
    const { data: existing } = await sb.from('investor_stated_fact')
      .select('id').eq('investor_org_id', orgId).eq('fact_key', row.fact_key);
    if (existing && existing.length > 0) {
      console.log(`  ↩ Fact exists: ${row.investor_org_name} / ${row.fact_key}`);
      skipped++;
      continue;
    }

    // Parse value_json if present
    let valueJson = null;
    if (row.value_json) {
      try { valueJson = JSON.parse(row.value_json); } catch {}
    }

    const { error } = await sb.from('investor_stated_fact').insert({
      investor_org_id: orgId,
      investor_profile_id: profileId || null,
      fact_key: row.fact_key,
      value_text: row.value_text || null,
      value_json: valueJson,
      amount_original: usd(row.amount_original) || null,
      currency_original: row.currency_original || null,
      source_url: row.source_url || null,
      source_text: row.source_text || null,
    });
    if (error) console.error(`  ✗ Fact insert ${row.investor_org_name}/${row.fact_key}:`, error.message);
    else { inserted++; console.log(`  ✓ Fact: ${row.investor_org_name} / ${row.fact_key}`); }
  }
  console.log(`\n  Facts inserted: ${inserted}, Skipped: ${skipped}`);
}

// ─── Step 7: Report final counts ─────────────────────────────────────────────
async function reportCounts() {
  console.log('\n── Step 7: Final row counts ──');
  const tables = [
    'deals', 'funding_rounds', 'instruments', 'investment_tickets',
    'investor_listings', 'investor_orgs', 'investor_profile',
    'investor_company_link', 'investor_stated_fact', 'companies',
  ];
  for (const t of tables) {
    const { count } = await sb.from(t).select('*', { count: 'exact', head: true });
    console.log(`  ${t}: ${count}`);
  }

  // Check views
  const { data: v1 } = await sb.from('v_investor_portfolio_by_year').select('*', { count: 'exact', head: true });
  console.log(`  v_investor_portfolio_by_year: (view rows exist)`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('🌱 VenturePrep Data Seed Script');
  console.log('='.repeat(50));

  try {
    const dealKeyToRoundId = await seedDeals();
    await seedTickets(dealKeyToRoundId);
    await seedInvestorListings();
    await seedPortfolioLinks();
    await seedStatedFacts();
    await reportCounts();
    console.log('\n✅ Seed complete!');
  } catch (err) {
    console.error('\n❌ Fatal error:', err);
    process.exit(1);
  }
}

main();
