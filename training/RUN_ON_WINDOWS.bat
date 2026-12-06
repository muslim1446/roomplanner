@echo off
title Train Room Planner AI (Safe 4-Core CPU Mode)
cd /d "%~dp0"

echo ============================================================
echo   Room Planner AI Trainer - Zero-Lag Laptop Mode
echo   Runs on 4 CPU threads, less than 200 MB RAM, no GPU needed.
echo ============================================================
echo.

python --version >nul 2>&1
if errorlevel 1 (
    py -3 --version >nul 2>&1
    if errorlevel 1 (
        echo [!] Python was not found on this PC.
        echo     1. Open https://www.python.org/downloads/
        echo     2. Download Python 3 and tick "Add python.exe to PATH" during install.
        echo     3. Double-click this file again!
        pause
        exit /b 1
    ) else (
        set PY_CMD=py -3
    )
) else (
    set PY_CMD=python
)

echo Checking required math package (numpy)...
%PY_CMD% -c "import numpy" >nul 2>&1
if errorlevel 1 (
    echo Installing numpy (small ~35 MB download, one time only)...
    %PY_CMD% -m pip install --user numpy
    if errorlevel 1 (
        echo [!] Could not install numpy automatically. Check your internet connection.
        pause
        exit /b 1
    )
)

echo.
echo Starting training now (usually takes ~45 to 90 seconds)...
echo Your browser and laptop will stay smooth while this runs.
echo.
%PY_CMD% train_spatial_ai.py --output spatial_civilization_ai.json

if errorlevel 1 (
    echo.
    echo [!] Training stopped with an error. See the message above.
    pause
    exit /b 1
)

echo.
echo SUCCESS! Your file "spatial_civilization_ai.json" is ready in this folder:
echo   %cd%\spatial_civilization_ai.json
echo.
echo Open the Room Planner website, click "Upload Trained AI File",
echo and select "spatial_civilization_ai.json".
echo.
pause
