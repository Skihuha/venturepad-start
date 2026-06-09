"""
Agent Configuration Service
Loads agent personas, skills, and question configs from the /agents directory.
"""
import json
import os
import functools
from typing import Any

# ═══════════════════════════════════════════════════════════════════
# FILE: agent_config_service.py
# PURPOSE: Load agent personas, questions, and simulation persona configs from /agents filesystem
# KEY SECTIONS: (grep "SECTION:" to find line numbers)
#   • Path setup + _read_file helper
#   • Agent persona / skills loaders
#   • Question loaders (by level, flat, all levels)
#   • Simulation persona loaders
#   • extract_system_prompt_from_persona()
# EXTERNAL DEPS: /agents directory on filesystem (persona.md, skills.md, questions.json)
# ═══════════════════════════════════════════════════════════════════

# ── SECTION: Path setup + _read_file helper ───────────────────────────────────
# Base path to the agents directory (relative to the backend root)
_AGENTS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "agents")


def _read_file(path: str) -> str:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return f.read()
    except FileNotFoundError:
        return ""


# ── SECTION: Agent persona / skills loaders ──────────────────────────────────
# ── SECTION: Agent persona / skills loaders ──────────────────────────────────
from app.services import dna_questions

def get_agent0_levels(stage: str = "idea", path: str = "market_thesis") -> list[dict[str, Any]]:
    """Return levels structured for Agent 0 containing dynamic branching paths."""
    routing_q = dna_questions.ROUTING_QUESTIONS.get(stage, dna_questions.ROUTING_QUESTIONS["idea"])
    
    stage_paths = dna_questions.PATH_QUESTIONS.get(stage, dna_questions.PATH_QUESTIONS["idea"])
    path_qs = stage_paths.get(path, stage_paths["market_thesis"])
    
    conviction_qs = dna_questions.CONVICTION_QUESTIONS
    voice_q = dna_questions.VOICE_CAPTURE_QUESTION
    
    # Custom tags and taglines for the levels
    emojis = {
        "idea": "💡",
        "mvp": "🛠️",
        "traction": "📈",
        "seed": "🚀"
    }
    stage_emoji = emojis.get(stage, "💡")
    
    return [
        {
            "level": 1,
            "label": "Core Alignment",
            "emoji": stage_emoji,
            "tagline": "The Origin Story",
            "description": "Where the mission became personal.",
            "questions": [routing_q]
        },
        {
            "level": 2,
            "label": "Deep Scenarios",
            "emoji": "🧠",
            "tagline": "Calibrating the Engine",
            "description": "Deep tactical scenarios that reveal your psychological operating systems under stress.",
            "questions": path_qs
        },
        {
            "level": 3,
            "label": "The Stress Test",
            "emoji": "🔥",
            "tagline": "Conviction Stress-Test",
            "description": "Brutal friction targeting your core assumption gaps and relationship with failure.",
            "questions": conviction_qs
        },
        {
            "level": 4,
            "label": "Linguistic Fingerprint",
            "emoji": "🎙️",
            "tagline": "Your Voice, Un-filtered",
            "description": "The raw truth about the problem in your own unfiltered words.",
            "questions": [voice_q]
        }
    ]


def get_agent_persona(agent_name: str) -> str:
    """Return the persona.md content for an agent."""
    path = os.path.join(_AGENTS_DIR, agent_name, "persona.md")
    return _read_file(path)


def get_agent_skills(agent_name: str) -> str:
    """Return the skills.md content for an agent."""
    path = os.path.join(_AGENTS_DIR, agent_name, "skills.md")
    return _read_file(path)


