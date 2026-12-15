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
:: Version comes from vault_app\version.py
%PYTHON% -c "from vault_app.version import __version__ as v; print(v)" > build\appver.txt
set /p APPVER=<build\appver.txt
echo Version %APPVER%
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" /DAppVersion=%APPVER% installer.iss

if errorlevel 1 (
    echo.
    echo INSTALLER BUILD FAILED. See errors above.
    pause
    exit /b 1
)

:: SHA-256 file the in-app updater verifies against (upload both to the GitHub release)
powershell -NoProfile -Command "(Get-FileHash dist\ValorantAccountVault_Setup.exe -Algorithm SHA256).Hash.ToLower() | Set-Content -NoNewline -Encoding ascii dist\ValorantAccountVault_Setup.exe.sha256"
echo.
echo ============================================================
echo  Done!
echo  Installer: dist\ValorantAccountVault_Setup.exe
echo  Hash:      dist\ValorantAccountVault_Setup.exe.sha256
echo  Release:   tag v%APPVER% with both files
echo ============================================================
echo.
pause
