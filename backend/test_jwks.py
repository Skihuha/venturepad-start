import asyncio
import httpx

async def test_jwks():
    url = "https://eeojaflzjrnsqmnqbzgg.supabase.co/auth/v1/.well-known/jwks.json"
    anon_key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVlb2phZmx6anJuc3FtbnFiemdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4MzkyMjYsImV4cCI6MjA4OTQxNTIyNn0.YuWffLxar3XLPHWisZJfPvUW1DleNeNo2X47TjjO1Xg"
    
    async with httpx.AsyncClient(timeout=10) as client:
        try:
            resp = await client.get(url, headers={"apikey": anon_key})
            print(f"Status Code: {resp.status_code}")
            print("Response:", resp.text)
        except Exception as e:
            print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(test_jwks())
