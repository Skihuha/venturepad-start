from pydantic import BaseModel
from typing import List

class PromptSchema(BaseModel):
    id: str
    title: str
    category: str
    content: str
    variables: List[str]
    usage_count: int
    created_at: str