def get_agent_questions(agent_name: str) -> dict[str, Any]:
    """Return the parsed questions.json for an agent."""
    if agent_name == "agent0":
        # Simulate questions.json structure for agent0
        return {
            "stages": {
                stage: {"levels": get_agent0_levels(stage)}
                for stage in ["idea", "mvp", "traction", "seed"]
            }
        }
    path = os.path.join(_AGENTS_DIR, agent_name, "questions.json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


# ── SECTION: Question loaders (by level, flat, all levels) ───────────────────
def get_questions_for_level(agent_name: str, level: int, stage: str = "idea", path: str = "market_thesis") -> list[dict[str, Any]]:
    """Return questions for a specific level from the agent's questions.json based on stage."""
    if agent_name == "agent0":
        levels = get_agent0_levels(stage, path)
        for lvl in levels:
            if lvl.get("level") == level:
                return lvl.get("questions", [])
        return []

    config = get_agent_questions(agent_name)
    levels = []
    if "stages" in config:
        stage_data = config["stages"].get(stage, {})
        levels = stage_data.get("levels", [])
    else:
        levels = config.get("levels", [])
        
    for lvl in levels:
        if lvl.get("level") == level:
            return lvl.get("questions", [])
    return []


def get_all_questions_flat(agent_name: str, stage: str = "idea", path: str = "market_thesis") -> list[dict[str, Any]]:
    """Return all questions in a flat list across all levels for a specific stage and path."""
    if agent_name == "agent0":
        levels = get_agent0_levels(stage, path)
        questions = []
        for lvl in levels:
            questions.extend(lvl.get("questions", []))
        return questions

    config = get_agent_questions(agent_name)
    questions = []
    
    levels = []
    if "stages" in config:
        stage_data = config["stages"].get(stage, {})
        levels = stage_data.get("levels", [])
    else:
        levels = config.get("levels", [])
        
    for lvl in levels:
        questions.extend(lvl.get("questions", []))
    return questions


def get_all_levels(agent_name: str, stage: str = "idea", path: str = "market_thesis") -> list[dict[str, Any]]:
    """Return all levels with their metadata and questions for a specific stage and path."""
    if agent_name == "agent0":
        return get_agent0_levels(stage, path)
    config = get_agent_questions(agent_name)
    if "stages" in config:
        stage_data = config["stages"].get(stage, {})
        return stage_data.get("levels", [])
    return config.get("levels", [])


# ── SECTION: Simulation persona loaders ──────────────────────────────────────
@functools.lru_cache(maxsize=64)
def get_simulation_persona(persona_id: str) -> str:
    """Return the markdown content for a simulation persona by its ID (filename without .md)."""
    path = os.path.join(_AGENTS_DIR, "simulation", "personas", f"{persona_id}.md")
    return _read_file(path)


def list_simulation_personas() -> list[dict[str, str]]:
    """Return a list of available simulation personas with id and display name."""
    personas_dir = os.path.join(_AGENTS_DIR, "simulation", "personas")
    result = []
    try:
        for filename in os.listdir(personas_dir):
            if filename.endswith(".md"):
                persona_id = filename[:-3]
                content = _read_file(os.path.join(personas_dir, filename))
                # Extract display name from first H1
                display_name = persona_id.replace("_", " ").title()
                for line in content.splitlines():
                    if line.startswith("# Persona:"):
                        display_name = line.replace("# Persona:", "").strip()
                        break
                result.append({"id": persona_id, "name": display_name})
    except FileNotFoundError:
        pass
    return result


# ── SECTION: extract_system_prompt_from_persona() ────────────────────────────
def extract_system_prompt_from_persona(persona_content: str, difficulty: str = "medium") -> str:
    """
    Extract the LLM system prompt block from a persona markdown file
    and apply any difficulty modifiers.
    """
    system_prompt = ""
    in_code_block = False
    lines = persona_content.splitlines()
    for i, line in enumerate(lines):
        if "## System Prompt for LLM" in line:
            # Find the code block that follows
            for j in range(i + 1, len(lines)):
                if lines[j].strip() == "```":
                    if not in_code_block:
                        in_code_block = True
                    else:
                        break
                elif in_code_block:
                    system_prompt += lines[j] + "\n"
            break

    # Apply difficulty modifier
    difficulty_additions = {
        "easy": "\nFor this session, be supportive and encouraging. Ask only one follow-up question and avoid pressure.",
        "medium": "\nFor this session, maintain a standard professional pace. Probe on key metrics and team.",
        "hard": "\nFor this session, be demanding. Challenge every number and require specific data to back up claims.",
        "brutal": "\nFor this session, simulate a hostile partner meeting. Interrupt if the founder is vague. Challenge every assumption in real time. This is maximum pressure.",
    }
    system_prompt += difficulty_additions.get(difficulty, "")

    return system_prompt.strip()
