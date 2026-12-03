@echo off
chcp 65001 >nul
title BookHelper 读书人物图谱助手
echo.
echo   =============================================
echo     BookHelper · 读书人物关系与场景图谱助手
echo   =============================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo   [错误] 未检测到 Node.js，请先安装 Node.js ^(v18+^)
    pause
    exit /b 1
)
echo   正在启动本地服务...
start "" "http://localhost:3456"
node "%~dp0server.js"
pause
