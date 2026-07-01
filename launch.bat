@echo off
cd /d "%~dp0"

:: Use venv if it exists, otherwise fall back to system Python
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" main.py
) else (
    python main.py
)

:: Only pause on error so the window doesn't flash on success
if errorlevel 1 (
    echo.
    echo Something went wrong. See error above.
    pause
)
