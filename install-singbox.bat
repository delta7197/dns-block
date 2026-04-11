@echo off
setlocal enabledelayedexpansion

echo ========================================
echo   Install sing-box via winget
echo ========================================
echo.

:: Check if winget is available
where winget >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] winget not found.
    echo Please update Windows or install App Installer from Microsoft Store.
    pause
    exit /b 1
)

:: Check if sing-box is already installed
sing-box version >nul 2>&1
if %errorlevel% equ 0 (
    echo [INFO] sing-box is already installed.
    echo [INFO] Skipping installation.
    exit /b 0
)

:: Proceed with installation
echo [INFO] Installing sing-box...
winget install --id SagerNet.sing-box --accept-package-agreements --accept-source-agreements --disable-interactivity >nul 2>&1

:: Check result
if %errorlevel% equ 0 (
    echo.
    echo [SUCCESS] Installation completed!
    echo [NEXT] Open a new terminal and run: sing-box version
    exit /b 0
) else (
    echo.
    echo [ERROR] Installation failed (code: %errorlevel%)
    echo - Check your internet connection
    echo - Run this script as Administrator
    pause
    exit /b 1
)