# VenturePrep Accelerator Tier: System Specification & Features Guide

This document describes the security, authorization, hierarchy structure, and functional scope of the **VenturePrep Accelerator Tier**. It details how organizations, cohorts, and credit pools operate under a secure, multi-tenant framework.

---

## 🔐 1. Authentication & Role-Based Access Control (RBAC)

The Accelerator Tier introduces a secure role hierarchy. Users are linked to a specific organization and cohort via the `cohort_members` mapping table. The backend checks these memberships on every request to prevent cross-tenant data leaks.

```
       [Platform Super Admin] (ventureprep.ai/admin)
                 |
        [Program Admin / Partner] (Level 3 - Accelerator Director)
                 |
        [Program Mentor / Advisor] (Level 2 - Cohort Mentor)
                 |
        [Cohort Founder] (Level 1 - Startup Participant)
```

### 👤 Role & Feature Matrix

| Feature / Action | Cohort Founder (L1) | Program Mentor (L2) | Program Admin (L3) |
| :--- | :---: | :---: | :---: |
| **Use AI Agents (Deck Master, VC Sim)** | Yes (billed to cohort pool) | No | No |
| **Take Psychometric DNA Assessment** | Yes (Free) | No | No |
| **View Own Dashboard & Vault** | Yes (Private) | No | No |
| **Manage Startup Private IP Settings** | Yes (Opt-in Sharing) | No | No |
| **Join Scheduled Group Sessions** | Yes | Yes | Yes |
| **View Assigned Startups (Shared)** | No | Yes (Consented Only) | Yes (Consented Only) |
| **Leave Feedback & Comments** | No | Yes | Yes |
| **View Cohort Readiness Grid** | No | No | Yes |
| **Allocate Central Credit Pools** | No | No | Yes |
| **Configure Per-Founder Credit Limits** | No | No | Yes |
| **Generate Safe Invite Tokens** | No | No | Yes |
| **Schedule Group Masterclasses** | No | No | Yes |

---

## 🛡️ 2. Privacy & Data Gating Policies

Founder IP protection is a core architecture pillar. Every startup’s Pitch Deck, Founder DNA Report, VC Simulation transcript, and Financial Vault is **100% private to the founder by default**.

### The Consent Mechanism (Opt-In Sharing)
Under the **Settings** panel, founders can toggle granular visibility switches. When toggled, the cohort's database relation maps the permissions:

*   **`share_dna` (Default: OFF):** When active, gives `cohort_admin` and `cohort_mentor` access to their psychometric archetype and *Brutal Check* highlights to guide mentorship.
*   **`share_deck_reviews` (Default: OFF):** When active, displays the slide-by-slide AI scorecard to mentors so they can help refine structural weaknesses.
*   **`share_vault` (Default: OFF):** When active, displays their GTM, traction, and funding goals to cohort directors to streamline investor matching.
*   **`share_readiness` (Default: ON):** Displays their objective, numerical readiness indicators (completed items, progress milestones) on the Accelerator's Cohort Grid.

---

## 💳 3. Central Credit Pool & Transaction Ledger

Accelerators fund early-stage startups not just with cash, but with resources. The **Shared Credit Pool** allows startups in a cohort to draw credits from a central B2B account to run deep premium diagnostics.

### 1. Credit Limit Policies
*   **Central Pool:** Bought in bulk by the accelerator (e.g. 5,000 credits).
*   **Cap-per-Founder:** The Accelerator Director sets a ceiling (e.g., maximum 60 credits per startup) to prevent any single cohort member from draining the organization's entire budget.
*   **Double-Entry Audit:** Every spend logs a negative transaction against the organization and user in `credit_ledger` (concurrency-safe via row locks), ensuring complete cost transparency.

---

## 🤝 4. Interactive Group Sessions & AI Sandboxes

 accelerators can host cohort masterclasses directly inside the platform.

### Features:
1.  **Shared Calendar Invites:** Auto-generates meeting links (Zoom/Google Meet/Teams) and emails calendar invitations to all cohort members.
2.  **Embedded AI VC Sandbox:** 
    *   The director schedules a session and binds a specific AI VC model (e.g., "The Brutal Due Diligence Skeptic").
    *   During the masterclass, founders join and can interact with the sandbox model simultaneously in independent chat threads.
    *   Mentors can view a live activity dashboard to see which startups are answering robustly and where major conceptual gaps exist.
3.  **Bulk Negotiation Playbooks:** Leaders can upload a sample standard Term Sheet. The AI Audits the doc cohort-wide and creates a list of common predatory terms (e.g., "80% of our startups have a 2x Liquidation Preference in their drafts").

---

## 🚀 5. Getting Started (Cohort Director Checklist)

1.  **Configure Portal:** Go to your personalized URL: `ventureprep.ai/portal/[your-slug]` and add logo branding.
2.  **Deposit Credits:** Check your B2B balance inside the credits dashboard.
3.  **Set Startup Caps:** Adjust the slider to define credit caps per startup (standard recommendation is 80 credits per cohort member).
4.  **Invite Cohort:** Click "Generate Onboarding Links". Copy the cryptographic URL and send it to your cohort via email/Slack.
5.  **Schedule First Bootcamp:** Schedule your first "AI VC Simulation Masterclass" and assign the Mock VC agent context.
