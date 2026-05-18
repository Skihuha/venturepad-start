---
name: mpesa-payment-integration
description: Guidelines and reference implementations for integrating Safaricom M-Pesa API (STK Push, B2C, C2B, etc.) into the VenturePrep ecosystem.
agent: Agent 4
version: 1.0
---

# M-Pesa Payment Integration — Agent 4 Skill File

## Purpose
This skill file provides the technical context and reference implementations for Safaricom M-Pesa integration. It enables agents (primarily Agent 4 - DIY King) to assist users in setting up payment rails, processing STK pushes, and handling transaction callbacks.

## Core Capabilities

### 1. STK Push (Lipa Na M-Pesa Online)
- **Flow**: Initiate a payment request directly to the user's phone.
- **Reference**: `references/mpesa/stk_push_query.go`, `references/mpesa/wrappers.go`
- **Key Params**: BusinessShortCode, Password, Timestamp, TransactionType, Amount, PartyA, PartyB, PhoneNumber, CallBackURL, AccountReference, TransactionDesc.

### 2. B2C (Business to Customer)
- **Flow**: Send money from a business shortcode to a customer's phone (e.g., for disbursements).
- **Reference**: `references/mpesa/b2c_topup.go`
- **Key Params**: InitiatorName, SecurityCredential, CommandID, Amount, PartyA, PartyB, Remarks, QueueTimeOutURL, ResultURL, Occasion.

### 3. Account Balance & Transaction Status
- **Flow**: Check the current balance of a shortcode or verify a specific transaction.
- **Reference**: `references/mpesa/mpesa.go`, `references/mpesa/wrappers.go`

### 4. Bill Manager & Ratiba
- **Flow**: Manage recurring payments and automated billing.
- **Reference**: `references/mpesa/bill_manager.go`, `references/mpesa/ratiba.go`

## Implementation Guidelines

- **Security**: Always use environment variables for `ConsumerKey`, `ConsumerSecret`, and `SecurityCredential`. Never hardcode credentials.
- **Validation**: Implement strict validation on phone numbers (Safaricom format: 2547XXXXXXXX or 2541XXXXXXXX).
- **Callbacks**: Ensure the `CallBackURL` and `ResultURL` are publicly accessible and use HTTPS.
- **Error Handling**: Gracefully handle M-Pesa error codes (e.g., 1032 for Request cancelled by user, 1 for Insufficient funds).

## Reference Code
The full Go implementation for these rails can be found in `skills/mpesa-payment-rails/references/mpesa/`.
