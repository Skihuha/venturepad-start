import re

with open('src/pages/PitchAnalysisPage.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

video_render_match = re.search(
    r'(<h2 className="font-sans text-2xl font-bold">Video Analysis Results</h2>.*?)(<Button\s*onClick=\{\(\) => \{ setReport\(null\); setSession\(null\); setRecording\(false\); \}\})',
    content,
    re.DOTALL
)

if video_render_match:
    video_content_before = video_render_match.group(1)
    button_part = video_render_match.group(2)
    
    # We can just do a simple replacement
    if 'const [deepAnalysis, setDeepAnalysis] = useState<any>(null);' not in content:
        content = content.replace(
            'const [report, setReport] = useState<any>(null);',
            'const [report, setReport] = useState<any>(null);\n  const [deepAnalysis, setDeepAnalysis] = useState<any>(null);'
        )
        
    fetch_match = re.search(
        r'const res = await apiClient\.get<any>\(`/video/\$\{session\.id\}/report`\);\s*'
        r'if \(res\.status === "completed" && res\.report\) \{\s*'
        r'setReport\(res\.report\);\s*'
        r'setLoading\(false\);',
        content,
        re.DOTALL
    )
    if fetch_match:
        content = content.replace(
            fetch_match.group(0),
            'const res = await apiClient.get<any>(`/video/${session.id}/report`);\n          if (res.status === "completed" && res.report) {\n            setReport(res.report);\n            setDeepAnalysis(res.deep_analysis || null);\n            setLoading(false);'
        )
        
    deep_analysis_ui_match = re.search(
        r'(\{\/\* Deep analysis \*\/\}\s*\{deepAnalysis && \(\s*<div className="space-y-4">.*?\)\}\s*<\/div>\s*\)\})',
        content,
        re.DOTALL
    )
    
    if deep_analysis_ui_match:
        deep_analysis_ui = deep_analysis_ui_match.group(1)
        new_video_render = video_content_before + "\n\n        " + deep_analysis_ui + "\n\n        " + button_part
        content = content.replace(video_render_match.group(0), new_video_render)
        with open('src/pages/PitchAnalysisPage.tsx', 'w', encoding='utf-8') as f:
            f.write(content)
        print('Injected successfully.')
    else:
        print('Deep analysis UI block not found.')
else:
    print('VideoTab render block not found.')
