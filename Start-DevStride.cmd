@echo off
cd /d "%~dp0"
if exist ".local\venv\Scripts\python.exe" (
    ".local\venv\Scripts\python.exe" tools\windows\run.py %*
) else (
    python tools\windows\run.py %*
)
if errorlevel 1 pause
