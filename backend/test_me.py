import httpx
import asyncio

async def main():
    url = "http://localhost:8000/api/v1/auth/me"
    token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVlb2phZmx6anJuc3FtbnFiemdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkyMjYsImV4cCI6MjA4OTQxNTIyNn0.YuWffLxar3XLPHWisZJfPvUW1DleNeNo2X47TjjO1Xg"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(url, headers={"Authorization": f"Bearer {token}"})
            print(f"Status Code: {resp.status_code}")
            print(f"Response: {resp.text}")
    except Exception as e:
        print(f"Request failed: {e}")

if __name__ == "__main__":
    asyncio.run(main())
