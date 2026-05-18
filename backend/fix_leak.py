import re

with open("app/tasks/report_tasks.py", "r", encoding="utf-8") as f:
    content = f.read()

# Voice Report Fix
voice_match = re.search(
    r'(async def async_generate_voice_report.*?vault_context = ctx\.get\("vault_context", ""\)\n)(.*?)'
    r'(        overall_score = deep_analysis\.get\("overall_score"\)\n'
    r'        if overall_score is None:\n'
    r'            overall_score = float\(sum\(d\["score"\] for d in report_data\["dimensions"\]\) \/ 4\)\n\n'
    r'        session\.overall_score = float\(overall_score\)\n'
    r'        session\.dimensions_score = report_data\n'
    r'        session\.deep_analysis = deep_analysis\n'
    r'        session\.status = "completed"\n'
    r'        await db\.commit\(\))',
    content,
    re.DOTALL
)

if voice_match:
    voice_part1 = voice_match.group(1)
    voice_part2 = voice_match.group(2)
    voice_part3 = voice_match.group(3)

    # Dedent part 2
    voice_part2_dedented = "\n".join(line[4:] if line.startswith("    ") else line for line in voice_part2.split("\n"))

    new_voice = voice_part1 + "\n" + voice_part2_dedented + """
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VoiceSession).where(VoiceSession.id == session_id))
        session = result.scalars().first()
        if session:
            overall_score = deep_analysis.get("overall_score")
            if overall_score is None:
                overall_score = float(sum(d["score"] for d in report_data["dimensions"]) / 4)
            session.overall_score = float(overall_score)
            session.dimensions_score = report_data
            session.deep_analysis = deep_analysis
            session.status = "completed"
            await db.commit()
"""
    content = content.replace(voice_match.group(0), new_voice)


# Video Report Fix
video_match = re.search(
    r'(async def async_generate_video_report.*?feedback_tone = ctx\.get\("feedback_tone", "balanced"\)\n'
    r'        tone_instruction = _tone_instruction\(feedback_tone\)\n'
    r'        \n'
    r'        # Approximate duration since Video session doesn\'t pass it yet\n'
    r'        words = len\(transcript\.split\(\)\)\n'
    r'        approx_duration = words \/ 2\.5\n'
    r'        duration_constraint, duration_delta_pct, penalty = _build_duration_context\(approx_duration, pitch_duration_target\)\n\n'
    r'        vault_context = ctx\.get\("vault_context", ""\)\n'
    r'        vault_escalation, vault_escalation_applied = _build_vault_escalation\(vault_context\)\n)(.*?)'
    r'(        overall_score = deep_analysis\.get\("overall_score", 7\.0\)\n'
    r'        session\.overall_score = float\(overall_score\)\n'
    r'        session\.dimensions_score = report_data\n'
    r'        session\.deep_analysis = deep_analysis\n'
    r'        session\.status = "completed"\n'
    r'        await db\.commit\(\))',
    content,
    re.DOTALL
)

if video_match:
    video_part1 = video_match.group(1)
    video_part2 = video_match.group(2)
    
    # Dedent part 2
    video_part2_dedented = "\n".join(line[4:] if line.startswith("    ") else line for line in video_part2.split("\n"))

    new_video = video_part1 + "\n" + video_part2_dedented + """
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VideoSession).where(VideoSession.id == session_id))
        session = result.scalars().first()
        if session:
            overall_score = deep_analysis.get("overall_score", 7.0)
            session.overall_score = float(overall_score)
            session.dimensions_score = report_data
            session.deep_analysis = deep_analysis
            session.status = "completed"
            await db.commit()
"""
    content = content.replace(video_match.group(0), new_video)

with open("app/tasks/report_tasks.py", "w", encoding="utf-8") as f:
    f.write(content)

print("DB Connection leak fixed!")
