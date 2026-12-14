@echo off
title Melati Unified Sync Agent - NSSM Service Uninstaller

echo =======================================================
echo   MELATI GOLD SHOP - UNIFIED SYNC SERVICE UNINSTALLER
echo =======================================================
echo.

net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [ERROR] Skrip ini membutuhkan hak akses Administrator.
    echo Silakan klik kanan file ini lalu pilih "Run as Administrator".
    echo.
    pause
    exit /b 1
)

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

set "NSSM_EXE=%APP_DIR%\nssm.exe"
if not exist "%NSSM_EXE%" (
    if exist "C:\Sync\nssm.exe" set "NSSM_EXE=C:\Sync\nssm.exe"
)
if not exist "%NSSM_EXE%" (
    for /f "tokens=*" %%i in ('where nssm 2^>nul') do set "NSSM_EXE=%%i"
)

echo Menghentikan ^& menghapus MelatiSyncL1 dan MelatiSyncL2...
for %%S in (MelatiSyncL1 MelatiSyncL2) do (
    net stop %%S >nul 2>&1
    if exist "%NSSM_EXE%" (
        "%NSSM_EXE%" remove %%S confirm >nul 2>&1
    ) else (
        sc delete %%S >nul 2>&1
    )
)

echo.
echo =======================================================
echo   KEDUA SERVICE TERPADU BERHASIL DIHAPUS BERSIH
echo =======================================================
echo.
pause
