-- Views the investor-organisation detail page reads (cloud-routes: investor org
-- portfolio by year + deal tree). They existed in the old project and were not
-- carried over, so the page's queries failed. Same definitions; security_invoker
-- so they respect the caller's RLS like the underlying tables.
CREATE OR REPLACE VIEW public.v_investor_deal_tree WITH (security_invoker = true) AS
SELECT t.investor_org_id,
    ip.display_name AS investor_name,
    t.fund_id,
    t.investor_person_id,
    c.id AS company_id,
    c.name AS company_name,
    r.id AS round_id,
    r.round_label,
    r.stage,
    r.event_date AS round_date,
    r.date_precision,
    (EXTRACT(year FROM r.event_date))::integer AS round_year,
    r.amount_original AS round_total_original,
    r.currency_original AS round_total_currency,
    r.amount_usd AS round_total_usd,
    i.id AS instrument_id,
    i.instrument_type,
    t.id AS ticket_id,
    t.role,
    t.is_follow_on,
    t.ticket_sequence,
    t.amount_original,
    t.currency_original,
    t.amount_type,
    t.amount_usd,
    t.disclosure_status AS amount_disclosure,
    est.estimate_low,
    est.estimate_high,
    est.currency_original AS estimate_currency,
    est.method AS estimate_method,
    st.safe_form,
    st.valuation_cap_original AS safe_cap,
    st.cap_basis AS safe_cap_basis,
    st.discount_pct AS safe_discount_pct,
    st.mfn_flag,
    st.pro_rata_right_flag,
    nt.principal_original AS note_principal,
    nt.interest_rate_pct AS note_interest_rate_pct,
    nt.maturity_date AS note_maturity_date,
    nt.discount_pct AS note_discount_pct,
    nt.valuation_cap_usd AS note_cap,
    et.security_class,
    et.series_label,
    et.pre_money_usd AS equity_pre_money,
    et.post_money_usd AS equity_post_money,
    et.price_per_share,
    gt.repayment_condition AS grant_repayment_condition,
    gt.equity_claim AS grant_equity_claim,
    gt.duration_months AS grant_duration_months,
    gt.purpose AS grant_purpose
   FROM (((((((((investment_tickets t
     JOIN instruments i ON ((i.id = t.instrument_id)))
     JOIN funding_rounds r ON ((r.id = t.round_id)))
     JOIN companies c ON ((c.id = r.company_id)))
     JOIN investor_profile ip ON ((ip.investor_org_id = t.investor_org_id)))
     LEFT JOIN ( SELECT DISTINCT ON (ticket_amount_estimate.ticket_id) ticket_amount_estimate.id,
            ticket_amount_estimate.ticket_id,
            ticket_amount_estimate.estimate_low,
            ticket_amount_estimate.estimate_high,
            ticket_amount_estimate.currency_original,
            ticket_amount_estimate.method,
            ticket_amount_estimate.basis_claim_id,
            ticket_amount_estimate.reasoning,
            ticket_amount_estimate.set_by,
            ticket_amount_estimate.set_at,
            ticket_amount_estimate.usd_low,
            ticket_amount_estimate.usd_high,
            ticket_amount_estimate.fx_rate,
            ticket_amount_estimate.fx_source,
            ticket_amount_estimate.fx_rate_date
           FROM ticket_amount_estimate
          ORDER BY ticket_amount_estimate.ticket_id, ticket_amount_estimate.set_at DESC) est ON ((est.ticket_id = t.id)))
     LEFT JOIN instrument_safes st ON ((st.instrument_id = i.id)))
     LEFT JOIN instrument_convertible_notes nt ON ((nt.instrument_id = i.id)))
     LEFT JOIN instrument_priced_equities et ON ((et.instrument_id = i.id)))
     LEFT JOIN instrument_grants gt ON ((gt.instrument_id = i.id)));

CREATE OR REPLACE VIEW public.v_investor_portfolio_by_year WITH (security_invoker = true) AS
SELECT v_investor_deal_tree.investor_org_id,
    v_investor_deal_tree.investor_name,
    (v_investor_deal_tree.round_year)::text AS year_bucket,
    v_investor_deal_tree.company_id,
    v_investor_deal_tree.company_name,
    v_investor_deal_tree.round_id,
    v_investor_deal_tree.round_label,
    v_investor_deal_tree.stage,
    v_investor_deal_tree.instrument_type,
    v_investor_deal_tree.amount_original,
    v_investor_deal_tree.currency_original,
    v_investor_deal_tree.amount_disclosure,
    v_investor_deal_tree.role
   FROM v_investor_deal_tree
UNION ALL
 SELECT l.investor_org_id,
    ip.display_name AS investor_name,
    'year_unknown'::text AS year_bucket,
    l.company_id,
    c.name AS company_name,
    NULL::uuid AS round_id,
    NULL::text AS round_label,
    NULL::text AS stage,
    NULL::text AS instrument_type,
    NULL::numeric AS amount_original,
    NULL::text AS currency_original,
    'listed_only'::text AS amount_disclosure,
    NULL::text AS role
   FROM ((investor_company_link l
     JOIN investor_profile ip ON ((ip.investor_org_id = l.investor_org_id)))
     JOIN companies c ON ((c.id = l.company_id)))
  WHERE (l.listed_only = true);

GRANT SELECT ON public.v_investor_deal_tree, public.v_investor_portfolio_by_year TO authenticated;
REVOKE ALL ON public.v_investor_deal_tree, public.v_investor_portfolio_by_year FROM anon;
