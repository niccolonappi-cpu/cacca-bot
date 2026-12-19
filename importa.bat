@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%~1"=="" (
  echo Trascina lo zip della chat esportata ^(o la cartella estratta^) sopra questo file.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Prima fai doppio clic su installa.bat
  pause
  exit /b 1
)
call npm run --silent importa -- "%~1"
echo.
pause
