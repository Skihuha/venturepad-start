@echo off
cd /d "%~dp0backend"
echo Starting VenturePrep backend...
echo Working directory: %CD%
echo.
.venv\Scripts\uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
