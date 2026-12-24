@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js nao encontrado. Instale em https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install --no-audit --no-fund
if not exist dist\index.html call npm run build
start "" http://localhost:4173
node server\index.js
pause
