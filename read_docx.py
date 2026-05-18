import zipfile
import re
import sys
import io

def read_docx(path):
    try:
        with zipfile.ZipFile(path) as docx:
            content = docx.read('word/document.xml').decode('utf-8')
            content = content.replace('</w:p>', '\n')
            text = re.sub('<[^>]+>', '', content)
            return text
    except Exception as e:
        return str(e)

if __name__ == '__main__':
    with io.open(r'c:\Users\Admin\Documents\VprepAnti\docs_text.txt', 'w', encoding='utf-8') as f:
        for arg in sys.argv[1:]:
            f.write(f"--- CONTENT OF {arg} ---\n")
            f.write(read_docx(arg))
            f.write("\n\n")
