@echo off
cd /d "%~dp0frontend"
echo Starting VenturePrep frontend...
echo Working directory: %CD%
echo.
npm run dev
