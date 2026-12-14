@echo off
setlocal enabledelayedexpansion
title Melati Unified Sync Agent - NSSM Service Installer

echo =======================================================
echo    MELATI GOLD SHOP - UNIFIED SYNC SERVICE INSTALLER
echo         (Inventory Firebase + Membercard Laravel)
echo                 NSSM Multi-Instance L1 ^& L2
echo =======================================================
echo.

:: 1. Cek Hak Akses Administrator
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo [ERROR] Skrip ini membutuhkan hak akses Administrator.
    echo Silakan klik kanan file ini lalu pilih "Run as Administrator".
    echo.
    pause
    exit /b 1
)

:: 2. Tentukan Direktori Kerja & Lokasi Berkas
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

echo [1/4] Memeriksa lokasi berkas aplikasi...
echo Lokasi folder kerja: %APP_DIR%

if not exist "%APP_DIR%\sync-agent-unified.cjs" (
    echo [ERROR] sync-agent-unified.cjs tidak ditemukan di "%APP_DIR%"!
    pause
    exit /b 1
)

if not exist "%APP_DIR%\.env" (
    echo [WARNING] File .env belum ditemukan di "%APP_DIR%"!
    echo Salin .env.example menjadi .env dan isi token Inventory ^& Membercard sebelum menjalankan service.
    pause
    exit /b 1
)

:: Cari file node.exe
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" (
    for /f "tokens=*" %%i in ('where node 2^>nul') do set "NODE_EXE=%%i"
)
if not exist "%NODE_EXE%" (
    echo [ERROR] node.exe tidak ditemukan! Pastikan Node.js sudah terpasang.
    pause
    exit /b 1
)
echo Lokasi node.exe: %NODE_EXE%

:: Cari file nssm.exe
set "NSSM_EXE=%APP_DIR%\nssm.exe"
if not exist "%NSSM_EXE%" (
    if exist "C:\Sync\nssm.exe" set "NSSM_EXE=C:\Sync\nssm.exe"
)
if not exist "%NSSM_EXE%" (
    for /f "tokens=*" %%i in ('where nssm 2^>nul') do set "NSSM_EXE=%%i"
)
if not exist "%NSSM_EXE%" (
    echo [ERROR] nssm.exe tidak ditemukan di "%APP_DIR%" maupun di "C:\Sync\"!
    echo Unduh NSSM dari https://nssm.cc/download dan letakkan nssm.exe di folder ini.
    pause
    exit /b 1
)
echo Lokasi nssm.exe: %NSSM_EXE%
echo.

:: 3. Hentikan & Bersihkan Keempat Service Lama (Inventory & Membercard terpisah)
echo [2/4] Menghentikan ^& membersihkan service lama (MelatiSyncL1/L2 ^& MelatiMemberSyncL1/L2)...
for %%S in (MelatiSyncL1 MelatiSyncL2 MelatiMemberSyncL1 MelatiMemberSyncL2) do (
    net stop %%S >nul 2>&1
    "%NSSM_EXE%" remove %%S confirm >nul 2>&1
)

if not exist "%APP_DIR%\logs" mkdir "%APP_DIR%\logs"
if not exist "%APP_DIR%\state" mkdir "%APP_DIR%\state"

:: 4. Registrasi Service Terpadu Lantai 1 (Melati Bawah - L1)
echo [3/4] Mendaftarkan Service Terpadu Lantai 1 (MelatiSyncL1)...
"%NSSM_EXE%" install MelatiSyncL1 "%NODE_EXE%" "sync-agent-unified.cjs L1"
"%NSSM_EXE%" set MelatiSyncL1 AppDirectory "%APP_DIR%"
"%NSSM_EXE%" set MelatiSyncL1 AppStdout "%APP_DIR%\logs\l1_out.log"
"%NSSM_EXE%" set MelatiSyncL1 AppStderr "%APP_DIR%\logs\l1_error.log"
"%NSSM_EXE%" set MelatiSyncL1 AppRotateFiles 1
"%NSSM_EXE%" set MelatiSyncL1 AppRotateOnline 1
"%NSSM_EXE%" set MelatiSyncL1 AppRotateBytes 10485760
"%NSSM_EXE%" set MelatiSyncL1 AppThrottle 1500
"%NSSM_EXE%" set MelatiSyncL1 Description "Melati Gold Shop - Unified Sync Daemon L1 (Inventory Firebase + Membercard Laravel)"

:: 5. Registrasi Service Terpadu Lantai 2 (Melati Atas - L2)
echo [4/4] Mendaftarkan Service Terpadu Lantai 2 (MelatiSyncL2)...
"%NSSM_EXE%" install MelatiSyncL2 "%NODE_EXE%" "sync-agent-unified.cjs L2"
"%NSSM_EXE%" set MelatiSyncL2 AppDirectory "%APP_DIR%"
"%NSSM_EXE%" set MelatiSyncL2 AppStdout "%APP_DIR%\logs\l2_out.log"
"%NSSM_EXE%" set MelatiSyncL2 AppStderr "%APP_DIR%\logs\l2_error.log"
"%NSSM_EXE%" set MelatiSyncL2 AppRotateFiles 1
"%NSSM_EXE%" set MelatiSyncL2 AppRotateOnline 1
"%NSSM_EXE%" set MelatiSyncL2 AppRotateBytes 10485760
"%NSSM_EXE%" set MelatiSyncL2 AppThrottle 1500
"%NSSM_EXE%" set MelatiSyncL2 Description "Melati Gold Shop - Unified Sync Daemon L2 (Inventory Firebase + Membercard Laravel)"

:: 6. Menjalankan Kedua Service
echo.
echo Menjalankan layanan...
net start MelatiSyncL1
net start MelatiSyncL2

echo.
echo =======================================================
echo     STATUS SERVICE TERPADU BERHASIL DIKONFIGURASI
echo =======================================================
sc query MelatiSyncL1 | findstr "STATE"
sc query MelatiSyncL2 | findstr "STATE"
echo.
echo Berkas log dapat dipantau di:
echo - Lantai 1: %APP_DIR%\logs\l1_out.log ^& %APP_DIR%\logs\l1_error.log
echo - Lantai 2: %APP_DIR%\logs\l2_out.log ^& %APP_DIR%\logs\l2_error.log
echo.
pause
