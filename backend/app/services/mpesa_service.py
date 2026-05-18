import base64
from datetime import datetime
import httpx
from fastapi import HTTPException
from app.config import settings

class MpesaService:
    def __init__(self):
        self.consumer_key = settings.MPESA_CONSUMER_KEY
        self.consumer_secret = settings.MPESA_CONSUMER_SECRET
        self.shortcode = settings.MPESA_SHORTCODE
        self.passkey = settings.MPESA_PASSKEY
        self.env = settings.MPESA_ENV
        
        if self.env == "production":
            self.base_url = "https://api.safaricom.co.ke"
        else:
            self.base_url = "https://sandbox.safaricom.co.ke"

    async def get_access_token(self) -> str:
        """Fetch Daraja API access token."""
        if not self.consumer_key or not self.consumer_secret:
            raise HTTPException(status_code=500, detail="M-Pesa credentials not configured.")
        
        auth_str = f"{self.consumer_key}:{self.consumer_secret}"
        encoded_auth = base64.b64encode(auth_str.encode()).decode()
        
        async with httpx.AsyncClient() as client:
            try:
                response = await client.get(
                    f"{self.base_url}/oauth/v1/generate?grant_type=client_credentials",
                    headers={"Authorization": f"Basic {encoded_auth}"}
                )
                response.raise_for_status()
                return response.json()["access_token"]
            except Exception as e:
                print(f"[MPESA ERROR] Token generation failed: {str(e)}")
                raise HTTPException(status_code=502, detail="Failed to authenticate with M-Pesa.")

    async def stk_push(self, phone_number: str, amount: int, account_ref: str, transaction_desc: str):
        """Initiate M-Pesa STK Push."""
        access_token = await self.get_access_token()
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        password_str = f"{self.shortcode}{self.passkey}{timestamp}"
        password = base64.b64encode(password_str.encode()).decode()
        
        # Format phone: 2547xxxxxxxx
        if phone_number.startswith("0"):
            phone_number = "254" + phone_number[1:]
        elif phone_number.startswith("+"):
            phone_number = phone_number[1:]
        
        payload = {
            "BusinessShortCode": self.shortcode,
            "Password": password,
            "Timestamp": timestamp,
            "TransactionType": "CustomerPayBillOnline",
            "Amount": amount,
            "PartyA": phone_number,
            "PartyB": self.shortcode,
            "PhoneNumber": phone_number,
            "CallBackURL": settings.MPESA_CALLBACK_URL,
            "AccountReference": account_ref,
            "TransactionDesc": transaction_desc
        }
        
        async with httpx.AsyncClient() as client:
            try:
                response = await client.post(
                    f"{self.base_url}/mpesa/stkpush/v1/processrequest",
                    json=payload,
                    headers={"Authorization": f"Bearer {access_token}"}
                )
                data = response.json()
                if response.status_code == 200 and data.get("ResponseCode") == "0":
                    return data
                else:
                    print(f"[MPESA ERROR] STK Push failed: {data}")
                    raise HTTPException(status_code=400, detail=data.get("ResponseDescription", "STK Push initiation failed"))
            except Exception as e:
                print(f"[MPESA ERROR] STK Push exception: {str(e)}")
                if isinstance(e, HTTPException): raise e
                raise HTTPException(status_code=502, detail="M-Pesa STK Push service unavailable.")

mpesa_service = MpesaService()
