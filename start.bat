@echo off
chcp 65001 >nul
title BookHelper 
echo.
echo   =============================================
echo     BookHelper
echo   =============================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo   Error no Node.js ^(v18+^)
    pause
    exit /b 1
)
echo   Staring...
REM start "" "http://localhost:3456"
node "%~dp0server.js"
pause
