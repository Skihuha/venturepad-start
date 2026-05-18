import re
import os

FILE_PATH = "app/tasks/report_tasks.py"

with open(FILE_PATH, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update regex for filler words
content = re.sub(
    r"fillers = len\(re\.findall\(r'\\b\(um\|uh\|like\|you know\|basically\|right\|.*?\\b', transcript, re\.IGNORECASE\)\)",
    r"fillers = len(re.findall(r'\\b(um|uh|like|you know|basically|right|sort of|kind of|i mean|to be honest|actually|literally|at the end of the day|so yeah|and stuff|whatever|honestly|just to be clear|i feel like)\\b', transcript, re.IGNORECASE))",
    content
)

# 2. Add duration delta calculation
voice_calc = """        words = len(transcript.split())
        wpm = round((words / duration_seconds) * 60) if duration_seconds > 0 else 0
        fillers = len(re.findall(r'\\b(um|uh|like|you know|basically|right|sort of|kind of|i mean|to be honest|actually|literally|at the end of the day|so yeah|and stuff|whatever|honestly|just to be clear|i feel like)\\b', transcript, re.IGNORECASE))

        # Pitch duration penalty
        pitch_duration_target = ctx.get("pitch_duration_target", "not specified")
        duration_penalty_text = ""
        try:
            target_sec = int(pitch_duration_target)
            delta = duration_seconds - target_sec
            delta_pct = (delta / target_sec) * 100
            duration_penalty_text = f"\\nDURATION CONTEXT — This founder was targeting a {target_sec}-second pitch. They spoke for {round(duration_seconds)} seconds (delta: {round(delta_pct)}% over/under target). Factor this into your pacing score and overall_score. A founder who cannot control their own pitch length will struggle to control a board room."
        except:
            pass"""

content = re.sub(
    r"        words = len\(transcript\.split\(\)\).*?feedback_tone = ctx\.get\(\"feedback_tone\", \"balanced\"\)",
    voice_calc + """\n        startup_name = ctx.get("startup_name", "the startup")
        sector = ctx.get("sector", "tech")
        stage = ctx.get("stage", "seed")
        target_raise = ctx.get("target_raise_usd", "undisclosed")
        traction_summary = ctx.get("traction_summary", "not provided")
        investor_persona = ctx.get("investor_persona", "VC")
        hardest_objection = ctx.get("hardest_objection", "not provided")
        feedback_tone = ctx.get("feedback_tone", "balanced")""",
    content,
    flags=re.DOTALL
)

print("Updates applied in memory. (Script generated to inspect further)")
