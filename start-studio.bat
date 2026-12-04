@echo off
chcp 65001 >nul
title AI Video Studio
cd /d "%~dp0"

echo ============================================
echo   AI VIDEO STUDIO - khoi dong 1 click
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua cai Node.js. Tai tai https://nodejs.org roi chay lai file nay.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Dang cai thu vien lan dau, cho mot chut...
  call npm install
  if errorlevel 1 (
    echo [LOI] Cai thu vien that bai. Kiem tra mang roi chay lai.
    pause
    exit /b 1
  )
)

echo Dang khoi dong server o http://localhost:3000 ...
start /min cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3000"
call npm run dev

pause
