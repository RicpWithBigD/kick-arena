@echo off
cd /d "%~dp0"
if not exist node_modules call npm install --no-fund --no-audit
start "" http://localhost:8080
node server.js
pause
