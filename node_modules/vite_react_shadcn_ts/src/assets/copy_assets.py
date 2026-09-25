import shutil
import os

src_dir = r"C:\Users\Admin\.gemini\antigravity\brain\c5c58f0d-2394-484a-8b81-35d8ab82c80b"
dst_dir = r"C:\Users\Admin\Documents\VprepClaude\frontend\src\assets"

mapping = {
    "landing_hero_1774621765938.png": "landing-hero.png",
    "landing_how_it_works_1774621838621.png": "landing-how-it-works.png",
    "landing_chatbot_1774621929283.png": "landing-chatbot.png"
}

for src_name, dst_name in mapping.items():
    src_path = os.path.join(src_dir, src_name)
    dst_path = os.path.join(dst_dir, dst_name)
    print(f"Copying {src_path} to {dst_path}")
    try:
        shutil.copy2(src_path, dst_path)
        print("Success")
    except Exception as e:
        print(f"Error: {e}")
