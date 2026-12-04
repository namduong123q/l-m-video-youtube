@echo off
setlocal enabledelayedexpansion
title AI Video Studio - Local Windows Launcher

echo ===================================================
echo   AI Video Studio - Khoi dong Local-First (Windows)
echo ===================================================
echo.

where python >nul 2>&1
if errorlevel 1 (
    echo [LOI] Khong tim thay Python. Hay cai Python 3.11+ tai https://www.python.org/downloads/
    pause
    exit /b 1
)

where ffmpeg >nul 2>&1
if errorlevel 1 (
    echo [CANH BAO] Chua tim thay FFmpeg trong PATH.
    echo Hay cai dat nhanh bang lenh: winget install Gyan.FFmpeg
    echo Ung dung van mo giao dien, nhung can FFmpeg de xuat MP4 chuan YouTube.
    echo.
)

if not exist ".venv" (
    echo [1/4] Dang tao moi truong ao Python (.venv)...
    python -m venv .venv
)

call .venv\Scripts\activate.bat

echo [2/4] Dang kiem tra thu vien Python FastAPI...
pip install -q -r requirements.txt

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
        echo [INFO] Da tao file .env tu .env.example. Ban co the them GEMINI_API_KEY neu dung free-tier.
    )
)

echo [3/4] Dang khoi dong Backend FastAPI tai http://127.0.0.1:8000 ...
start "AI Video Studio Backend" cmd /k "call .venv\Scripts\activate.bat && uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

cd ..
if exist "package.json" (
    where npm >nul 2>&1
    if not errorlevel 1 (
        echo [4/4] Dang khoi dong Giao dien Frontend tai http://localhost:3000 ...
        if not exist "node_modules" call npm install
        start "AI Video Studio Frontend" cmd /k "npm run dev"
        timeout /t 3 >nul
        start http://localhost:3000
    )
)

echo.
echo Hoan tat! Backend: http://127.0.0.1:8000 | Frontend: http://localhost:3000
pause
