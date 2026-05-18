from app.utils.prompt_loader import load_prompt

print("TEST 1")
load_prompt("voice_analyst.txt", 
            pitch_format="demo_day_5min",
            pitch_duration_mins=3.5,
            investor_type="Seed VC",
            funding_stage="Seed",
            native_language="native_english",
            wpm_average=140, 
            wpm_opener=145,
            wpm_problem=140,
            wpm_solution=135,
            wpm_market=150,
            wpm_traction=160,
            wpm_ask=130,
            wpm_variance=15,
            rush_moments="None",
            drag_moments="None",
            filler_rate=2.0,
            filler_um_uh=1,
            filler_like_basically=2,
            filler_you_know_right=3,
            filler_so_kind_of=4,
            filler_by_section="Traction",
            filler_trend="increasing",
            strategic_pauses=3,
            lost_pauses=1,
            pause_quality="mixed",
            pitch_variance="45Hz",
            volume_consistency="drops",
            sentence_completion=85,
            energy_arc="decaying",
            transcript="test")

print("TEST 2")
load_prompt("video_analyst.txt", 
            camera_position="eye-level",
            recording_format="seated",
            lighting_quality="professional",
            pitch_duration_mins=3.5,
            investor_type="Series A",
            funding_stage="Series A",
            eye_contact_score=82,
            gaze_camera=80,
            gaze_notes=10,
            gaze_left=5,
            gaze_right=5,
            blink_rate=18,
            eye_contact_drops="1m30s (Financials)",
            gesture_freq=6,
            gesture_expansive=30,
            gesture_illustrative=50,
            gesture_self_touch=10,
            gesture_contained=10,
            gesture_alignment="aligned",
            shoulder_openness="open",
            body_lean="forward",
            posture_collapses="2m45s (Competition)",
            face_smile=20,
            face_neutral=70,
            face_tense=10,
            face_frown=0,
            smile_type="duchenne",
            head_nods=15,
            head_stability="stable",
            transcript="test")

print("TEST 3")
load_prompt("simulation_report.txt", 
        investor_type="Seed VC",
        funding_stage="Seed",
        pitch_format="Solo pitch",
        geography_context="Global",
        traction_stage="MVP",
        transcript="test")

print("TEST 4")
load_prompt("simulation_vc.txt", 
        persona_name="test", 
        difficulty="hard", 
        persona_type="VC", 
        geography="sf", 
        description="description",
        hot_button="Any vagueness on unit economics",
        scar_tissue="I backed a great team with no customer retention.",
        impressed_by="Founders who know their numbers cold.",
        your_tell="I go silent and frown slightly when I smell BS.",
        investor_type="Seed VC")

print("TEST 5")
load_prompt(
        "deck_architect.txt", 
        business_type="B2B SaaS", 
        investor_type="Series A",
        funding_stage="Seed",
        geography="Global",
        one_liner="We build tools that make founders unstoppable.",
        traction_reality="$5K MRR growing 20% MoM",
        biggest_risk="High churn in target segment"
    )

print("ALL FORMATTING TESTS PASSED SUCCESSFULLY.")
