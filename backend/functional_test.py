import sys
import logging
from fastapi.testclient import TestClient

logging.basicConfig(level=logging.INFO, filename='functional_log.txt', filemode='w', encoding='utf-8')
logger = logging.getLogger(__name__)

logger.info("Initializing comprehensive module test suite...")

try:
    from app.main import app
    client = TestClient(app)
    logger.info("FastAPI TestClient loaded successfully.")
    
    modules_to_test = [
        ("Dashboard Feed", "GET", "/api/v1/dashboard/feed", None),
        ("Investors Search", "GET", "/api/v1/investors/search?page=1", None),
        ("Prompts Search", "GET", "/api/v1/prompts/search?page=1", None),
        ("Voice Session Start", "POST", "/api/v1/voice/start", None),
        ("Video Session Start", "POST", "/api/v1/video/start", None),
        ("Simulation Start", "POST", "/api/v1/simulation/start", {
            "persona_id": "test", 
            "difficulty": "friendly", 
            "geography": "Global"
        })
    ]
    
    failures = 0
    passed = 0
    
    for name, method, url, json_data in modules_to_test:
        logger.info(f"-> Testing {name} Endpoint [{method} {url}]")
        try:
            if method == "GET":
                response = client.get(url)
            else:
                response = client.post(url, json=json_data)
                
            if response.status_code in [200, 201]:
                logger.info(f"   [PASS] Details valid json keys: {list(response.json().keys())[:3]}")
                passed += 1
            else:
                logger.error(f"   [FAIL] Expected 200, got {response.status_code}: {response.text}")
                failures += 1
        except Exception as e:
            logger.error(f"   [CRASH] {str(e)}")
            failures += 1

    logger.info("====================================")
    logger.info(f"TEST RUN COMPLETE: {passed}/{passed+failures} Passed")
    logger.info("====================================")
    
except Exception as e:
    logger.critical("Failed to load FastAPI App. Database or Dependency exception:")
    import traceback
    traceback.print_exc()
