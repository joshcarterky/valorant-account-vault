@echo off
cd /d "%~dp0"
echo Building Valorant Account Vault...
echo.

:: Use venv Python if available
if exist ".venv\Scripts\python.exe" (
    set PYTHON=".venv\Scripts\python.exe"
    set PIP=".venv\Scripts\pip.exe"
) else (
    set PYTHON=python
    set PIP=pip
)

:: Install/upgrade PyInstaller
%PIP% install --quiet --upgrade pyinstaller

:: Clean previous build
if exist "dist\ValorantAccountVault" rmdir /s /q "dist\ValorantAccountVault"
if exist "build\ValorantAccountVault"  rmdir /s /q "build\ValorantAccountVault"

:: Build app
%PYTHON% -m PyInstaller ValorantAccountVault.spec

if errorlevel 1 (
    echo.
    echo BUILD FAILED. See errors above.
    pause
    exit /b 1
)

:: Build installer
echo.
echo Building installer...
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" installer.iss

if errorlevel 1 (
    echo.
    echo INSTALLER BUILD FAILED. See errors above.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo  Done!
echo  Installer: dist\ValorantAccountVault_Setup.exe
echo ============================================================
echo.
pause
