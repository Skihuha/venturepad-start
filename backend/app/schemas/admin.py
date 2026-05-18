from pydantic import BaseModel
from typing import Dict

class AdminStatsSchema(BaseModel):
    total_users: int
    active_users_30d: int
    total_decks_analyzed: int
    total_simulations: int
    avg_readiness_score: float
    llm_cost_by_module: Dict[str, float]
    advisor_jobs: Dict[str, int]
