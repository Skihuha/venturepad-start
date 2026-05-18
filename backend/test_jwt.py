import base64
from jose import jwt

token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVlb2phZmx6anJuc3FtbnFiemdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkyMjYsImV4cCI6MjA4OTQxNTIyNn0.YuWffLxar3XLPHWisZJfPvUW1DleNeNo2X47TjjO1Xg"
secret = "fsHTET0TlSpd8dWnyh6hDfA/d2UNA0r/GRgJZN11RM1I9PceLN3HpvyykeNjH9bXoyLR+8qqN/Fu3i+2XLgKjw=="

options = {
    "verify_aud": False,
    "verify_iss": False,
    "verify_iat": False,
    "verify_exp": False,
    "verify_nbf": False,
}

try:
    print("Testing with RAW secret:")
    payload = jwt.decode(token, secret, algorithms=["HS256"], options=options)
    print("SUCCESS WITH RAW:", payload)
except Exception as e:
    print("FAILED WITH RAW:", e)

try:
    print("\nTesting with BASE64 DECODED secret:")
    decoded_secret = base64.b64decode(secret)
    payload = jwt.decode(token, decoded_secret, algorithms=["HS256"], options=options)
    print("SUCCESS WITH BASE64:", payload)
except Exception as e:
    print("FAILED WITH BASE64:", e)
