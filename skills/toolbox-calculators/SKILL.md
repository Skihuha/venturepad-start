---
name: toolbox-financial-calculators
description: Technical documentation and calculation logic for all financial modeling tools in the Founder Toolbox, sourced from ClusterIQ.
module: Toolbox
version: 1.0
---

# Founder Toolbox — Calculation Logic & How-To Guide

## Purpose
This document defines the mathematical logic, key terms, and rules for the financial calculators in the VenturePrep Founder Toolbox. All calculation algorithms must conform to these standard ClusterIQ definitions to ensure accuracy when advising founders on dilution, valuation, and fundraising scenarios.

## 1. SAFE Calculator
### Overview
A SAFE (Simple Agreement for Future Equity) is an instrument used to raise money quickly without agreeing on a valuation upfront. The investor receives the right to convert their investment into shares at a future priced equity round, usually at a discount.

### Key Terms
- **Valuation Cap:** The maximum valuation at which the SAFE converts. Protects the investor if the company raises at a higher valuation.
- **Discount Rate:** A percentage reduction off the price per share that new priced equity round investors pay (e.g., 20% discount).
- **Valuation Floor:** The minimum valuation at which the SAFE converts. Protects founders from excessive dilution if the round valuation is very low.

### Formulas & Logic
1. **Round Price Per Share (PPS):** `Round PPS = Pre-money Valuation / Existing Shares`
2. **Cap Price Per Share (Cap PPS):** `Cap PPS = Valuation Cap / Existing Shares`
3. **Discount Price Per Share (Discount PPS):** `Discount PPS = Round PPS * (1 - Discount Rate)`
4. **Effective Conversion Price:** `Effective Price = min(Cap PPS, Discount PPS)`
   *(Note: If a Valuation Floor is present, the conversion price will not go below `Valuation Floor / Existing Shares`)*
5. **SAFE Shares Issued:** `SAFE Shares = SAFE Investment / Effective Price`

**Post-Money Valuation with SAFEs:**
`Post-Money Valuation = Total Shares (after all conversions) * Round PPS`
*(This is higher than `Pre-Money + New Investment` because the SAFE investor's discounted shares add extra value at the round price.)*

## 2. Convertible Loan Agreement (CLA) Calculator
### Overview
A Convertible Loan Agreement (CLA) is a loan designed to convert into shares rather than be repaid in cash, typically at a future priced equity round.

### Key Terms
- **Principal:** The original loan amount.
- **Interest Rate:** The fee for the use of the money (Simple or Compound).
- **Conversion Amount:** The total value that converts into equity (Principal + Accrued Interest).
- **Maturity Date:** Deadline for conversion or cash repayment.
- **Qualifying Round:** A funding round that triggers the conversion (often has a minimum size).

### Formulas & Logic
1. **Conversion Amount:** `Conversion Amount = Principal + (Principal * Interest Rate * Time)`
2. **Effective Conversion Price:** `Effective Price = min(Cap PPS, Discount PPS)`
3. **CLA Shares Issued:** `CLA Shares = Conversion Amount / Effective Price`

## 3. Loan Calculator
### Overview
A standard debt instrument agreement where a party lends money in exchange for repayment of the principal plus interest.

### Formulas
1. **Simple Interest:** `Interest = Principal * Annual Interest Rate * (Months / 12)`
2. **Compound Interest:** `Total Repayment = Principal * (1 + Annual Interest Rate)^(Months / 12)`

## 4. Priced Equity (Venture) Calculator
### Overview
A priced equity round is a fundraise where the company and investor agree on a valuation and price per share before investment.

### Key Terms
- **Pre-money Valuation:** Agreed value of the company before new investment.
- **Post-money Valuation:** Value after investment (`Pre-money + Investment`).
- **Investor Ownership %:** `Investment / Post-money Valuation`. *(Note: Using Pre-money as the denominator is a common mistake.)*

### Formulas & Logic
1. **Price Per Share (PPS):** `PPS = Pre-money Valuation / Pre-round Shares`
2. **New Shares Issued:** `New Shares = Investment / PPS`

## 5. Cap Table & Dilution Simulator
### Overview
This tool models the dilution occurring when multiple SAFEs and CLAs convert at a priced funding round. It handles simultaneous conversions and various valuation cap types.

### Calculation Sequence
1. **Round Pricing:** Calculate `Round PPS` and `Round Shares` based on Pre-money valuation.
2. **SAFE Conversion:** Calculate `Effective PPS` for each SAFE and determine `SAFE Shares`.
3. **CLA Conversion:** Calculate Accrued Interest, `Conversion Amount`, and `CLA Shares`.
4. **Final Cap Table Synthesis:** 
   - `Total Post-Round Shares = Pre-round shares + New Round shares + SAFE shares + CLA shares`
   - `Ownership % = (Shares held by party) / Total Post-Round Shares`
   - `Final Post-Money Valuation = Total Post-Round Shares * Round PPS`

## 6. Compare Calculator
### Logic
The comparison logic evaluates the conversion mechanisms (Valuation Cap vs. Discount Rate) to determine which is more favorable to the investor.
- Output: Selects `min(Cap Price, Discount Price)` as the effective conversion price.
- Identifies the "Mechanism Boundary" — the exact round valuation at which the cap becomes more favorable than the discount.

## 7. Runway Calculator
### Logic
Standard financial runway calculation.
- **Formula:** `Runway (Months) = Current Cash Balance / Monthly Burn Rate`
