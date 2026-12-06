@echo off
title Mathematical Parameter Optimizer (CPU Mode)
cd /d "%~dp0"

echo ============================================================
echo   Numerical Matrix Optimization Utility
echo   4-Thread CPU Computation Mode (Low Resource Footprint)
echo ============================================================
echo.

python --version >nul 2>&1
if not errorlevel 1 (
    set "PY_CMD=python"
    goto check_numpy
)

py -3 --version >nul 2>&1
if not errorlevel 1 (
    set "PY_CMD=py -3"
    goto check_numpy
)

echo [!] Python was not detected in system PATH.
echo     1. Download Python from https://www.python.org/downloads/
echo     2. Ensure "Add python.exe to PATH" is checked during setup.
echo     3. Run this file again.
pause
exit /b 1

:check_numpy
echo Verifying computational library dependencies ^(numpy^)...
%PY_CMD% -c "import numpy" >nul 2>&1
if not errorlevel 1 goto run_training

echo Initializing required math packages...
%PY_CMD% -m pip install --user numpy
if errorlevel 1 (
    echo [!] Package installation failed. Please check your network connection.
    pause
    exit /b 1
)

:run_training
echo.
echo Executing calculation pipeline ^(approx. 45 - 90 seconds^)...
echo Processing in background threads.
echo.
%PY_CMD% train_spatial_ai.py --output spatial_civilization_ai.json

if errorlevel 1 (
    echo.
    echo [!] Process terminated with an exit error code. Review logs above.
    pause
    exit /b 1
)

echo.
echo SUCCESS: The target data file has been compiled. Review it before updating the bundled model artifact:
echo   %cd%\spatial_civilization_ai.json
echo.
echo Process complete.
echo.
pause
