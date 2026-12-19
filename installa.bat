@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Installazione cacca-bot ===
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Manca Node.js: scaricalo da https://nodejs.org ^(versione LTS^), installalo e poi riapri questo file.
  pause
  exit /b 1
)

echo [1/3] Installo le librerie...
call npm install --no-fund --no-audit
if errorlevel 1 (
  echo Installazione non riuscita: guarda il messaggio qui sopra.
  pause
  exit /b 1
)

if not exist .env (
  copy .env.example .env >nul
  echo [2/3] Creato il file delle impostazioni .env
) else (
  echo [2/3] Il file .env esiste gia': lo lascio com'e'.
)

set MODEL=gemma3:4b
for /f "usebackq tokens=1,* delims==" %%a in (".env") do if /i "%%a"=="JUDGE_MODEL" if not "%%b"=="" set MODEL=%%b

where ollama >nul 2>nul
if errorlevel 1 (
  echo Manca Ollama: scaricalo da https://ollama.com, installalo e poi riapri questo file.
  pause
  exit /b 1
)
echo [3/3] Scarico il giudice %MODEL% ^(la prima volta sono alcuni GB, ci vuole un po'^)...
ollama pull %MODEL%
if errorlevel 1 (
  echo Download non riuscito: controlla che Ollama sia aperto e riprova.
  pause
  exit /b 1
)

echo.
echo Fatto! Ora trascina lo zip della chat esportata sopra il file importa.bat
pause
