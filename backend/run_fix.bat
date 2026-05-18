@echo off
echo Starting migration...
..\VprepAnti\backend\.venv\Scripts\python simple_fix_v2.py
echo Migration attempt finished.
dir migration_log.txt
