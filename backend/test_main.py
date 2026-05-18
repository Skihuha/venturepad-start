import traceback
import sys

with open('err_out.txt', 'w', encoding='utf-8') as f:
    try:
        from app.main import app
        f.write("SUCCESS\n")
    except Exception as e:
        f.write("ERROR LOADING APP:\n")
        traceback.print_exc(file=f)
