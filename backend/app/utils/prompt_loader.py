import os
from pathlib import Path

PROMPTS_DIR = Path(__file__).parent.parent / "prompts"

def load_prompt(filename: str, **kwargs) -> str:
    """
    Loads a prompt template from a text file and formats it with provided kwargs.
    Requires exactly matching {{ keys }} if using formatting, but simple str.format() uses {key}.
    """
    filepath = PROMPTS_DIR / filename
    if not filepath.exists():
        raise FileNotFoundError(f"Prompt file not found: {filename}")
        
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
        
    if kwargs:
        try:
            # simple interpolation
            return content.format(**kwargs)
        except KeyError as e:
            # if the prompt has JSON brackets {} it might crash standard format.
            # a safer alternative is to do string replacement for specific {keys}.
            for key, value in kwargs.items():
                content = content.replace(f"{{{key}}}", str(value))
            return content
            
    return content
