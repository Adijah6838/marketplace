Write-Host "Starting Marketplace..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd services\api-node; npx tsx src/index.ts"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd frontend; npm run dev"
Write-Host "Servers are starting in new windows!" -ForegroundColor Green
