@echo off
chcp 65001 >nul
title BookHelper (局域网模式)
echo.
echo   =============================================
echo     BookHelper · 局域网模式（供微信小程序同步）
echo   =============================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo   [错误] 未检测到 Node.js，请先安装 Node.js ^(v18+^)
    pause
    exit /b 1
)
set HOST=0.0.0.0
echo   提示：首次运行如弹出防火墙提示，请选择「允许访问」。
echo.
node "%~dp0server.js"
pause
