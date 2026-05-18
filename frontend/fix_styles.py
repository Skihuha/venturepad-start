import os
import re

FRONTEND_SRC = r'C:\Users\Admin\Documents\VprepAnti\VprepClaude\frontend\src'

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    original = content

    # 1. Replace gold colors with accent
    content = re.sub(r'\btext-gold(?:/\d+)?\b', lambda m: m.group(0).replace('gold', 'accent'), content)
    content = re.sub(r'\bbg-gold(?:/\d+)?\b', lambda m: m.group(0).replace('gold', 'accent'), content)
    content = re.sub(r'\bborder-gold(?:/\d+)?\b', lambda m: m.group(0).replace('gold', 'accent'), content)
    content = re.sub(r'\bring-gold(?:/\d+)?\b', lambda m: m.group(0).replace('gold', 'accent'), content)
    content = content.replace('var(--gold)', 'var(--accent)')

    # 2. Typography
    content = content.replace('font-display', 'font-sans')
    
    # 3. Playful animations removal
    animations = ['hover-shake', 'hover-bounce', 'card-flip-in', 'float-animation', 'hover-glow', 'gradient-radial-gold', 'card-3d', 'hover-lift', 'card-tilt-left', 'card-tilt-right', 'card-press', 'animate-glow', 'pulse-glow-gold']
    for anim in animations:
        content = re.sub(r'\b' + anim + r'\b', '', content)

    # 4. Spacing and Border Radius (Simplified approximations)
    content = re.sub(r'\brounded-2xl\b', 'rounded-[8px]', content)
    content = re.sub(r'\brounded-xl\b', 'rounded-[8px]', content)
    
    # Shadows
    content = re.sub(r'\bshadow-2xl\b', 'shadow-none', content)
    content = re.sub(r'\bshadow-xl\b', 'shadow-none', content)
    content = re.sub(r'\bshadow-lg\b', 'shadow-none', content)
    content = re.sub(r'\bshadow-md\b', 'shadow-none', content)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"Updated: {filepath}")

def main():
    for root, dirs, files in os.walk(FRONTEND_SRC):
        for file in files:
            if file.endswith('.tsx') or file.endswith('.ts'):
                process_file(os.path.join(root, file))

if __name__ == '__main__':
    main()
